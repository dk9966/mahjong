import { v4 as uuid } from 'uuid';
import type { RoomState, GameSettings } from '../../../shared/src/types';
import { GameEngine } from '../game/GameEngine';
import { BotPlayer } from '../game/BotPlayer';

export class RoomManager {
  private rooms: Map<string, RoomState> = new Map();
  private games: Map<string, GameEngine> = new Map();
  private playerRooms: Map<string, string> = new Map(); // playerId -> roomId
  private bots: Map<string, BotPlayer[]> = new Map(); // roomId -> bots

  createRoom(hostId: string, hostName: string, roomName: string): RoomState {
    const room: RoomState = {
      id: uuid(),
      name: roomName,
      hostId,
      players: [{ id: hostId, name: hostName, isReady: false }],
      maxPlayers: 4,
      gameState: null,
      settings: {
        basePoints: 1,
        minTai: 1,
        maxTai: 16
      }
    };

    this.rooms.set(room.id, room);
    this.playerRooms.set(hostId, room.id);
    return room;
  }

  joinRoom(roomId: string, playerId: string, playerName: string): RoomState | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    if (room.players.length >= 4) return null;
    if (room.gameState) return null; // Game in progress

    // Check if player already in room
    if (room.players.some(p => p.id === playerId)) {
      return room;
    }

    room.players.push({ id: playerId, name: playerName, isReady: false });
    this.playerRooms.set(playerId, roomId);
    return room;
  }

  leaveRoom(playerId: string): RoomState | null {
    const roomId = this.playerRooms.get(playerId);
    if (!roomId) return null;

    const room = this.rooms.get(roomId);
    if (!room) return null;

    room.players = room.players.filter(p => p.id !== playerId);
    this.playerRooms.delete(playerId);

    // If no players left, delete room
    if (room.players.length === 0) {
      this.rooms.delete(roomId);
      this.games.delete(roomId);
      return null;
    }

    // If host left, assign new host
    if (room.hostId === playerId) {
      room.hostId = room.players[0].id;
    }

    return room;
  }

  setPlayerReady(playerId: string, ready: boolean): RoomState | null {
    const roomId = this.playerRooms.get(playerId);
    if (!roomId) return null;

    const room = this.rooms.get(roomId);
    if (!room) return null;

    const player = room.players.find(p => p.id === playerId);
    if (player) {
      player.isReady = ready;
    }

    return room;
  }

  setPlayerName(playerId: string, name: string): void {
    const roomId = this.playerRooms.get(playerId);
    if (!roomId) return;

    const room = this.rooms.get(roomId);
    if (!room) return;

    const player = room.players.find(p => p.id === playerId);
    if (player) {
      player.name = name;
    }
  }

  canStartGame(roomId: string, playerId: string): boolean {
    const room = this.rooms.get(roomId);
    if (!room) return false;
    if (room.hostId !== playerId) return false;
    if (room.players.length !== 4) return false;
    if (!room.players.every(p => p.isReady || p.id === room.hostId)) return false;
    return true;
  }

  startGame(roomId: string): GameEngine | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;

    const playerIds = room.players.map(p => p.id);
    const playerNames = room.players.map(p => p.name);
    
    const engine = new GameEngine(playerIds, playerNames, room.settings);
    engine.startRound();
    
    this.games.set(roomId, engine);
    room.gameState = engine.getState();
    
    return engine;
  }

  getGame(roomId: string): GameEngine | null {
    return this.games.get(roomId) || null;
  }

  getRoom(roomId: string): RoomState | null {
    return this.rooms.get(roomId) || null;
  }

  getRoomByPlayer(playerId: string): RoomState | null {
    const roomId = this.playerRooms.get(playerId);
    if (!roomId) return null;
    return this.rooms.get(roomId) || null;
  }

  getRoomIdByPlayer(playerId: string): string | null {
    return this.playerRooms.get(playerId) || null;
  }

  getAllRooms(): RoomState[] {
    return Array.from(this.rooms.values()).filter(r => !r.gameState);
  }

  updateGameState(roomId: string, engine: GameEngine): void {
    const room = this.rooms.get(roomId);
    if (room) {
      room.gameState = engine.getState();
    }
  }

  addBots(roomId: string, playerId: string): RoomState | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    if (room.hostId !== playerId) return null; // Only host can add bots
    if (room.gameState) return null; // Can't add bots during game

    const botsNeeded = 4 - room.players.length;
    const roomBots: BotPlayer[] = [];

    for (let i = 0; i < botsNeeded; i++) {
      const bot = new BotPlayer(i);
      roomBots.push(bot);
      room.players.push({
        id: bot.id,
        name: bot.name,
        isReady: true // Bots are always ready
      });
    }

    this.bots.set(roomId, roomBots);
    return room;
  }

  getBots(roomId: string): BotPlayer[] {
    return this.bots.get(roomId) || [];
  }

  isBot(playerId: string): boolean {
    return playerId.startsWith('bot-');
  }

  removeBots(roomId: string): RoomState | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;

    room.players = room.players.filter(p => !p.id.startsWith('bot-'));
    this.bots.delete(roomId);
    return room;
  }
}
