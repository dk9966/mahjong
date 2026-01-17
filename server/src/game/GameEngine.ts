import { v4 as uuid } from 'uuid';
import type {
  GameState, PlayerState, TileInstance, Wind, Meld,
  ActionType, AvailableAction, RoundResult, GameSettings, Tile
} from '../../../shared/src/types';
import { createAllTiles, shuffleTiles, sortTiles, isFlower, tilesEqual, getTileKey } from './tiles';
import { analyzeWin, canWinWith } from './winDetection';
import { calculateScore } from './scoring';

const WINDS: Wind[] = ['east', 'south', 'west', 'north'];
const MAX_ROUNDS = 4; // East round only for now (can extend to 16 for full game)

export class GameEngine {
  private state: GameState;
  private settings: GameSettings;
  private pendingActions: Map<string, AvailableAction[]> = new Map();
  private actionResponses: Map<string, ActionType> = new Map();
  private lastRoundResult: RoundResult | null = null;
  private actionTimeout: NodeJS.Timeout | null = null;

  constructor(playerIds: string[], playerNames: string[], settings?: GameSettings) {
    this.settings = settings || { basePoints: 1, minTai: 1, maxTai: 16 };
    this.state = this.initializeGame(playerIds, playerNames);
  }

  private initializeGame(playerIds: string[], playerNames: string[]): GameState {
    const players: PlayerState[] = playerIds.map((id, index) => ({
      id,
      name: playerNames[index] || `Player ${index + 1}`,
      hand: [],
      melds: [],
      flowers: [],
      discards: [],
      score: 0,
      seatWind: WINDS[index],
      isReady: true,
      isConnected: true
    }));

    return {
      id: uuid(),
      phase: 'starting',
      turnPhase: 'draw',
      players,
      currentPlayerIndex: 0, // East starts
      wall: [],
      deadWall: [],
      lastDiscard: null,
      lastDiscardPlayer: null,
      roundWind: 'east',
      roundNumber: 1,
      dealerIndex: 0,
      consecutiveDeals: 0
    };
  }

