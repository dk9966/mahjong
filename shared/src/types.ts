// Tile suits
export type Suit = 'wan' | 'tong' | 'tiao'; // 萬, 筒, 條
export type Honor = 'wind' | 'dragon';

// Wind directions
export type Wind = 'east' | 'south' | 'west' | 'north'; // 東南西北

// Dragon types
export type Dragon = 'red' | 'green' | 'white'; // 中發白

// Flower types (Taiwanese mahjong uses flowers)
export type Flower = 'plum' | 'orchid' | 'chrysanthemum' | 'bamboo' | 'spring' | 'summer' | 'autumn' | 'winter';

export interface NumberTile {
  type: 'number';
  suit: Suit;
  value: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
}

export interface WindTile {
  type: 'wind';
  wind: Wind;
}

export interface DragonTile {
  type: 'dragon';
  dragon: Dragon;
}

export interface FlowerTile {
  type: 'flower';
  flower: Flower;
}

export type Tile = NumberTile | WindTile | DragonTile | FlowerTile;

// Tile with unique ID for tracking
export interface TileInstance {
  id: string;
  tile: Tile;
}

// Meld types
export type MeldType = 'chi' | 'pong' | 'kong' | 'concealed-kong';

export interface Meld {
  type: MeldType;
  tiles: TileInstance[];
  fromPlayer?: number; // Index of player the tile was taken from
}

// Player state
export interface PlayerState {
  id: string;
  name: string;
  hand: TileInstance[]; // Concealed tiles
  melds: Meld[]; // Exposed melds
  flowers: TileInstance[]; // Flower tiles
  discards: TileInstance[]; // Tiles discarded by this player
  score: number;
  seatWind: Wind;
  isReady: boolean;
  isConnected: boolean;
}

// Game phase
export type GamePhase = 
  | 'waiting' // Waiting for players
  | 'starting' // Game is starting
  | 'playing' // Game in progress
  | 'round-end' // Round ended, showing results
  | 'game-end'; // Game ended

// Turn phase
export type TurnPhase =
  | 'draw' // Player needs to draw
  | 'discard' // Player needs to discard
  | 'action' // Other players can claim the discard

// Available actions
export type ActionType = 'chi' | 'pong' | 'kong' | 'hu' | 'pass';

export interface AvailableAction {
  type: ActionType;
  tiles?: TileInstance[]; // Tiles to use for chi/pong/kong
}

// Game state
export interface GameState {
  id: string;
  phase: GamePhase;
  turnPhase: TurnPhase;
  players: PlayerState[];
  currentPlayerIndex: number;
  wall: TileInstance[]; // Remaining tiles in wall
  deadWall: TileInstance[]; // Dead wall for kong draws
  lastDiscard: TileInstance | null;
  lastDiscardPlayer: number | null;
  roundWind: Wind; // 場風
  roundNumber: number;
  dealerIndex: number;
  consecutiveDeals: number; // 連莊
}

// Room state
export interface RoomState {
  id: string;
  name: string;
  hostId: string;
  players: { id: string; name: string; isReady: boolean }[];
  maxPlayers: 4;
  gameState: GameState | null;
  settings: GameSettings;
}

export interface GameSettings {
  basePoints: number; // Base points per tai
  minTai: number; // Minimum tai to win
  maxTai: number; // Maximum tai
}

// Scoring - Taiwanese scoring system
export interface ScoreResult {
  tai: number; // 台數
  patterns: ScoringPattern[];
  points: number;
}

export interface ScoringPattern {
  name: string;
  nameZh: string;
  tai: number;
}

// Socket events
export interface ServerToClientEvents {
  'room:updated': (room: RoomState) => void;
  'room:list': (rooms: RoomState[]) => void;
  'game:state': (state: GameState) => void;
  'game:action-available': (actions: AvailableAction[]) => void;
  'game:round-result': (result: RoundResult) => void;
  'error': (message: string) => void;
  'player:joined': (player: { id: string; name: string }) => void;
  'player:left': (playerId: string) => void;
}

export interface ClientToServerEvents {
  'room:create': (name: string, callback: (room: RoomState | null) => void) => void;
  'room:join': (roomId: string, callback: (room: RoomState | null) => void) => void;
  'room:leave': () => void;
  'room:list': () => void;
  'room:add-bots': () => void;
  'player:ready': (ready: boolean) => void;
  'player:set-name': (name: string) => void;
  'game:start': () => void;
  'game:draw': () => void;
  'game:discard': (tileId: string) => void;
  'game:action': (action: ActionType, tileIds?: string[]) => void;
  'game:next-round': () => void;
}

export interface RoundResult {
  winner: number | null; // Player index, null if draw
  loser: number | null; // Player who dealt in, null if self-draw
  scoreResult: ScoreResult | null;
  pointChanges: number[];
}
