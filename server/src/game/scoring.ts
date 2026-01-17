import type { 
  Tile, TileInstance, Meld, PlayerState, Wind, 
  ScoreResult, ScoringPattern, GameState 
} from '../../../shared/src/types';
import { WinAnalysis } from './winDetection';
import { getTileKey, isTerminal, isHonor, tilesEqual } from './tiles';

interface ScoringContext {
  hand: TileInstance[];
  melds: Meld[];
  flowers: TileInstance[];
  winningTile: Tile;
  isSelfDraw: boolean;
  seatWind: Wind;
  roundWind: Wind;
  analysis: WinAnalysis;
  isLastTile: boolean;
  isKongDraw: boolean;
  isRobbingKong: boolean;
}

type PatternChecker = (ctx: ScoringContext) => ScoringPattern | null;

// Pattern definitions for Taiwanese Mahjong
const patterns: PatternChecker[] = [
  // Self-draw (自摸) - 1 tai
  (ctx) => ctx.isSelfDraw ? { name: 'Self Draw', nameZh: '自摸', tai: 1 } : null,

  // Concealed hand (門清) - 1 tai
  (ctx) => ctx.melds.every(m => m.type === 'concealed-kong') 
    ? { name: 'Concealed Hand', nameZh: '門清', tai: 1 } : null,

  // No flowers (無花) - 1 tai
  (ctx) => ctx.flowers.length === 0 
    ? { name: 'No Flowers', nameZh: '無花', tai: 1 } : null,

  // Single wait (獨聽/邊張/嵌張) - 1 tai
  (ctx) => {
    // Simplified: check if only one tile could complete the hand
    // Full implementation would check the specific wait type
    return null; // TODO: implement proper wait detection
  },

  // Seat wind pong (自風刻) - 1 tai
  (ctx) => {
    const hasWindPong = [...ctx.melds, ...getMeldsFromHand(ctx)].some(m => {
      const tile = m.tiles[0]?.tile;
      return tile?.type === 'wind' && tile.wind === ctx.seatWind && m.type !== 'chi';
    });
    return hasWindPong ? { name: 'Seat Wind', nameZh: '自風刻', tai: 1 } : null;
  },

  // Round wind pong (圈風刻) - 1 tai
  (ctx) => {
    const hasWindPong = [...ctx.melds, ...getMeldsFromHand(ctx)].some(m => {
      const tile = m.tiles[0]?.tile;
      return tile?.type === 'wind' && tile.wind === ctx.roundWind && m.type !== 'chi';
    });
    return hasWindPong ? { name: 'Round Wind', nameZh: '圈風刻', tai: 1 } : null;
  },

  // Dragon pong (三元刻) - 1 tai each
  (ctx) => {
    const allMelds = [...ctx.melds, ...getMeldsFromHand(ctx)];
    const dragonPongs = allMelds.filter(m => {
      const tile = m.tiles[0]?.tile;
      return tile?.type === 'dragon' && m.type !== 'chi';
    });
    return dragonPongs.length > 0 
      ? { name: 'Dragon Pong', nameZh: '三元刻', tai: dragonPongs.length } 
      : null;
  },

  // Flower (花牌) - 1 tai per flower, 2 tai for matching seat
  (ctx) => {
    let tai = 0;
    const seatFlowers: Record<Wind, string[]> = {
      east: ['plum', 'spring'],
      south: ['orchid', 'summer'],
      west: ['chrysanthemum', 'autumn'],
      north: ['bamboo', 'winter']
    };
    
    for (const f of ctx.flowers) {
      if (f.tile.type === 'flower') {
        tai += 1;
        if (seatFlowers[ctx.seatWind].includes(f.tile.flower)) {
          tai += 1; // Extra tai for matching seat
        }
      }
    }
    
    return tai > 0 ? { name: 'Flowers', nameZh: '花牌', tai } : null;
  },

  // All flowers of one type (一色花) - 8 tai
  (ctx) => {
    const seasons = ['spring', 'summer', 'autumn', 'winter'];
    const plants = ['plum', 'orchid', 'chrysanthemum', 'bamboo'];
    
    const flowerNames = ctx.flowers
      .filter(f => f.tile.type === 'flower')
      .map(f => f.tile.type === 'flower' ? f.tile.flower : '');
    
    if (seasons.every(s => flowerNames.includes(s as any)) ||
        plants.every(p => flowerNames.includes(p as any))) {
      return { name: 'All Flowers of One Type', nameZh: '一色花', tai: 8 };
    }
    return null;
  },

  // All Pongs (碰碰胡) - 4 tai
  (ctx) => {
    const allMelds = [...ctx.melds, ...getMeldsFromHand(ctx)];
    if (allMelds.every(m => m.type !== 'chi')) {
      return { name: 'All Pongs', nameZh: '碰碰胡', tai: 4 };
    }
    return null;
  },

  // Half Flush (混一色) - 4 tai
  (ctx) => {
    const allTiles = getAllTiles(ctx);
    const suits = new Set<string>();
    let hasHonor = false;
    
    for (const tile of allTiles) {
      if (tile.type === 'number') {
        suits.add(tile.suit);
      } else if (tile.type === 'wind' || tile.type === 'dragon') {
        hasHonor = true;
      }
    }
    
    if (suits.size === 1 && hasHonor) {
      return { name: 'Half Flush', nameZh: '混一色', tai: 4 };
    }
    return null;
  },

  // Full Flush (清一色) - 8 tai
  (ctx) => {
    const allTiles = getAllTiles(ctx);
    const suits = new Set<string>();
    
    for (const tile of allTiles) {
      if (tile.type === 'number') {
        suits.add(tile.suit);
      } else if (tile.type === 'wind' || tile.type === 'dragon') {
        return null; // Has honors
      }
    }
    
    if (suits.size === 1) {
      return { name: 'Full Flush', nameZh: '清一色', tai: 8 };
    }
    return null;
  },

  // All Honors (字一色) - 8 tai
  (ctx) => {
    const allTiles = getAllTiles(ctx);
    if (allTiles.every(t => t.type === 'wind' || t.type === 'dragon')) {
      return { name: 'All Honors', nameZh: '字一色', tai: 8 };
    }
    return null;
  },

  // Small Three Dragons (小三元) - 4 tai
  (ctx) => {
    const allMelds = [...ctx.melds, ...getMeldsFromHand(ctx)];
    const dragonMelds = allMelds.filter(m => m.tiles[0]?.tile.type === 'dragon');
    const pair = ctx.analysis.hands[0]?.pair;
    
    if (dragonMelds.length === 2 && pair && pair[0]?.type === 'dragon') {
      return { name: 'Small Three Dragons', nameZh: '小三元', tai: 4 };
    }
    return null;
  },

  // Big Three Dragons (大三元) - 8 tai
  (ctx) => {
    const allMelds = [...ctx.melds, ...getMeldsFromHand(ctx)];
    const dragonMelds = allMelds.filter(m => m.tiles[0]?.tile.type === 'dragon');
    
    if (dragonMelds.length === 3) {
      return { name: 'Big Three Dragons', nameZh: '大三元', tai: 8 };
    }
    return null;
  },

  // Small Four Winds (小四喜) - 8 tai
  (ctx) => {
    const allMelds = [...ctx.melds, ...getMeldsFromHand(ctx)];
    const windMelds = allMelds.filter(m => m.tiles[0]?.tile.type === 'wind');
    const pair = ctx.analysis.hands[0]?.pair;
    
    if (windMelds.length === 3 && pair && pair[0]?.type === 'wind') {
      return { name: 'Small Four Winds', nameZh: '小四喜', tai: 8 };
    }
    return null;
  },

  // Big Four Winds (大四喜) - 16 tai
  (ctx) => {
    const allMelds = [...ctx.melds, ...getMeldsFromHand(ctx)];
    const windMelds = allMelds.filter(m => m.tiles[0]?.tile.type === 'wind');
    
    if (windMelds.length === 4) {
      return { name: 'Big Four Winds', nameZh: '大四喜', tai: 16 };
    }
    return null;
  },

  // Thirteen Orphans (十三么) - 16 tai
  (ctx) => ctx.analysis.isThirteenOrphans 
    ? { name: 'Thirteen Orphans', nameZh: '十三么', tai: 16 } : null,

  // Seven Pairs (七對子) - 4 tai
  (ctx) => ctx.analysis.isSevenPairs 
    ? { name: 'Seven Pairs', nameZh: '七對子', tai: 4 } : null,

  // Win on last tile (海底撈月/河底撈魚) - 1 tai
  (ctx) => ctx.isLastTile 
    ? { name: 'Last Tile', nameZh: ctx.isSelfDraw ? '海底撈月' : '河底撈魚', tai: 1 } : null,

  // Win on kong draw (槓上開花) - 1 tai
  (ctx) => ctx.isKongDraw 
    ? { name: 'Kong Draw', nameZh: '槓上開花', tai: 1 } : null,

  // Robbing a kong (搶槓) - 1 tai
  (ctx) => ctx.isRobbingKong 
    ? { name: 'Robbing Kong', nameZh: '搶槓', tai: 1 } : null,
];

