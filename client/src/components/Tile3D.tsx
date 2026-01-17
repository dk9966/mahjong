"use client";

import { useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Text, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { Tile as TileType, TileInstance } from '../../../shared/src/types';

interface Tile3DProps {
  tile: TileInstance;
  position: [number, number, number];
  rotation?: [number, number, number];
  hidden?: boolean;
  selected?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  scale?: number;
}

const TILE_SYMBOLS: Record<string, string> = {
  'wan-1': '一萬', 'wan-2': '二萬', 'wan-3': '三萬', 'wan-4': '四萬', 'wan-5': '五萬',
  'wan-6': '六萬', 'wan-7': '七萬', 'wan-8': '八萬', 'wan-9': '九萬',
  'tong-1': '一筒', 'tong-2': '二筒', 'tong-3': '三筒', 'tong-4': '四筒', 'tong-5': '五筒',
  'tong-6': '六筒', 'tong-7': '七筒', 'tong-8': '八筒', 'tong-9': '九筒',
  'tiao-1': '一條', 'tiao-2': '二條', 'tiao-3': '三條', 'tiao-4': '四條', 'tiao-5': '五條',
  'tiao-6': '六條', 'tiao-7': '七條', 'tiao-8': '八條', 'tiao-9': '九條',
  'wind-east': '東', 'wind-south': '南', 'wind-west': '西', 'wind-north': '北',
  'dragon-red': '中', 'dragon-green': '發', 'dragon-white': '白',
  'flower-plum': '梅', 'flower-orchid': '蘭', 'flower-chrysanthemum': '菊',
  'flower-bamboo': '竹', 'flower-spring': '春', 'flower-summer': '夏',
  'flower-autumn': '秋', 'flower-winter': '冬'
};

function getTileKey(tile: TileType): string {
  switch (tile.type) {
    case 'number': return `${tile.suit}-${tile.value}`;
    case 'wind': return `wind-${tile.wind}`;
    case 'dragon': return `dragon-${tile.dragon}`;
    case 'flower': return `flower-${tile.flower}`;
  }
}

function getTileColor(tile: TileType): string {
  if (tile.type === 'dragon') {
    if (tile.dragon === 'red') return '#dc2626';
    if (tile.dragon === 'green') return '#16a34a';
  }
  if (tile.type === 'flower') return '#7c3aed';
  return '#1e293b';
}

export function Tile3D({ 
  tile, 
  position, 
  rotation = [0, 0, 0], 
  hidden = false, 
  selected = false,
  onClick,
  disabled = false,
  scale = 1
}: Tile3DProps) {
  const meshRef = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);
  
  const key = getTileKey(tile.tile);
  const symbol = TILE_SYMBOLS[key] || '?';
  const textColor = getTileColor(tile.tile);

  // Animate hover/select
  useFrame((_, delta) => {
    if (!meshRef.current) return;
    
    const targetY = position[1] + (selected ? 0.3 : hovered && !disabled ? 0.15 : 0);
    meshRef.current.position.y = THREE.MathUtils.lerp(meshRef.current.position.y, targetY, delta * 10);
  });

  const tileWidth = 0.6 * scale;
  const tileHeight = 0.8 * scale;
  const tileDepth = 0.4 * scale;

  return (
    <group
      ref={meshRef}
      position={position}
      rotation={rotation.map(r => r * Math.PI / 180) as [number, number, number]}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled && onClick) onClick();
      }}
      onPointerEnter={() => !disabled && setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      {/* Main tile body */}
      <RoundedBox
        args={[tileWidth, tileHeight, tileDepth]}
        radius={0.03 * scale}
        smoothness={4}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          color={hidden ? '#166534' : '#faf7f0'}
          roughness={hidden ? 0.6 : 0.3}
          metalness={hidden ? 0.1 : 0.05}
          envMapIntensity={0.5}
        />
      </RoundedBox>

      {/* Back pattern for hidden tiles */}
      {hidden && (
        <mesh position={[0, 0, tileDepth / 2 + 0.001]}>
          <planeGeometry args={[tileWidth * 0.8, tileHeight * 0.85]} />
          <meshStandardMaterial
            color="#134e2a"
            roughness={0.8}
          />
        </mesh>
      )}

      {/* Face with symbol */}
      {!hidden && (
        <group position={[0, 0, tileDepth / 2 + 0.001]}>
          {/* Symbol text */}
          <Text
            fontSize={0.22 * scale}
            color={textColor}
            anchorX="center"
            anchorY="middle"
            font="/fonts/NotoSansTC-Bold.ttf"
          >
            {symbol}
          </Text>
        </group>
      )}

      {/* Selection glow */}
      {selected && (
        <mesh scale={[1.1, 1.1, 1.1]}>
          <boxGeometry args={[tileWidth, tileHeight, tileDepth]} />
          <meshBasicMaterial
            color="#3b82f6"
            transparent
            opacity={0.3}
            side={THREE.BackSide}
          />
        </mesh>
      )}

      {/* Hover glow */}
      {hovered && !disabled && !selected && (
        <mesh scale={[1.05, 1.05, 1.05]}>
          <boxGeometry args={[tileWidth, tileHeight, tileDepth]} />
          <meshBasicMaterial
            color="#06b6d4"
            transparent
            opacity={0.2}
            side={THREE.BackSide}
          />
        </mesh>
      )}
    </group>
  );
}

// Group of tiles for melds/hand
interface TileRow3DProps {
  tiles: TileInstance[];
  position: [number, number, number];
  hidden?: boolean;
  onTileClick?: (tile: TileInstance) => void;
  selectedId?: string | null;
  disabled?: boolean;
  spacing?: number;
  scale?: number;
}

export function TileRow3D({
  tiles,
  position,
  hidden = false,
  onTileClick,
  selectedId,
  disabled = false,
  spacing = 0.65,
  scale = 1
}: TileRow3DProps) {
  const startX = -(tiles.length - 1) * spacing * scale / 2;

  return (
    <group position={position}>
      {tiles.map((tile, index) => (
        <Tile3D
          key={tile.id}
          tile={tile}
          position={[startX + index * spacing * scale, 0, 0]}
          hidden={hidden}
          selected={selectedId === tile.id}
          onClick={() => onTileClick?.(tile)}
          disabled={disabled}
          scale={scale}
        />
      ))}
    </group>
  );
}
