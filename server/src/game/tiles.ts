import { v4 as uuid } from 'uuid';
import type { 
  Tile, TileInstance, Suit, Wind, Dragon, Flower,
  NumberTile, WindTile, DragonTile, FlowerTile 
} from '../../../shared/src/types';

const SUITS: Suit[] = ['wan', 'tong', 'tiao'];
const WINDS: Wind[] = ['east', 'south', 'west', 'north'];
const DRAGONS: Dragon[] = ['red', 'green', 'white'];
const FLOWERS: Flower[] = [
  'plum', 'orchid', 'chrysanthemum', 'bamboo',
  'spring', 'summer', 'autumn', 'winter'
];

export function createAllTiles(): TileInstance[] {
  const tiles: TileInstance[] = [];

  // Number tiles (4 of each)
  for (const suit of SUITS) {
    for (let value = 1; value <= 9; value++) {
      for (let i = 0; i < 4; i++) {
        tiles.push({
          id: uuid(),
          tile: { type: 'number', suit, value: value as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 }
        });
      }
    }
  }

  // Wind tiles (4 of each)
  for (const wind of WINDS) {
    for (let i = 0; i < 4; i++) {
      tiles.push({
        id: uuid(),
        tile: { type: 'wind', wind }
      });
    }
  }

  // Dragon tiles (4 of each)
  for (const dragon of DRAGONS) {
    for (let i = 0; i < 4; i++) {
      tiles.push({
        id: uuid(),
        tile: { type: 'dragon', dragon }
      });
    }
  }

  // Flower tiles (1 of each)
  for (const flower of FLOWERS) {
    tiles.push({
      id: uuid(),
      tile: { type: 'flower', flower }
    });
  }

  return tiles;
}

export function shuffleTiles(tiles: TileInstance[]): TileInstance[] {
  const shuffled = [...tiles];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

export function tilesEqual(a: Tile, b: Tile): boolean {
  if (a.type !== b.type) return false;
  
  switch (a.type) {
    case 'number':
      return (b as NumberTile).suit === a.suit && (b as NumberTile).value === a.value;
    case 'wind':
      return (b as WindTile).wind === a.wind;
    case 'dragon':
      return (b as DragonTile).dragon === a.dragon;
    case 'flower':
      return (b as FlowerTile).flower === a.flower;
  }
}

export function getTileKey(tile: Tile): string {
  switch (tile.type) {
    case 'number':
      return `${tile.suit}-${tile.value}`;
    case 'wind':
      return `wind-${tile.wind}`;
    case 'dragon':
      return `dragon-${tile.dragon}`;
    case 'flower':
      return `flower-${tile.flower}`;
  }
}

export function sortTiles(tiles: TileInstance[]): TileInstance[] {
  const suitOrder: Record<string, number> = { wan: 0, tong: 1, tiao: 2 };
  const windOrder: Record<Wind, number> = { east: 0, south: 1, west: 2, north: 3 };
  const dragonOrder: Record<Dragon, number> = { red: 0, green: 1, white: 2 };

  return [...tiles].sort((a, b) => {
    const ta = a.tile;
    const tb = b.tile;

    // Type ordering: number < wind < dragon < flower
    const typeOrder = { number: 0, wind: 1, dragon: 2, flower: 3 };
    if (typeOrder[ta.type] !== typeOrder[tb.type]) {
      return typeOrder[ta.type] - typeOrder[tb.type];
    }

    if (ta.type === 'number' && tb.type === 'number') {
      if (ta.suit !== tb.suit) return suitOrder[ta.suit] - suitOrder[tb.suit];
      return ta.value - tb.value;
    }

    if (ta.type === 'wind' && tb.type === 'wind') {
      return windOrder[ta.wind] - windOrder[tb.wind];
    }

    if (ta.type === 'dragon' && tb.type === 'dragon') {
      return dragonOrder[ta.dragon] - dragonOrder[tb.dragon];
    }

    return 0;
  });
}

export function isFlower(tile: Tile): tile is FlowerTile {
  return tile.type === 'flower';
}

export function isTerminal(tile: Tile): boolean {
  return tile.type === 'number' && (tile.value === 1 || tile.value === 9);
}

export function isHonor(tile: Tile): boolean {
  return tile.type === 'wind' || tile.type === 'dragon';
}

export function isSimple(tile: Tile): boolean {
  return tile.type === 'number' && tile.value >= 2 && tile.value <= 8;
}
