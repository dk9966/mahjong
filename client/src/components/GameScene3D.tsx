"use client";

import { Suspense, useMemo, useState, useEffect, useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Environment, ContactShadows, PerspectiveCamera } from '@react-three/drei';
import { useTranslation } from 'react-i18next';
import { useSocket } from '@/context/SocketContext';
import { Tile3D, TileRow3D } from './Tile3D';
import { SpectatorControls } from './SpectatorControls';
import type { TileInstance, PlayerState } from '../../../shared/src/types';
import * as THREE from 'three';

function Table() {
  return (
    <group>
      {/* Main table surface */}
      <mesh position={[0, -0.1, 0]} receiveShadow>
        <cylinderGeometry args={[6, 6, 0.2, 64]} />
        <meshStandardMaterial 
          color="#0a4a26" 
          roughness={0.8}
          metalness={0.1}
        />
      </mesh>
      
      {/* Table rim */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <torusGeometry args={[6, 0.15, 16, 64]} />
        <meshStandardMaterial 
          color="#3a2518" 
          roughness={0.4}
          metalness={0.3}
        />
      </mesh>

      {/* Center discard area */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} receiveShadow>
        <planeGeometry args={[4, 4]} />
        <meshStandardMaterial 
          color="#073d1f" 
          roughness={0.9}
        />
      </mesh>
    </group>
  );
}

interface PlayerArea3DProps {
  player: PlayerState & { originalIndex: number };
  position: 'bottom' | 'right' | 'top' | 'left';
  isCurrentPlayer: boolean;
  isSelf: boolean;
  selectedTile: string | null;
  onTileClick?: (tile: TileInstance) => void;
  canInteract: boolean;
}

function PlayerArea3D({ 
  player, 
  position, 
  isCurrentPlayer, 
  isSelf,
  selectedTile,
  onTileClick,
  canInteract
}: PlayerArea3DProps) {
  const positionConfig: Record<string, { pos: [number, number, number]; rot: number }> = {
    bottom: { pos: [0, 0, 4.5], rot: 0 },
    right: { pos: [4.5, 0, 0], rot: -90 },
    top: { pos: [0, 0, -4.5], rot: 180 },
    left: { pos: [-4.5, 0, 0], rot: 90 },
  };

  const config = positionConfig[position];
  const rotation: [number, number, number] = [0, config.rot * Math.PI / 180, 0];

  return (
    <group position={config.pos} rotation={rotation}>
      {/* Player hand */}
      <TileRow3D
        tiles={player.hand}
        position={[0, 0.3, 0]}
        hidden={!isSelf}
        onTileClick={isSelf && canInteract ? onTileClick : undefined}
        selectedId={isSelf ? selectedTile : null}
        disabled={!canInteract}
        scale={isSelf ? 1 : 0.7}
        spacing={isSelf ? 0.65 : 0.5}
      />

      {/* Player flowers (only for self) */}
      {isSelf && player.flowers && player.flowers.length > 0 && (
        <group position={[-3, 0.2, 0.5]}>
          <TileRow3D
            tiles={player.flowers}
            position={[0, 0, 0]}
            scale={0.5}
            spacing={0.4}
          />
        </group>
      )}

      {/* Player melds */}
      {player.melds.length > 0 && (
        <group position={[3, 0.2, 0.5]}>
          {player.melds.map((meld, i) => (
            <TileRow3D
              key={i}
              tiles={meld.tiles}
              position={[-i * 2.5, 0, 0]}
              scale={0.6}
              spacing={0.5}
            />
          ))}
        </group>
      )}

      {/* Current turn indicator */}
      {isCurrentPlayer && (
        <mesh position={[0, 0.05, 1]}>
          <ringGeometry args={[0.3, 0.4, 32]} />
          <meshBasicMaterial color="#22d3ee" transparent opacity={0.8} />
        </mesh>
      )}
    </group>
  );
}

function DiscardArea({ discards }: { discards: TileInstance[] }) {
  const recentDiscards = discards.slice(-12);
  
  return (
    <group position={[0, 0.15, 0]}>
      {recentDiscards.map((tile, index) => {
        const row = Math.floor(index / 6);
        const col = index % 6;
        const x = (col - 2.5) * 0.5;
        const z = (row - 0.5) * 0.7;
        
        return (
          <Tile3D
            key={tile.id}
            tile={tile}
            position={[x, 0, z]}
            scale={0.6}
          />
        );
      })}
    </group>
  );
}

export function GameScene3D() {
  const { t } = useTranslation();
  const { socket, gameState, availableActions, roundResult, draw, discard, action, leaveRoom, nextRound, currentRoom } = useSocket();
  const [selectedTile, setSelectedTile] = useState<string | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  const myPlayerIndex = useMemo(() => {
    if (!gameState || !socket) return -1;
    return gameState.players.findIndex(p => p.id === socket.id);
  }, [gameState, socket]);

  if (!gameState || myPlayerIndex === -1) {
    return (
      <div className="game-loading">
        <div className="game-loading__spinner" />
        <p>Loading game...</p>
      </div>
    );
  }

  const myPlayer = gameState.players[myPlayerIndex];
  const isMyTurn = gameState.currentPlayerIndex === myPlayerIndex;
  const canDraw = isMyTurn && gameState.turnPhase === 'draw';
  const canDiscard = isMyTurn && gameState.turnPhase === 'discard';
  const isHost = currentRoom?.hostId === socket?.id;
  const isRoundEnd = gameState.phase === 'round-end';
  const isGameEnd = gameState.phase === 'game-end';
  
  // Detect spectator mode: available when not player's turn or game has ended
  const isSpectatorMode = !isMyTurn || isRoundEnd || isGameEnd;
  
  // Self-draw hu detection
  const canSelfDrawHu = canDiscard && myPlayer.hand.length === 14;

  // Order players so current player is at bottom
  const orderedPlayers = useMemo(() => {
    const order: (PlayerState & { originalIndex: number })[] = [];
    for (let i = 0; i < 4; i++) {
      const idx = (myPlayerIndex + i) % 4;
      order.push({ ...gameState.players[idx], originalIndex: idx });
    }
    return order;
  }, [gameState.players, myPlayerIndex]);

  const positions: ('bottom' | 'right' | 'top' | 'left')[] = ['bottom', 'right', 'top', 'left'];

  const handleTileClick = (tile: TileInstance) => {
    if (!canDiscard) return;
    
    if (selectedTile === tile.id) {
      discard(tile.id);
      setSelectedTile(null);
    } else {
      setSelectedTile(tile.id);
    }
  };

  const handleDiscard = () => {
    if (selectedTile) {
      discard(selectedTile);
      setSelectedTile(null);
    }
  };

  const handleAction = (type: 'chi' | 'pong' | 'kong' | 'hu' | 'pass', tiles?: TileInstance[]) => {
    if (tiles) {
      action(type, tiles.map(t => t.id));
    } else {
      const actionData = availableActions.find(a => a.type === type);
      if (actionData) {
        action(type, actionData.tiles?.map(t => t.id));
      } else {
        action(type);
      }
    }
  };

  // Group chi options separately since there can be multiple
  const chiActions = availableActions.filter(a => a.type === 'chi');
  const otherActions = availableActions.filter(a => a.type !== 'chi');
  
  // Format chi tiles for display (e.g., "1-2" for tiles to complete sequence)
  const formatChiTiles = (tiles?: TileInstance[]) => {
    if (!tiles || tiles.length === 0) return '';
    return tiles.map(t => {
      if (t.tile.type === 'number') return t.tile.value;
      return '';
    }).join('-');
  };

  const handleSelfDrawHu = () => {
    action('hu');
  };

  // Combine all discards
  const allDiscards = gameState.players.flatMap(p => p.discards);

  return (
    <div className="game-3d">
      <div className="game-3d__header">
        <div className="game-3d__info">
          <span className="game-3d__round">
            {t(`game.${gameState.roundWind}`)} {gameState.roundNumber}
          </span>
          <span className="game-3d__tiles">
            {t('game.tilesRemaining')}: {gameState.wall.length || '??'}
          </span>
        </div>
        <button onClick={leaveRoom} className="game-3d__leave">
          {t('room.leave')}
        </button>
      </div>

      {isSpectatorMode && (
        <div className="game-3d__spectator-indicator">
          <div className="game-3d__spectator-badge">
            {t('game.spectatorMode') || 'Spectator Mode'}
          </div>
          <div className="game-3d__spectator-hint">
            {t('game.spectatorControls') || 'WASD: Move | Space/Shift: Up/Down | Mouse: Look'}
          </div>
        </div>
      )}

      <div className={`game-3d__canvas ${isSpectatorMode ? 'game-3d__canvas--spectator' : ''}`}>
        <Canvas shadows>
          <PerspectiveCamera 
            ref={cameraRef}
            makeDefault 
            position={[0, 8, 10]} 
            fov={45} 
          />
          {isSpectatorMode ? (
            <SpectatorControls enabled={isSpectatorMode} />
          ) : (
            <OrbitControls 
              enablePan={false}
              minDistance={8}
              maxDistance={20}
              minPolarAngle={Math.PI / 6}
              maxPolarAngle={Math.PI / 2.5}
            />
          )}
          
          <ambientLight intensity={0.4} />
          <directionalLight
            position={[5, 10, 5]}
            intensity={1}
            castShadow
            shadow-mapSize={[2048, 2048]}
          />
          <pointLight position={[0, 5, 0]} intensity={0.5} color="#22d3ee" />
          
          <Suspense fallback={null}>
            <Environment preset="city" />
            <Table />
            
            {orderedPlayers.map((player, index) => (
              <PlayerArea3D
                key={player.id}
                player={player}
                position={positions[index]}
                isCurrentPlayer={player.originalIndex === gameState.currentPlayerIndex}
                isSelf={index === 0}
                selectedTile={selectedTile}
                onTileClick={handleTileClick}
                canInteract={canDiscard}
              />
            ))}

            <DiscardArea discards={allDiscards} />
            
            <ContactShadows
              position={[0, -0.09, 0]}
              opacity={0.5}
              scale={15}
              blur={2}
            />
          </Suspense>
        </Canvas>
      </div>

      <div className="game-3d__hud">
        {/* Player info cards */}
        <div className="game-3d__players">
          {orderedPlayers.map((player, index) => (
            <div 
              key={player.id}
              className={`game-3d__player-card ${player.originalIndex === gameState.currentPlayerIndex ? 'game-3d__player-card--active' : ''} ${index === 0 ? 'game-3d__player-card--self' : ''}`}
            >
              <span className="game-3d__player-wind">{t(`game.${player.seatWind}`)}</span>
              <span className="game-3d__player-name">
                {player.name}
                {player.originalIndex === gameState.dealerIndex && (
                  <span className="game-3d__player-dealer">{t('game.dealer')}</span>
                )}
              </span>
              <span className="game-3d__player-score">{player.score}</span>
            </div>
          ))}
        </div>

        {/* Action buttons */}
        <div className="game-3d__actions">
          {canDraw && (
            <button onClick={draw} className="game-3d__btn game-3d__btn--draw">
              {t('game.draw')}
            </button>
          )}
          
          {canDiscard && selectedTile && (
            <button onClick={handleDiscard} className="game-3d__btn game-3d__btn--discard">
              {t('game.discard')}
            </button>
          )}

          {canSelfDrawHu && (
            <button onClick={handleSelfDrawHu} className="game-3d__btn game-3d__btn--hu">
              {t('game.selfDraw')}
            </button>
          )}

          {availableActions.length > 0 && (
            <div className="game-3d__action-group">
              {/* Chi actions - show each option separately */}
              {chiActions.map((a, idx) => (
                <button
                  key={`chi-${idx}`}
                  onClick={() => handleAction('chi', a.tiles)}
                  className="game-3d__btn game-3d__btn--chi"
                >
                  {t('game.chi')} {formatChiTiles(a.tiles)}
                </button>
              ))}
              {/* Other actions (pong, kong, hu, pass) */}
              {otherActions.map((a) => (
                <button
                  key={a.type}
                  onClick={() => handleAction(a.type)}
                  className={`game-3d__btn game-3d__btn--${a.type}`}
                >
                  {t(`game.${a.type}`)}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Round end overlay */}
      {(isRoundEnd || isGameEnd) && (
        <div className="game-3d__overlay">
          <div className="game-3d__result">
            <h2 className="game-3d__result-title">{isGameEnd ? t('game.gameEnd') : t('game.roundEnd')}</h2>
            
            {roundResult && (
              <div className="game-3d__round-result">
                {roundResult.winner !== null ? (
                  <>
                    <p className="game-3d__winner">
                      {gameState.players[roundResult.winner].name} {t('game.wins')}!
                    </p>
                    {roundResult.scoreResult && (
                      <div className="game-3d__patterns">
                        <p className="game-3d__tai">
                          {roundResult.scoreResult.tai} {t('game.tai')} - {roundResult.scoreResult.points} {t('game.points')}
                        </p>
                        <ul className="game-3d__pattern-list">
                          {roundResult.scoreResult.patterns.map((pattern, i) => (
                            <li key={i} className="game-3d__pattern-item">
                              {pattern.nameZh} ({pattern.name}) +{pattern.tai}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="game-3d__draw">{t('game.drawGame')}</p>
                )}
              </div>
            )}
            
            <div className="game-3d__scores">
              {gameState.players.map((player, idx) => (
                <div key={idx} className={`game-3d__score-row ${roundResult?.pointChanges[idx] !== 0 ? 'game-3d__score-row--changed' : ''}`}>
                  <span className="game-3d__score-name">{player.name}</span>
                  <span className="game-3d__score-value">
                    {player.score}
                    {roundResult && roundResult.pointChanges[idx] !== 0 && (
                      <span className={`game-3d__score-change ${roundResult.pointChanges[idx] > 0 ? 'game-3d__score-change--positive' : 'game-3d__score-change--negative'}`}>
                        {roundResult.pointChanges[idx] > 0 ? '+' : ''}{roundResult.pointChanges[idx]}
                      </span>
                    )}
                  </span>
                </div>
              ))}
            </div>

            <div className="game-3d__result-actions">
              {isHost && !isGameEnd && (
                <button onClick={nextRound} className="game-3d__btn game-3d__btn--next">
                  {t('game.nextRound')}
                </button>
              )}
              {!isHost && !isGameEnd && (
                <p className="game-3d__waiting">{t('game.waitingForHost')}</p>
              )}
              <button onClick={leaveRoom} className="game-3d__btn game-3d__btn--leave">
                {t('room.leave')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
