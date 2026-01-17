import type { Tile, TileInstance, Meld, NumberTile } from '../../../shared/src/types';
import { tilesEqual, getTileKey } from './tiles';

interface ParsedHand {
  melds: Tile[][]; // Groups of 3 (or 4 for kong)
  pair: Tile[];
}

// Count tiles by key
function countTiles(tiles: Tile[]): Map<string, { tile: Tile; count: number }> {
  const counts = new Map<string, { tile: Tile; count: number }>();
  for (const tile of tiles) {
    const key = getTileKey(tile);
    const existing = counts.get(key);
    if (existing) {
      existing.count++;
    } else {
      counts.set(key, { tile, count: 1 });
    }
  }
  return counts;
}

// Check if tiles can form a sequence (chi)
function canFormSequence(tiles: Tile[]): boolean {
  if (tiles.length !== 3) return false;
  
  // All must be number tiles of same suit
  if (!tiles.every(t => t.type === 'number')) return false;
  const numTiles = tiles as NumberTile[];
  if (!numTiles.every(t => t.suit === numTiles[0].suit)) return false;
  
  const values = numTiles.map(t => t.value).sort((a, b) => a - b);
  return values[1] === values[0] + 1 && values[2] === values[1] + 1;
}

// Try to parse hand into melds and pair (standard winning form)
function tryParse(tiles: Tile[], melds: Tile[][], existingMelds: number): ParsedHand[] {
  const results: ParsedHand[] = [];
  
  // Need 4 melds total (including exposed) + 1 pair
  const neededMelds = 4 - existingMelds;
  
  if (tiles.length === 2 && melds.length === neededMelds) {
    // Check if remaining two tiles form a pair
    if (tilesEqual(tiles[0], tiles[1])) {
      results.push({ melds: [...melds], pair: tiles });
    }
    return results;
  }
  
  if (tiles.length === 0 || tiles.length < 2) {
    return results;
  }
  
  const counts = countTiles(tiles);
  const keys = Array.from(counts.keys()).sort();
  
  if (keys.length === 0) return results;
  
  const firstKey = keys[0];
  const first = counts.get(firstKey)!;
  
  // Try using first tile as part of a pong (triplet)
  if (first.count >= 3 && melds.length < neededMelds) {
    const remaining = tiles.filter((_, i) => {
      const key = getTileKey(tiles[i]);
      if (key === firstKey) {
        const idx = tiles.slice(0, i).filter(t => getTileKey(t) === firstKey).length;
        return idx >= 3;
      }
      return true;
    });
    
    // Actually remove 3 tiles
    const newTiles = [...tiles];
    let removed = 0;
    const pong: Tile[] = [];
    for (let i = 0; i < newTiles.length && removed < 3; i++) {
      if (getTileKey(newTiles[i]) === firstKey) {
        pong.push(newTiles[i]);
        newTiles.splice(i, 1);
        i--;
        removed++;
      }
    }
    
    results.push(...tryParse(newTiles, [...melds, pong], existingMelds));
  }
  
  // Try using first tile as part of a sequence (chi)
  if (first.tile.type === 'number' && melds.length < neededMelds) {
    const numTile = first.tile;
    if (numTile.value <= 7) {
      const second = Array.from(counts.values()).find(
        c => c.tile.type === 'number' && 
             (c.tile as NumberTile).suit === numTile.suit && 
             (c.tile as NumberTile).value === numTile.value + 1
      );
      const third = Array.from(counts.values()).find(
        c => c.tile.type === 'number' && 
             (c.tile as NumberTile).suit === numTile.suit && 
             (c.tile as NumberTile).value === numTile.value + 2
      );
      
      if (second && third) {
        const newTiles = [...tiles];
        const chi: Tile[] = [];
        
        // Remove one of each
        for (const target of [first.tile, second.tile, third.tile]) {
          const idx = newTiles.findIndex(t => tilesEqual(t, target));
          if (idx !== -1) {
            chi.push(newTiles[idx]);
            newTiles.splice(idx, 1);
          }
        }
        
        if (chi.length === 3) {
          results.push(...tryParse(newTiles, [...melds, chi], existingMelds));
        }
      }
    }
  }
  
  return results;
}

// Check for special hands
function isThirteenOrphans(tiles: Tile[]): boolean {
  if (tiles.length !== 14) return false;
  
  const required: string[] = [
    'wan-1', 'wan-9', 'tong-1', 'tong-9', 'tiao-1', 'tiao-9',
    'wind-east', 'wind-south', 'wind-west', 'wind-north',
    'dragon-red', 'dragon-green', 'dragon-white'
  ];
  
  const counts = countTiles(tiles);
  let hasPair = false;
  
  for (const key of required) {
    const count = counts.get(key)?.count || 0;
    if (count === 0) return false;
    if (count === 2) hasPair = true;
  }
  
  return hasPair;
}

function isSevenPairs(tiles: Tile[]): boolean {
  if (tiles.length !== 14) return false;
  
  const counts = countTiles(tiles);
  if (counts.size !== 7) return false;
  
  for (const { count } of counts.values()) {
    if (count !== 2) return false;
  }
  
  return true;
}

export interface WinAnalysis {
  isWinning: boolean;
  hands: ParsedHand[];
  isThirteenOrphans: boolean;
  isSevenPairs: boolean;
}

export function analyzeWin(handTiles: TileInstance[], melds: Meld[]): WinAnalysis {
  const tiles = handTiles.map(t => t.tile);
  const meldCount = melds.length;
  
  // Check special hands (only valid with no melds)
  const thirteenOrphans = meldCount === 0 && isThirteenOrphans(tiles);
  const sevenPairs = meldCount === 0 && isSevenPairs(tiles);
  
  // Standard hand parsing
  const hands = tryParse(tiles, [], meldCount);
  
  return {
    isWinning: hands.length > 0 || thirteenOrphans || sevenPairs,
    hands,
    isThirteenOrphans: thirteenOrphans,
    isSevenPairs: sevenPairs
  };
}

// Check if player can win with a specific tile
export function canWinWith(handTiles: TileInstance[], melds: Meld[], winningTile: Tile): boolean {
  const testHand = [...handTiles, { id: 'test', tile: winningTile }];
  return analyzeWin(testHand, melds).isWinning;
}
