"use client";

import { useSocket } from "@/context/SocketContext";
import { Lobby } from "@/components/Lobby";
import { Room } from "@/components/Room";
import { GameScene3D } from "@/components/GameScene3D";
import { LanguageToggle } from "@/components/LanguageToggle";
import { AuthButton } from "@/components/auth/AuthButton";

export default function HomePage() {
  const { isConnected, currentRoom, gameState, error } = useSocket();

  if (gameState) {
    return (
      <div className="app">
        <GameScene3D />
      </div>
    );
  }

  return (
    <div className="app">
      <header className="app__header">
        <LanguageToggle />
        <div className="app__header-right">
          <div
            className={`app__status ${isConnected ? "app__status--connected" : ""}`}
          >
            {isConnected ? "" : "Connecting..."}
          </div>
          <AuthButton />
        </div>
      </header>

      {error && <div className="app__error">{error}</div>}

      <main className="app__main">{currentRoom ? <Room /> : <Lobby />}</main>
    </div>
  );
}