  startRound(): void {
    // Create and shuffle tiles
    const allTiles = shuffleTiles(createAllTiles());
    
    // Separate dead wall (14 tiles)
    this.state.deadWall = allTiles.splice(0, 14);
    this.state.wall = allTiles;

    // Reset player hands
    for (const player of this.state.players) {
      player.hand = [];
      player.melds = [];
      player.flowers = [];
      player.discards = [];
    }

    // Deal tiles (13 to each player, 14 to dealer)
    for (let round = 0; round < 4; round++) {
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          if (this.state.wall.length > 0) {
            this.state.players[i].hand.push(this.state.wall.shift()!);
          }
        }
      }
    }
    
    // Extra tile for dealer
    if (this.state.wall.length > 0) {
      this.state.players[this.state.dealerIndex].hand.push(this.state.wall.shift()!);
    }

    // Handle flowers for all players
    for (const player of this.state.players) {
      this.replaceFlowers(player);
    }

    // Sort hands
    for (const player of this.state.players) {
      player.hand = sortTiles(player.hand);
    }

    this.state.phase = 'playing';
    this.state.currentPlayerIndex = this.state.dealerIndex;
    this.state.turnPhase = 'discard'; // Dealer already has 14 tiles
  }

  private replaceFlowers(player: PlayerState): void {
    let hasFlower = true;
    while (hasFlower && this.state.wall.length > 0) {
      hasFlower = false;
      for (let i = player.hand.length - 1; i >= 0; i--) {
        if (isFlower(player.hand[i].tile)) {
          player.flowers.push(player.hand[i]);
          player.hand.splice(i, 1);
          // Draw replacement from dead wall or end of wall
          const replacement = this.state.deadWall.length > 0 
            ? this.state.deadWall.pop() 
            : this.state.wall.pop();
          if (replacement) {
            player.hand.push(replacement);
            hasFlower = true;
          }
        }
      }
    }
  }

  draw(playerId: string): TileInstance | null {
    const playerIndex = this.state.players.findIndex(p => p.id === playerId);
    if (playerIndex === -1 || playerIndex !== this.state.currentPlayerIndex) return null;
    if (this.state.turnPhase !== 'draw') return null;
    if (this.state.wall.length === 0) {
      this.endRoundDraw();
      return null;
    }

    const tile = this.state.wall.shift()!;
    const player = this.state.players[playerIndex];
    player.hand.push(tile);

    // Handle flower
    if (isFlower(tile.tile)) {
      player.flowers.push(tile);
      player.hand = player.hand.filter(t => t.id !== tile.id);
      // Draw replacement
      const replacement = this.state.deadWall.pop() || this.state.wall.pop();
      if (replacement) {
        player.hand.push(replacement);
        if (isFlower(replacement.tile)) {
          this.replaceFlowers(player);
        }
      }
    }

    player.hand = sortTiles(player.hand);
    this.state.turnPhase = 'discard';
    this.state.lastDiscard = null;
    this.state.lastDiscardPlayer = null;

    return tile;
  }

  discard(playerId: string, tileId: string): boolean {
    const playerIndex = this.state.players.findIndex(p => p.id === playerId);
    if (playerIndex === -1 || playerIndex !== this.state.currentPlayerIndex) return false;
    if (this.state.turnPhase !== 'discard') return false;

    const player = this.state.players[playerIndex];
    const tileIndex = player.hand.findIndex(t => t.id === tileId);
    if (tileIndex === -1) return false;

    const tile = player.hand.splice(tileIndex, 1)[0];
    player.discards.push(tile);
    this.state.lastDiscard = tile;
    this.state.lastDiscardPlayer = playerIndex;
    this.state.turnPhase = 'action';

    // Calculate available actions for other players
    this.pendingActions.clear();
    this.actionResponses.clear();
    
    for (let i = 0; i < 4; i++) {
      if (i !== playerIndex) {
        const actions = this.getAvailableActions(i, tile);
        if (actions.length > 0) {
          this.pendingActions.set(this.state.players[i].id, actions);
        }
      }
    }

    // If no one has any actions, move to next turn immediately
    if (this.pendingActions.size === 0) {
      this.nextTurn();
    }

    return true;
  }

  getAvailableActions(playerIndex: number, discardedTile: TileInstance): AvailableAction[] {
    const player = this.state.players[playerIndex];
    const actions: AvailableAction[] = [];
    const tile = discardedTile.tile;

    // Check for Hu (win)
    if (canWinWith(player.hand, player.melds, tile)) {
      actions.push({ type: 'hu' });
    }

    // Check for Pong
    const matchingTiles = player.hand.filter(t => tilesEqual(t.tile, tile));
    if (matchingTiles.length >= 2) {
      actions.push({ type: 'pong', tiles: matchingTiles.slice(0, 2) });
    }

    // Check for Kong
    if (matchingTiles.length >= 3) {
      actions.push({ type: 'kong', tiles: matchingTiles.slice(0, 3) });
    }

    // Check for Chi (only next player can chi)
    const nextPlayer = (this.state.currentPlayerIndex + 1) % 4;
    if (playerIndex === nextPlayer && tile.type === 'number') {
      const chiCombos = this.findChiCombinations(player.hand, tile);
      for (const combo of chiCombos) {
        actions.push({ type: 'chi', tiles: combo });
      }
    }

    if (actions.length > 0) {
      actions.push({ type: 'pass' });
    }

    return actions;
  }

  private findChiCombinations(hand: TileInstance[], tile: Tile): TileInstance[][] {
    if (tile.type !== 'number') return [];
    
    const combinations: TileInstance[][] = [];
    const suit = tile.suit;
    const value = tile.value;

    // Find tiles that could form sequences with the discarded tile
    const suitTiles = hand.filter(t => 
      t.tile.type === 'number' && t.tile.suit === suit
    );

    // Sequence: tile is lowest (tile, +1, +2)
    if (value <= 7) {
      const plus1 = suitTiles.find(t => t.tile.type === 'number' && t.tile.value === value + 1);
      const plus2 = suitTiles.find(t => t.tile.type === 'number' && t.tile.value === value + 2);
      if (plus1 && plus2) {
        combinations.push([plus1, plus2]);
      }
    }

    // Sequence: tile is middle (-1, tile, +1)
    if (value >= 2 && value <= 8) {
      const minus1 = suitTiles.find(t => t.tile.type === 'number' && t.tile.value === value - 1);
      const plus1 = suitTiles.find(t => t.tile.type === 'number' && t.tile.value === value + 1);
      if (minus1 && plus1) {
        combinations.push([minus1, plus1]);
      }
    }

    // Sequence: tile is highest (-2, -1, tile)
    if (value >= 3) {
      const minus2 = suitTiles.find(t => t.tile.type === 'number' && t.tile.value === value - 2);
      const minus1 = suitTiles.find(t => t.tile.type === 'number' && t.tile.value === value - 1);
      if (minus2 && minus1) {
        combinations.push([minus2, minus1]);
      }
    }

    return combinations;
  }

  respondToAction(playerId: string, action: ActionType, tileIds?: string[]): boolean {
    const actions = this.pendingActions.get(playerId);
    if (!actions) return false;

    const validAction = actions.find(a => a.type === action);
    if (!validAction) return false;

    this.actionResponses.set(playerId, action);

    // Check if all players have responded
    if (this.actionResponses.size === this.pendingActions.size) {
      this.resolveActions();
    }

    return true;
  }

  private resolveActions(): void {
    // Priority: Hu > Pong/Kong > Chi > Pass
    const priority: ActionType[] = ['hu', 'pong', 'kong', 'chi', 'pass'];
    
    let winningAction: { playerId: string; action: ActionType } | null = null;
    
    for (const actionType of priority) {
      for (const [playerId, action] of this.actionResponses) {
        if (action === actionType && actionType !== 'pass') {
          winningAction = { playerId, action };
          break;
        }
      }
      if (winningAction) break;
    }

    if (winningAction) {
      this.executeAction(winningAction.playerId, winningAction.action);
    } else {
      // All passed, next player draws
      this.nextTurn();
    }

    this.pendingActions.clear();
    this.actionResponses.clear();
  }

  private executeAction(playerId: string, action: ActionType): void {
    const playerIndex = this.state.players.findIndex(p => p.id === playerId);
    const player = this.state.players[playerIndex];
    const discardedTile = this.state.lastDiscard!;
    const fromPlayer = this.state.lastDiscardPlayer!;

    // Remove tile from discarder's discard pile
    this.state.players[fromPlayer].discards.pop();

    switch (action) {
      case 'hu':
        this.handleWin(playerIndex, discardedTile, false);
        break;

      case 'pong': {
        const matching = player.hand.filter(t => tilesEqual(t.tile, discardedTile.tile)).slice(0, 2);
        player.hand = player.hand.filter(t => !matching.some(m => m.id === t.id));
        player.melds.push({
          type: 'pong',
          tiles: [...matching, discardedTile],
          fromPlayer
        });
        this.state.currentPlayerIndex = playerIndex;
        this.state.turnPhase = 'discard';
        break;
      }

      case 'kong': {
        const matching = player.hand.filter(t => tilesEqual(t.tile, discardedTile.tile)).slice(0, 3);
        player.hand = player.hand.filter(t => !matching.some(m => m.id === t.id));
        player.melds.push({
          type: 'kong',
          tiles: [...matching, discardedTile],
          fromPlayer
        });
        // Draw from dead wall
        const replacement = this.state.deadWall.pop();
        if (replacement) {
          player.hand.push(replacement);
          if (isFlower(replacement.tile)) {
            this.replaceFlowers(player);
          }
        }
        player.hand = sortTiles(player.hand);
        this.state.currentPlayerIndex = playerIndex;
        this.state.turnPhase = 'discard';
        break;
      }

      case 'chi': {
        const pendingAction = this.pendingActions.get(playerId);
        const chiAction = pendingAction?.find(a => a.type === 'chi');
        if (chiAction?.tiles) {
          player.hand = player.hand.filter(t => !chiAction.tiles!.some(c => c.id === t.id));
          player.melds.push({
            type: 'chi',
            tiles: [...chiAction.tiles, discardedTile],
            fromPlayer
          });
        }
        this.state.currentPlayerIndex = playerIndex;
        this.state.turnPhase = 'discard';
        break;
      }
    }
  }

  private handleWin(winnerIndex: number, winningTile: TileInstance, isSelfDraw: boolean): void {
    const winner = this.state.players[winnerIndex];
    const loserIndex = isSelfDraw ? null : this.state.lastDiscardPlayer;
    
    // Add winning tile to hand for analysis
    const fullHand = [...winner.hand, winningTile];
    const analysis = analyzeWin(fullHand, winner.melds);
    
    const isLastTile = this.state.wall.length === 0;
    const scoreResult = calculateScore(
      winner,
      winningTile,
      isSelfDraw,
      this.state,
      analysis,
      isLastTile
    );

    // Calculate point changes
    const pointChanges = [0, 0, 0, 0];
    
    if (isSelfDraw) {
      // All other players pay
      for (let i = 0; i < 4; i++) {
        if (i !== winnerIndex) {
          pointChanges[i] = -scoreResult.points;
          pointChanges[winnerIndex] += scoreResult.points;
        }
      }
    } else if (loserIndex !== null) {
      // Only the discarder pays
      pointChanges[loserIndex] = -scoreResult.points * 3;
      pointChanges[winnerIndex] = scoreResult.points * 3;
    }

    // Apply point changes
    for (let i = 0; i < 4; i++) {
      this.state.players[i].score += pointChanges[i];
    }

    // Store round result
    this.lastRoundResult = {
      winner: winnerIndex,
      loser: loserIndex,
      scoreResult,
      pointChanges
    };

    // Keep winning tile in winner's hand for display
    winner.hand.push(winningTile);
    winner.hand = sortTiles(winner.hand);

    this.state.phase = 'round-end';
    this.clearActionTimeout();
  }

  private nextTurn(): void {
    this.state.currentPlayerIndex = (this.state.currentPlayerIndex + 1) % 4;
    this.state.turnPhase = 'draw';
    this.state.lastDiscard = null;
    this.state.lastDiscardPlayer = null;
  }

  private endRoundDraw(): void {
    // Store round result for draw
    this.lastRoundResult = {
      winner: null,
      loser: null,
      scoreResult: null,
      pointChanges: [0, 0, 0, 0]
    };

    this.state.phase = 'round-end';
    this.clearActionTimeout();
  }

  checkSelfDrawWin(playerId: string): boolean {
    const playerIndex = this.state.players.findIndex(p => p.id === playerId);
    if (playerIndex === -1 || playerIndex !== this.state.currentPlayerIndex) return false;
    if (this.state.turnPhase !== 'discard') return false;

    const player = this.state.players[playerIndex];
    const analysis = analyzeWin(player.hand, player.melds);
    
    if (analysis.isWinning) {
      const winningTile = player.hand[player.hand.length - 1];
      this.handleWin(playerIndex, winningTile, true);
      return true;
    }
    
    return false;
  }

  declareConcealedKong(playerId: string, tileIds: string[]): boolean {
    const playerIndex = this.state.players.findIndex(p => p.id === playerId);
    if (playerIndex === -1 || playerIndex !== this.state.currentPlayerIndex) return false;
    if (this.state.turnPhase !== 'discard') return false;

    const player = this.state.players[playerIndex];
    const tiles = tileIds.map(id => player.hand.find(t => t.id === id)).filter(Boolean) as TileInstance[];
    
    if (tiles.length !== 4) return false;
    if (!tiles.every(t => tilesEqual(t.tile, tiles[0].tile))) return false;

    // Remove tiles from hand
    player.hand = player.hand.filter(t => !tileIds.includes(t.id));
    
    // Add concealed kong
    player.melds.push({
      type: 'concealed-kong',
      tiles
    });

    // Draw replacement from dead wall
    const replacement = this.state.deadWall.pop();
    if (replacement) {
      player.hand.push(replacement);
      if (isFlower(replacement.tile)) {
        this.replaceFlowers(player);
      }
    }

    player.hand = sortTiles(player.hand);
    return true;
  }

  getState(): GameState {
    return this.state;
  }

  getPlayerState(playerId: string): GameState {
    // Return state with hidden information removed for other players
    const playerIndex = this.state.players.findIndex(p => p.id === playerId);
    
    // Create dummy tiles array to represent wall size (tiles hidden but count visible)
    const wallPlaceholders = new Array(this.state.wall.length).fill(null).map((_, i) => ({
      id: `wall-${i}`,
      tile: { type: 'number', suit: 'wan', value: 1 } as const
    }));
    
    return {
      ...this.state,
      wall: wallPlaceholders, // Show count but hide actual tiles
      deadWall: [], // Hide dead wall
      players: this.state.players.map((p, i) => ({
        ...p,
        hand: i === playerIndex ? p.hand : p.hand.map((_, idx) => ({ 
          id: `hidden-${i}-${idx}`, 
          tile: { type: 'number', suit: 'wan', value: 1 } as const 
        }))
      }))
    };
  }

  getPendingActions(playerId: string): AvailableAction[] {
    return this.pendingActions.get(playerId) || [];
  }

  getLastRoundResult(): RoundResult | null {
    return this.lastRoundResult;
  }

  // Start next round with dealer rotation logic
  nextRound(): boolean {
    if (this.state.phase !== 'round-end') return false;

    const lastResult = this.lastRoundResult;
    const dealerWon = lastResult?.winner === this.state.dealerIndex;
    const wasDraw = lastResult?.winner === null;

    if (dealerWon) {
      // Dealer won - they stay dealer, increment consecutive deals
      this.state.consecutiveDeals++;
    } else {
      // Dealer didn't win - rotate dealer
      this.state.consecutiveDeals = 0;
      const oldDealer = this.state.dealerIndex;
      this.state.dealerIndex = (this.state.dealerIndex + 1) % 4;

      // If we've rotated through all dealers, advance round
      if (this.state.dealerIndex === 0) {
        this.state.roundNumber++;
        
        // If we've completed all rounds in this wind, change wind
        if (this.state.roundNumber > MAX_ROUNDS) {
          const windIndex = WINDS.indexOf(this.state.roundWind);
          if (windIndex < WINDS.length - 1) {
            this.state.roundWind = WINDS[windIndex + 1];
            this.state.roundNumber = 1;
          } else {
            // All rounds complete
            this.state.phase = 'game-end';
            return false;
          }
        }
      }
    }

    // Update seat winds (rotate based on new dealer)
    for (let i = 0; i < 4; i++) {
      const windIndex = (i - this.state.dealerIndex + 4) % 4;
      this.state.players[i].seatWind = WINDS[windIndex];
    }

    // Reset round result
    this.lastRoundResult = null;

    // Start new round
    this.startRound();
    return true;
  }

  // Check if game should end
  isGameOver(): boolean {
    return this.state.phase === 'game-end';
  }

  // Handle action timeout - force all pending players to pass
  forcePassPendingActions(): void {
    if (this.state.turnPhase !== 'action') return;

    // Make all pending players pass
    for (const [playerId] of this.pendingActions) {
      if (!this.actionResponses.has(playerId)) {
        this.actionResponses.set(playerId, 'pass');
      }
    }

    // Resolve if we have all responses
    if (this.actionResponses.size === this.pendingActions.size) {
      this.resolveActions();
    }
  }

  // Set a timeout for action responses
  setActionTimeout(timeoutMs: number, callback: () => void): void {
    this.clearActionTimeout();
    this.actionTimeout = setTimeout(() => {
      this.forcePassPendingActions();
      callback();
    }, timeoutMs);
  }

  clearActionTimeout(): void {
    if (this.actionTimeout) {
      clearTimeout(this.actionTimeout);
      this.actionTimeout = null;
    }
  }

  hasPendingActions(): boolean {
    return this.pendingActions.size > 0 && this.actionResponses.size < this.pendingActions.size;
  }

  // Get number of remaining responses needed
  getRemainingResponses(): number {
    return this.pendingActions.size - this.actionResponses.size;
  }
}
