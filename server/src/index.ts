import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { RoomManager } from './rooms/RoomManager';
import type { 
  ServerToClientEvents, 
  ClientToServerEvents,
  ActionType 
} from '../../shared/src/types';

const app = express();
app.use(cors());

const httpServer = createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

const roomManager = new RoomManager();
const playerNames: Map<string, string> = new Map();
const ACTION_TIMEOUT_MS = 10000; // 10 seconds to respond to actions

// Process bot turns after game state changes
async function processBotTurns(roomId: string) {
  const engine = roomManager.getGame(roomId);
  const room = roomManager.getRoom(roomId);
  if (!engine || !room) return;

  const state = engine.getState();
  if (state.phase !== 'playing') return;

  const bots = roomManager.getBots(roomId);
  if (bots.length === 0) return;

  // Set engine reference for all bots
  for (const bot of bots) {
    bot.setEngine(engine);
  }

  // Check if current player is a bot
  const currentPlayerId = state.players[state.currentPlayerIndex].id;
  const currentBot = bots.find(b => b.id === currentPlayerId);

  if (currentBot) {
    if (state.turnPhase === 'draw') {
      await currentBot.handleDraw();
      roomManager.updateGameState(roomId, engine);
      broadcastGameState(roomId, engine);
      
      // Check if round ended (wall exhausted)
      if (engine.getState().phase !== 'playing') return;
      
      // Recursively process next bot turn
      setTimeout(() => processBotTurns(roomId), 100);
    } else if (state.turnPhase === 'discard') {
      // Check for self-draw win first
      const won = await currentBot.checkSelfDrawWin();
      if (won) {
        roomManager.updateGameState(roomId, engine);
        broadcastGameState(roomId, engine);
        return;
      }
      
      await currentBot.handleDiscard();
      roomManager.updateGameState(roomId, engine);
      broadcastGameState(roomId, engine);
      
      // Send available actions to human players and set timeout
      let hasHumanPending = false;
      for (const player of room.players) {
        if (!roomManager.isBot(player.id)) {
          const actions = engine.getPendingActions(player.id);
          if (actions.length > 0) {
            io.to(player.id).emit('game:action-available', actions);
            hasHumanPending = true;
          }
        }
      }
      
      // Set timeout for human actions
      if (hasHumanPending) {
        engine.setActionTimeout(ACTION_TIMEOUT_MS, () => {
          roomManager.updateGameState(roomId, engine);
          broadcastGameState(roomId, engine);
          setTimeout(() => processBotTurns(roomId), 100);
        });
      }
      
      // Process bot responses to discard
      setTimeout(() => processBotActions(roomId), 100);
    }
  }

  // Check if we need to process bot responses in action phase
  if (state.turnPhase === 'action') {
    await processBotActions(roomId);
  }
}

async function processBotActions(roomId: string) {
  const engine = roomManager.getGame(roomId);
  const room = roomManager.getRoom(roomId);
  if (!engine || !room) return;

  const state = engine.getState();
  if (state.turnPhase !== 'action') {
    // If we've moved past action phase, continue with bot turns
    setTimeout(() => processBotTurns(roomId), 100);
    return;
  }

  const bots = roomManager.getBots(roomId);
  
  // Have each bot respond to the discard
  for (const bot of bots) {
    const actions = engine.getPendingActions(bot.id);
    if (actions.length > 0) {
      bot.setEngine(engine);
      await bot.handleActions(actions);
    }
  }

  // Check if we still have pending human actions
  if (engine.hasPendingActions()) {
    // Still waiting for human players - timeout is already set
    return;
  }

  roomManager.updateGameState(roomId, engine);
  broadcastGameState(roomId, engine);
  
  // Only continue if round hasn't ended
  if (engine.getState().phase === 'playing') {
    setTimeout(() => processBotTurns(roomId), 100);
  }
}

