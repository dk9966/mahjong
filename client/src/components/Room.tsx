"use client";

import { useTranslation } from 'react-i18next';
import { useSocket } from '@/context/SocketContext';

export function Room() {
  const { t } = useTranslation();
  const { currentRoom, socket, setReady, addBots, startGame, leaveRoom } = useSocket();

  if (!currentRoom) return null;

  const isHost = currentRoom.hostId === socket?.id;
  const currentPlayer = currentRoom.players.find(p => p.id === socket?.id);
  const isReady = currentPlayer?.isReady || false;
  const allReady = currentRoom.players.every(p => p.isReady || p.id === currentRoom.hostId);
  const canStart = isHost && currentRoom.players.length === 4 && allReady;
  const hasBots = currentRoom.players.some(p => p.id.startsWith('bot-'));
  const needsBots = currentRoom.players.length < 4;

  return (
    <div className="room">
      <div className="room__header">
        <h1 className="room__title">{currentRoom.name}</h1>
        <button onClick={leaveRoom} className="room__btn room__btn--danger">
          {t('room.leave')}
        </button>
      </div>

      <div className="room__players">
        {[0, 1, 2, 3].map((index) => {
          const player = currentRoom.players[index];
          const windKeys = ['east', 'south', 'west', 'north'] as const;
          const windKey = windKeys[index];
          
          return (
            <div 
              key={index} 
              className={`room__player ${player ? 'room__player--filled' : ''} ${player?.id === currentRoom.hostId ? 'room__player--host' : ''}`}
            >
              <div className="room__player-wind">{t(`game.${windKey}`)}</div>
              {player ? (
                <>
                  <div className="room__player-name">
                    {player.name}
                    {player.id === currentRoom.hostId && (
                      <span className="room__player-badge">{t('room.host')}</span>
                    )}
                  </div>
                  <div className={`room__player-status ${player.isReady || player.id === currentRoom.hostId ? 'room__player-status--ready' : ''}`}>
                    {player.isReady || player.id === currentRoom.hostId ? t('room.ready') : t('room.notReady')}
                  </div>
                </>
              ) : (
                <div className="room__player-empty">{t('room.waiting')}</div>
              )}
            </div>
          );
        })}
      </div>

      <div className="room__actions">
        {!isHost && (
          <button 
            onClick={() => setReady(!isReady)} 
            className={`room__btn ${isReady ? 'room__btn--secondary' : 'room__btn--primary'}`}
          >
            {isReady ? t('room.notReady') : t('room.ready')}
          </button>
        )}
        
        {isHost && needsBots && !hasBots && (
          <button 
            onClick={addBots} 
            className="room__btn room__btn--secondary"
          >
            {t('room.fillWithBots')}
          </button>
        )}
        
        {isHost && (
          <button 
            onClick={startGame} 
            className="room__btn room__btn--primary"
            disabled={!canStart}
          >
            {currentRoom.players.length < 4 
              ? t('room.needPlayers')
              : t('room.startGame')
            }
          </button>
        )}
      </div>
    </div>
  );
}