// Helper to extract melds from analyzed hand
function getMeldsFromHand(ctx: ScoringContext): Meld[] {
  if (ctx.analysis.hands.length === 0) return [];
  
  const hand = ctx.analysis.hands[0];
  return hand.melds.map(tiles => ({
    type: tiles.length === 3 && tiles.every((t, i) => i === 0 || tilesEqual(t, tiles[0])) 
      ? 'pong' as const 
      : 'chi' as const,
    tiles: tiles.map(t => ({ id: 'inferred', tile: t }))
  }));
}

// Get all tiles in hand and melds
function getAllTiles(ctx: ScoringContext): Tile[] {
  const tiles: Tile[] = ctx.hand.map(t => t.tile);
  
  for (const meld of ctx.melds) {
    for (const t of meld.tiles) {
      tiles.push(t.tile);
    }
  }
  
  return tiles;
}

export function calculateScore(
  player: PlayerState,
  winningTile: TileInstance,
  isSelfDraw: boolean,
  gameState: GameState,
  analysis: WinAnalysis,
  isLastTile: boolean = false,
  isKongDraw: boolean = false,
  isRobbingKong: boolean = false
): ScoreResult {
  const ctx: ScoringContext = {
    hand: player.hand,
    melds: player.melds,
    flowers: player.flowers,
    winningTile: winningTile.tile,
    isSelfDraw,
    seatWind: player.seatWind,
    roundWind: gameState.roundWind,
    analysis,
    isLastTile,
    isKongDraw,
    isRobbingKong
  };

  const scoringPatterns: ScoringPattern[] = [];
  
  for (const checker of patterns) {
    const result = checker(ctx);
    if (result) {
      scoringPatterns.push(result);
    }
  }

  const totalTai = scoringPatterns.reduce((sum, p) => sum + p.tai, 0);
  const settings = { basePoints: 1, minTai: 1, maxTai: 16 }; // Default settings
  
  // Taiwanese scoring: base * 2^tai (with caps)
  const effectiveTai = Math.min(totalTai, settings.maxTai);
  const points = settings.basePoints * Math.pow(2, effectiveTai);

  return {
    tai: totalTai,
    patterns: scoringPatterns,
    points
  };
}