io.on('connection', (socket) => {
  console.log(`Player connected: ${socket.id}`);
  playerNames.set(socket.id, `Player ${socket.id.slice(0, 4)}`);

  socket.on('player:set-name', (name) => {
    playerNames.set(socket.id, name);
    roomManager.setPlayerName(socket.id, name);
    
    const room = roomManager.getRoomByPlayer(socket.id);
    if (room) {
      io.to(room.id).emit('room:updated', room);
    }
  });

  socket.on('room:list', () => {
    socket.emit('room:list', roomManager.getAllRooms());
  });

  socket.on('room:create', (name, callback) => {
    const playerName = playerNames.get(socket.id) || 'Unknown';
    const room = roomManager.createRoom(socket.id, playerName, name);
    socket.join(room.id);
    callback(room);
    io.emit('room:list', roomManager.getAllRooms());
  });

  socket.on('room:join', (roomId, callback) => {
    const playerName = playerNames.get(socket.id) || 'Unknown';
    const room = roomManager.joinRoom(roomId, socket.id, playerName);
    
    if (room) {
      socket.join(roomId);
      callback(room);
      io.to(roomId).emit('room:updated', room);
      io.to(roomId).emit('player:joined', { id: socket.id, name: playerName });
      io.emit('room:list', roomManager.getAllRooms());
    } else {
      callback(null);
    }
  });

  socket.on('room:leave', () => {
    const roomId = roomManager.getRoomIdByPlayer(socket.id);
    if (roomId) {
      socket.leave(roomId);
      const room = roomManager.leaveRoom(socket.id);
      if (room) {
        io.to(roomId).emit('room:updated', room);
        io.to(roomId).emit('player:left', socket.id);
      }
      io.emit('room:list', roomManager.getAllRooms());
    }
  });

  socket.on('player:ready', (ready) => {
    const room = roomManager.setPlayerReady(socket.id, ready);
    if (room) {
      io.to(room.id).emit('room:updated', room);
    }
  });

  socket.on('room:add-bots', () => {
    const roomId = roomManager.getRoomIdByPlayer(socket.id);
    if (!roomId) return;

    const room = roomManager.addBots(roomId, socket.id);
    if (room) {
      io.to(roomId).emit('room:updated', room);
    }
  });

  socket.on('game:start', () => {
    const roomId = roomManager.getRoomIdByPlayer(socket.id);
    if (!roomId) return;

    if (!roomManager.canStartGame(roomId, socket.id)) {
      socket.emit('error', 'Cannot start game');
      return;
    }

    const engine = roomManager.startGame(roomId);
    if (engine) {
      // Set engine reference for bots
      const bots = roomManager.getBots(roomId);
      for (const bot of bots) {
        bot.setEngine(engine);
      }

      const room = roomManager.getRoom(roomId);
      if (room) {
        // Send personalized game state to each player (non-bots only)
        for (const player of room.players) {
          if (!roomManager.isBot(player.id)) {
            io.to(player.id).emit('game:state', engine.getPlayerState(player.id));
            
            const actions = engine.getPendingActions(player.id);
            if (actions.length > 0) {
              io.to(player.id).emit('game:action-available', actions);
            }
          }
        }
        
        // Start bot processing
        setTimeout(() => processBotTurns(roomId), 500);
      }
    }
  });

  socket.on('game:draw', () => {
    const roomId = roomManager.getRoomIdByPlayer(socket.id);
    if (!roomId) return;

    const engine = roomManager.getGame(roomId);
    if (!engine) return;

    const tile = engine.draw(socket.id);
    if (tile) {
      roomManager.updateGameState(roomId, engine);
      broadcastGameState(roomId, engine);
    }
  });

  socket.on('game:discard', (tileId) => {
    const roomId = roomManager.getRoomIdByPlayer(socket.id);
    if (!roomId) return;

    const engine = roomManager.getGame(roomId);
    if (!engine) return;

    if (engine.discard(socket.id, tileId)) {
      roomManager.updateGameState(roomId, engine);
      broadcastGameState(roomId, engine);
      
      // Send available actions to human players only
      const room = roomManager.getRoom(roomId);
      if (room) {
        let hasHumanPending = false;
        for (const player of room.players) {
          if (!roomManager.isBot(player.id)) {
            const actions = engine.getPendingActions(player.id);
            if (actions.length > 0) {
              io.to(player.id).emit('game:action-available', actions);
              hasHumanPending = true;
            }
          }
        }
        
        // Set timeout for human actions
        if (hasHumanPending) {
          engine.setActionTimeout(ACTION_TIMEOUT_MS, () => {
            roomManager.updateGameState(roomId, engine);
            broadcastGameState(roomId, engine);
            setTimeout(() => processBotTurns(roomId), 100);
          });
        }
        
        // Process bot actions
        setTimeout(() => processBotActions(roomId), 100);
      }
    }
  });

  socket.on('game:action', (action: ActionType, tileIds?: string[]) => {
    const roomId = roomManager.getRoomIdByPlayer(socket.id);
    if (!roomId) return;

    const engine = roomManager.getGame(roomId);
    if (!engine) return;

    // Handle self-draw win
    if (action === 'hu' && !engine.getState().lastDiscard) {
      if (engine.checkSelfDrawWin(socket.id)) {
        roomManager.updateGameState(roomId, engine);
        broadcastGameState(roomId, engine);
      }
      return;
    }

    // Handle concealed kong
    if (action === 'kong' && tileIds && tileIds.length === 4) {
      if (engine.declareConcealedKong(socket.id, tileIds)) {
        roomManager.updateGameState(roomId, engine);
        broadcastGameState(roomId, engine);
      }
      return;
    }

    // Handle response to discard
    if (engine.respondToAction(socket.id, action, tileIds)) {
      engine.clearActionTimeout();
      roomManager.updateGameState(roomId, engine);
      broadcastGameState(roomId, engine);
      
      // Continue with bot turns after action resolves
      setTimeout(() => processBotTurns(roomId), 100);
    }
  });

  socket.on('game:next-round', () => {
    const roomId = roomManager.getRoomIdByPlayer(socket.id);
    if (!roomId) return;

    const room = roomManager.getRoom(roomId);
    if (!room || room.hostId !== socket.id) return; // Only host can advance round

    const engine = roomManager.getGame(roomId);
    if (!engine) return;

    if (engine.nextRound()) {
      roomManager.updateGameState(roomId, engine);
      
      // Send personalized game state to each player
      for (const player of room.players) {
        if (!roomManager.isBot(player.id)) {
          io.to(player.id).emit('game:state', engine.getPlayerState(player.id));
        }
      }
      
      // Start bot processing for new round
      setTimeout(() => processBotTurns(roomId), 500);
    } else if (engine.isGameOver()) {
      // Game is over, broadcast final state
      roomManager.updateGameState(roomId, engine);
      broadcastGameState(roomId, engine);
    }
  });

  socket.on('disconnect', () => {
    console.log(`Player disconnected: ${socket.id}`);
    
    const roomId = roomManager.getRoomIdByPlayer(socket.id);
    if (roomId) {
      const room = roomManager.leaveRoom(socket.id);
      if (room) {
        io.to(roomId).emit('room:updated', room);
        io.to(roomId).emit('player:left', socket.id);
      }
      io.emit('room:list', roomManager.getAllRooms());
    }
    
    playerNames.delete(socket.id);
  });
});

function broadcastGameState(roomId: string, engine: ReturnType<RoomManager['getGame']>) {
  if (!engine) return;
  
  const room = roomManager.getRoom(roomId);
  if (!room) return;

  const state = engine.getState();

  for (const player of room.players) {
    if (!roomManager.isBot(player.id)) {
      io.to(player.id).emit('game:state', engine.getPlayerState(player.id));
    }
  }

  // Emit round result when round ends
  if (state.phase === 'round-end') {
    const roundResult = engine.getLastRoundResult();
    if (roundResult) {
      for (const player of room.players) {
        if (!roomManager.isBot(player.id)) {
          io.to(player.id).emit('game:round-result', roundResult);
        }
      }
    }
  }
}

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
