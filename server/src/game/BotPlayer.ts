import type { TileInstance, ActionType, AvailableAction, GameState } from '../../../shared/src/types';
import { GameEngine } from './GameEngine';

const BOT_NAMES = ['Bot Alice', 'Bot Bob', 'Bot Carol', 'Bot Dave'];
const BOT_DELAY_MS = 800; // Delay to make bot actions feel natural

export class BotPlayer {
  readonly id: string;
  readonly name: string;
  private engine: GameEngine | null = null;

  constructor(index: number) {
    this.id = `bot-${index}-${Date.now()}`;
    this.name = BOT_NAMES[index % BOT_NAMES.length];
  }

  setEngine(engine: GameEngine): void {
    this.engine = engine;
  }

  // Called when it's the bot's turn to draw
  async handleDraw(): Promise<void> {
    if (!this.engine) return;
    
    await this.delay();
    this.engine.draw(this.id);
  }

  // Called when the bot needs to discard
  async handleDiscard(): Promise<TileInstance | null> {
    if (!this.engine) return null;
    
    const state = this.engine.getState();
    const myPlayer = state.players.find(p => p.id === this.id);
    if (!myPlayer || myPlayer.hand.length === 0) return null;

    await this.delay();
    
    // Simple strategy: discard the tile that seems least useful
    const tile = this.chooseTileToDiscard(myPlayer.hand);
    if (tile) {
      this.engine.discard(this.id, tile.id);
    }
    return tile;
  }

  // Called when bot has available actions (chi, pong, kong, hu)
  async handleActions(actions: AvailableAction[]): Promise<ActionType> {
    if (!this.engine) return 'pass';
    
    await this.delay();
    
    // Priority: hu > pong/kong > chi > pass
    const hasHu = actions.some(a => a.type === 'hu');
    const hasPong = actions.some(a => a.type === 'pong');
    const hasKong = actions.some(a => a.type === 'kong');
    const hasChi = actions.some(a => a.type === 'chi');

    let action: ActionType = 'pass';
    
    if (hasHu) {
      action = 'hu';
    } else if (hasKong && Math.random() > 0.3) {
      action = 'kong';
    } else if (hasPong && Math.random() > 0.4) {
      action = 'pong';
    } else if (hasChi && Math.random() > 0.6) {
      action = 'chi';
    }

    this.engine.respondToAction(this.id, action);
    return action;
  }

  // Check if bot can self-draw win
  async checkSelfDrawWin(): Promise<boolean> {
    if (!this.engine) return false;
    
    const state = this.engine.getState();
    if (state.currentPlayerIndex !== this.getPlayerIndex(state)) return false;
    
    // Try to win
    return this.engine.checkSelfDrawWin(this.id);
  }

  private getPlayerIndex(state: GameState): number {
    return state.players.findIndex(p => p.id === this.id);
  }

  private chooseTileToDiscard(hand: TileInstance[]): TileInstance | null {
    if (hand.length === 0) return null;
    
    // Simple strategy: prefer discarding isolated tiles (not part of pairs or sequences)
    const tileCounts = new Map<string, number>();
    
    for (const tile of hand) {
      const key = this.getTileKey(tile);
      tileCounts.set(key, (tileCounts.get(key) || 0) + 1);
    }
    
    // Find tiles that are isolated (count = 1) and not part of a potential sequence
    const isolated = hand.filter(tile => {
      const key = this.getTileKey(tile);
      return tileCounts.get(key) === 1;
    });
    
    if (isolated.length > 0) {
      // Prefer discarding honor tiles first if they're isolated
      const honorTile = isolated.find(t => 
        t.tile.type === 'wind' || t.tile.type === 'dragon'
      );
      if (honorTile) return honorTile;
      
      // Otherwise discard first isolated tile
      return isolated[0];
    }
    
    // If no isolated tiles, discard the last tile in hand
    return hand[hand.length - 1];
  }

  private getTileKey(tile: TileInstance): string {
    const t = tile.tile;
    switch (t.type) {
      case 'number': return `${t.suit}-${t.value}`;
      case 'wind': return `wind-${t.wind}`;
      case 'dragon': return `dragon-${t.dragon}`;
      case 'flower': return `flower-${t.flower}`;
    }
  }

  private delay(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, BOT_DELAY_MS));
  }
}
