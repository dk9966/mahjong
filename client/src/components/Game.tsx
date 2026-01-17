"use client";

import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSocket } from '@/context/SocketContext';
import { Tile, TileGroup } from './Tile';
import type { TileInstance, Wind } from '../../../shared/src/types';

export function Game() {
  const { t } = useTranslation();
  const { socket, gameState, availableActions, roundResult, draw, discard, action, leaveRoom, nextRound, currentRoom } = useSocket();
  const [selectedTile, setSelectedTile] = useState<string | null>(null);

  const myPlayerIndex = useMemo(() => {
    if (!gameState || !socket) return -1;
    return gameState.players.findIndex(p => p.id === socket.id);
  }, [gameState, socket]);

  if (!gameState || myPlayerIndex === -1) {
    return <div className="game game--loading">Loading...</div>;
  }

  const myPlayer = gameState.players[myPlayerIndex];
  const isMyTurn = gameState.currentPlayerIndex === myPlayerIndex;
  const canDraw = isMyTurn && gameState.turnPhase === 'draw';
  const canDiscard = isMyTurn && gameState.turnPhase === 'discard';
  const isHost = currentRoom?.hostId === socket?.id;
  const isRoundEnd = gameState.phase === 'round-end';
  const isGameEnd = gameState.phase === 'game-end';


  // Order players so current player is at bottom
  const orderedPlayers = useMemo(() => {
    const order = [];
    for (let i = 0; i < 4; i++) {
      const idx = (myPlayerIndex + i) % 4;
      order.push({ ...gameState.players[idx], originalIndex: idx });
    }
    return order;
  }, [gameState.players, myPlayerIndex]);

  const handleTileClick = (tile: TileInstance) => {
    if (!canDiscard) return;
    
    if (selectedTile === tile.id) {
      // Double click to discard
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

  const canSelfDrawHu = canDiscard && myPlayer.hand.length === 14;

  return (
    <div className="game">
      <div className="game__header">
        <div className="game__info">
          <span className="game__round">
            {t(`game.${gameState.roundWind}`)} {gameState.roundNumber}
          </span>
          <span className="game__tiles-remaining">
            {t('game.tilesRemaining')}: {gameState.wall.length || '??'}
          </span>
        </div>
        <button onClick={leaveRoom} className="game__leave">
          {t('room.leave')}
        </button>
      </div>

      <div className="game__table-wrapper">
        <div className="game__table">
          {/* Top player (across) */}
          <div className="game__player game__player--top">
            <PlayerInfo 
              player={orderedPlayers[2]} 
              isCurrentTurn={orderedPlayers[2].originalIndex === gameState.currentPlayerIndex}
              isDealer={orderedPlayers[2].originalIndex === gameState.dealerIndex}
            />
            <div className="game__player-tiles game__player-tiles--hidden">
              <TileGroup tiles={orderedPlayers[2].hand} hidden small />
            </div>
            {orderedPlayers[2].melds.length > 0 && (
              <div className="game__player-melds">
                {orderedPlayers[2].melds.map((meld, i) => (
                  <TileGroup key={i} tiles={meld.tiles} small />
                ))}
              </div>
            )}
          </div>

          {/* Left player */}
          <div className="game__player game__player--left">
            <PlayerInfo 
              player={orderedPlayers[3]} 
              isCurrentTurn={orderedPlayers[3].originalIndex === gameState.currentPlayerIndex}
              isDealer={orderedPlayers[3].originalIndex === gameState.dealerIndex}
            />
            <div className="game__player-tiles game__player-tiles--hidden">
              <TileGroup tiles={orderedPlayers[3].hand} hidden small />
            </div>
          </div>

          {/* Center area with discards */}
          <div className="game__center">
            <div className="game__discards">
              {gameState.players.map((player, idx) => (
                <div key={idx} className={`game__discard-area game__discard-area--${idx === myPlayerIndex ? 'bottom' : ['right', 'top', 'left'][(idx - myPlayerIndex + 4) % 4 - 1] || 'bottom'}`}>
                  {player.discards.slice(-12).map((tile) => (
                    <Tile 
                      key={tile.id} 
                      tile={tile} 
                      small 
                      disabled={tile.id !== gameState.lastDiscard?.id}
                    />
                  ))}
                </div>
              ))}
            </div>
            
            {gameState.lastDiscard && gameState.turnPhase === 'action' && (
              <div className="game__last-discard">
                <Tile tile={gameState.lastDiscard} />
              </div>
            )}
          </div>

          {/* Right player */}
          <div className="game__player game__player--right">
            <PlayerInfo 
              player={orderedPlayers[1]} 
              isCurrentTurn={orderedPlayers[1].originalIndex === gameState.currentPlayerIndex}
              isDealer={orderedPlayers[1].originalIndex === gameState.dealerIndex}
            />
            <div className="game__player-tiles game__player-tiles--hidden">
              <TileGroup tiles={orderedPlayers[1].hand} hidden small />
            </div>
          </div>

          {/* Bottom player (me) */}
          <div className="game__player game__player--bottom">
            <PlayerInfo 
              player={myPlayer} 
              isCurrentTurn={isMyTurn}
              isDealer={myPlayerIndex === gameState.dealerIndex}
            />
            
            {/* Flowers */}
            {myPlayer.flowers.length > 0 && (
              <div className="game__my-flowers">
                <TileGroup tiles={myPlayer.flowers} small />
              </div>
            )}
            
            {/* Melds */}
            {myPlayer.melds.length > 0 && (
              <div className="game__my-melds">
                {myPlayer.melds.map((meld, i) => (
                  <TileGroup key={i} tiles={meld.tiles} />
                ))}
              </div>
            )}
            
            {/* Hand */}
            <div className="game__my-hand">
              {myPlayer.hand.map((tile) => (
                <Tile
                  key={tile.id}
                  tile={tile}
                  selected={selectedTile === tile.id}
                  onClick={() => handleTileClick(tile)}
                  disabled={!canDiscard}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="game__actions">
        {canDraw && (
          <button onClick={draw} className="game__action game__action--draw">
            {t('game.draw')}
          </button>
        )}
        
        {canDiscard && selectedTile && (
          <button onClick={handleDiscard} className="game__action game__action--discard">
            {t('game.discard')}
          </button>
        )}

        {canSelfDrawHu && (
          <button onClick={handleSelfDrawHu} className="game__action game__action--hu">
            {t('game.selfDraw')}
          </button>
        )}

        {availableActions.length > 0 && (
          <div className="game__action-buttons">
            {/* Chi actions - show each option separately */}
            {chiActions.map((a, idx) => (
              <button
                key={`chi-${idx}`}
                onClick={() => handleAction('chi', a.tiles)}
                className="game__action game__action--chi"
              >
                {t('game.chi')} {formatChiTiles(a.tiles)}
              </button>
            ))}
            {/* Other actions (pong, kong, hu, pass) */}
            {otherActions.map((a) => (
              <button
                key={a.type}
                onClick={() => handleAction(a.type)}
                className={`game__action game__action--${a.type}`}
              >
                {t(`game.${a.type}`)}
              </button>
            ))}
          </div>
        )}

        {isMyTurn && (
          <div className="game__turn-indicator">
            {canDiscard ? t('game.discard') : t('game.yourTurn')}
          </div>
        )}
      </div>

      {/* Round end overlay */}
      {(isRoundEnd || isGameEnd) && (
        <div className="game__overlay">
          <div className="game__result">
            <h2>{isGameEnd ? t('game.gameEnd') : t('game.roundEnd')}</h2>
            
            {roundResult && (
              <div className="game__round-result">
                {roundResult.winner !== null ? (
                  <>
                    <p className="game__winner">
                      {gameState.players[roundResult.winner].name} {t('game.wins')}!
                    </p>
                    {roundResult.scoreResult && (
                      <div className="game__patterns">
                        <p className="game__tai">
                          {roundResult.scoreResult.tai} {t('game.tai')} - {roundResult.scoreResult.points} {t('game.points')}
                        </p>
                        <ul className="game__pattern-list">
                          {roundResult.scoreResult.patterns.map((pattern, i) => (
                            <li key={i}>
                              {pattern.nameZh} ({pattern.name}) +{pattern.tai}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="game__draw">{t('game.drawGame')}</p>
                )}
              </div>
            )}
            
            <div className="game__scores">
              {gameState.players.map((player, idx) => (
                <div key={idx} className={`game__score-row ${roundResult?.pointChanges[idx] !== 0 ? 'game__score-row--changed' : ''}`}>
                  <span>{player.name}</span>
                  <span className="game__score-value">
                    {player.score}
                    {roundResult && roundResult.pointChanges[idx] !== 0 && (
                      <span className={`game__score-change ${roundResult.pointChanges[idx] > 0 ? 'game__score-change--positive' : 'game__score-change--negative'}`}>
                        {roundResult.pointChanges[idx] > 0 ? '+' : ''}{roundResult.pointChanges[idx]}
                      </span>
                    )}
                  </span>
                </div>
              ))}
            </div>

            <div className="game__result-actions">
              {isHost && !isGameEnd && (
                <button onClick={nextRound} className="game__action game__action--next">
                  {t('game.nextRound')}
                </button>
              )}
              {!isHost && !isGameEnd && (
                <p className="game__waiting">{t('game.waitingForHost')}</p>
              )}
              <button onClick={leaveRoom} className="game__action game__action--leave">
                {t('room.leave')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface PlayerInfoProps {
  player: { name: string; score: number; seatWind: Wind; flowers?: TileInstance[] };
  isCurrentTurn: boolean;
  isDealer: boolean;
}

function PlayerInfo({ player, isCurrentTurn, isDealer }: PlayerInfoProps) {
  const { t } = useTranslation();
  
  return (
    <div className={`player-info ${isCurrentTurn ? 'player-info--active' : ''}`}>
      <span className="player-info__wind">{t(`game.${player.seatWind}`)}</span>
      <span className="player-info__name">
        {player.name}
        {isDealer && <span className="player-info__dealer">{t('game.dealer')}</span>}
      </span>
      <span className="player-info__score">{player.score}</span>
    </div>
  );
}
