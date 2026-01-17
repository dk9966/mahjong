"use client";

import { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSocket } from '@/context/SocketContext';

export function Lobby() {
  const { t } = useTranslation();
  const { rooms, playerName, setPlayerName, createRoom, joinRoom, refreshRooms } = useSocket();
  const [editingName, setEditingName] = useState(false);
  const [tempName, setTempName] = useState(playerName);
  const roomInputRef = useRef<HTMLInputElement>(null);

  const handleCreateRoom = async () => {
    const roomName = roomInputRef.current?.value.trim();
    if (roomName) {
      await createRoom(roomName);
      if (roomInputRef.current) {
        roomInputRef.current.value = '';
      }
    }
  };

  const handleSaveName = () => {
    if (tempName.trim()) {
      setPlayerName(tempName.trim());
    }
    setEditingName(false);
  };

  return (
    <div className="lobby">
      <div className="lobby__header">
        <div className="lobby__tiles-decor">
          <span className="lobby__tile-icon">東</span>
          <span className="lobby__tile-icon">南</span>
          <span className="lobby__tile-icon lobby__tile-icon--red">中</span>
          <span className="lobby__tile-icon lobby__tile-icon--green">發</span>
        </div>
        <h1 className="lobby__title">{t('app.title')}</h1>
        <p className="lobby__subtitle">{t('app.subtitle')}</p>
      </div>

      <div className="lobby__player">
        {editingName ? (
          <div className="lobby__name-edit">
            <input
              type="text"
              value={tempName}
              onChange={(e) => setTempName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSaveName()}
              className="lobby__input"
              autoFocus
            />
            <button onClick={handleSaveName} className="lobby__btn lobby__btn--primary">
              {t('common.confirm')}
            </button>
          </div>
        ) : (
          <div className="lobby__name-display">
            <span>{t('common.name')}: <strong>{playerName}</strong></span>
            <button onClick={() => { setTempName(playerName); setEditingName(true); }} className="lobby__btn lobby__btn--small">
              Edit
            </button>
          </div>
        )}
      </div>

      <div className="lobby__create">
        <input
          type="text"
          ref={roomInputRef}
          onKeyDown={(e) => e.key === 'Enter' && handleCreateRoom()}
          placeholder={t('lobby.roomName')}
          className="lobby__input"
        />
        <button onClick={handleCreateRoom} className="lobby__btn lobby__btn--primary">
          {t('lobby.createRoom')}
        </button>
      </div>

      <div className="lobby__rooms">
        <div className="lobby__rooms-header">
          <h2>{t('lobby.title')}</h2>
          <button onClick={refreshRooms} className="lobby__btn lobby__btn--small">
            {t('lobby.refresh')}
          </button>
        </div>

        {rooms.length === 0 ? (
          <p className="lobby__empty">{t('lobby.noRooms')}</p>
        ) : (
          <ul className="lobby__room-list">
            {rooms.map((room) => (
              <li key={room.id} className="lobby__room-item">
                <div className="lobby__room-info">
                  <span className="lobby__room-name">{room.name}</span>
                  <span className="lobby__room-players">
                    {t('lobby.players')}: {room.players.length}/4
                  </span>
                </div>
                <button
                  onClick={() => joinRoom(room.id)}
                  className="lobby__btn lobby__btn--secondary"
                  disabled={room.players.length >= 4}
                >
                  {t('lobby.joinRoom')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
