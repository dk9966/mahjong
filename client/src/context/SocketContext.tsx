"use client";

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { io, Socket } from "socket.io-client";
import type {
  ActionType,
  AvailableAction,
  ClientToServerEvents,
  GameState,
  RoomState,
  RoundResult,
  ServerToClientEvents,
} from "../../../shared/src/types";

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

interface SocketContextType {
  socket: TypedSocket | null;
  isConnected: boolean;
  playerName: string;
  setPlayerName: (name: string) => void;
  rooms: RoomState[];
  currentRoom: RoomState | null;
  gameState: GameState | null;
  availableActions: AvailableAction[];
  roundResult: RoundResult | null;
  error: string | null;
  createRoom: (name: string) => Promise<RoomState | null>;
  joinRoom: (roomId: string) => Promise<RoomState | null>;
  leaveRoom: () => void;
  setReady: (ready: boolean) => void;
  addBots: () => void;
  startGame: () => void;
  draw: () => void;
  discard: (tileId: string) => void;
  action: (type: ActionType, tileIds?: string[]) => void;
  refreshRooms: () => void;
  nextRound: () => void;
}

const SocketContext = createContext<SocketContextType | null>(null);

export function SocketProvider({ children }: { children: ReactNode }) {
  const [socket, setSocket] = useState<TypedSocket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [playerName, setPlayerNameState] = useState("Player");
  const [rooms, setRooms] = useState<RoomState[]>([]);
  const [currentRoom, setCurrentRoom] = useState<RoomState | null>(null);
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [availableActions, setAvailableActions] = useState<AvailableAction[]>(
    []
  );
  const [roundResult, setRoundResult] = useState<RoundResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const playerNameRef = useRef<string>("Player");

  // Initialize playerName from localStorage after hydration
  useEffect(() => {
    const stored = localStorage.getItem("playerName");
    const name = stored || `Player ${Math.floor(Math.random() * 1000)}`;
    setPlayerNameState(name);
    playerNameRef.current = name;
    if (!stored) {
      localStorage.setItem("playerName", name);
    }
  }, []);

  useEffect(() => {
    const serverUrl =
      window.location.hostname === "localhost" ? "http://localhost:3001" : "";
    const newSocket = io(serverUrl) as TypedSocket;

    newSocket.on("connect", () => {
      setIsConnected(true);
      newSocket.emit("player:set-name", playerNameRef.current);
      newSocket.emit("room:list");
    });

    newSocket.on("disconnect", () => {
      setIsConnected(false);
    });

    newSocket.on("room:list", (roomList) => {
      setRooms(roomList);
    });

    newSocket.on("room:updated", (room) => {
      setCurrentRoom(room);
    });

    newSocket.on("game:state", (state) => {
      setGameState(state);
      setAvailableActions([]);
      if (state.phase === "playing") {
        setRoundResult(null);
      }
    });

    newSocket.on("game:action-available", (actions) => {
      setAvailableActions(actions);
    });

    newSocket.on("game:round-result", (result) => {
      setRoundResult(result);
    });

    newSocket.on("error", (message) => {
      setError(message);
      setTimeout(() => setError(null), 3000);
    });

    setSocket(newSocket);

    return () => {
      newSocket.close();
    };
  }, []);

  const setPlayerName = useCallback(
    (name: string) => {
      setPlayerNameState(name);
      playerNameRef.current = name;
      localStorage.setItem("playerName", name);
      socket?.emit("player:set-name", name);
    },
    [socket]
  );

  const createRoom = useCallback(
    (name: string): Promise<RoomState | null> => {
      return new Promise((resolve) => {
        if (!socket) {
          resolve(null);
          return;
        }
        socket.emit("room:create", name, (room) => {
          if (room) {
            setCurrentRoom(room);
          }
          resolve(room);
        });
      });
    },
    [socket]
  );

  const joinRoom = useCallback(
    (roomId: string): Promise<RoomState | null> => {
      return new Promise((resolve) => {
        socket?.emit("room:join", roomId, (room) => {
          if (room) {
            setCurrentRoom(room);
          }
          resolve(room);
        });
      });
    },
    [socket]
  );

  const leaveRoom = useCallback(() => {
    socket?.emit("room:leave");
    setCurrentRoom(null);
    setGameState(null);
    setAvailableActions([]);
    setRoundResult(null);
  }, [socket]);

  const setReady = useCallback(
    (ready: boolean) => {
      socket?.emit("player:ready", ready);
    },
    [socket]
  );

  const addBots = useCallback(() => {
    socket?.emit("room:add-bots");
  }, [socket]);

  const startGame = useCallback(() => {
    socket?.emit("game:start");
  }, [socket]);

  const draw = useCallback(() => {
    socket?.emit("game:draw");
  }, [socket]);

  const discard = useCallback(
    (tileId: string) => {
      socket?.emit("game:discard", tileId);
    },
    [socket]
  );

  const action = useCallback(
    (type: ActionType, tileIds?: string[]) => {
      socket?.emit("game:action", type, tileIds);
      setAvailableActions([]);
    },
    [socket]
  );

  const refreshRooms = useCallback(() => {
    socket?.emit("room:list");
  }, [socket]);

  const nextRound = useCallback(() => {
    socket?.emit("game:next-round");
    setRoundResult(null);
  }, [socket]);

  return (
    <SocketContext.Provider
      value={{
        socket,
        isConnected,
        playerName,
        setPlayerName,
        rooms,
        currentRoom,
        gameState,
        availableActions,
        roundResult,
        error,
        createRoom,
        joinRoom,
        leaveRoom,
        setReady,
        addBots,
        startGame,
        draw,
        discard,
        action,
        refreshRooms,
        nextRound,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error("useSocket must be used within a SocketProvider");
  }
  return context;
}
