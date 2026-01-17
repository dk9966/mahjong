import type { Tile as TileType, TileInstance } from '../../../shared/src/types';

interface TileProps {
  tile: TileInstance;
  onClick?: () => void;
  selected?: boolean;
  disabled?: boolean;
  hidden?: boolean;
  small?: boolean;
  horizontal?: boolean;
}

const TILE_SYMBOLS: Record<string, string> = {
  // Characters (wan)
  'wan-1': '一萬',
  'wan-2': '二萬',
  'wan-3': '三萬',
  'wan-4': '四萬',
  'wan-5': '五萬',
  'wan-6': '六萬',
  'wan-7': '七萬',
  'wan-8': '八萬',
  'wan-9': '九萬',
  // Dots (tong)
  'tong-1': '一筒',
  'tong-2': '二筒',
  'tong-3': '三筒',
  'tong-4': '四筒',
  'tong-5': '五筒',
  'tong-6': '六筒',
  'tong-7': '七筒',
  'tong-8': '八筒',
  'tong-9': '九筒',
  // Bamboo (tiao)
  'tiao-1': '一條',
  'tiao-2': '二條',
  'tiao-3': '三條',
  'tiao-4': '四條',
  'tiao-5': '五條',
  'tiao-6': '六條',
  'tiao-7': '七條',
  'tiao-8': '八條',
  'tiao-9': '九條',
  // Winds
  'wind-east': '東',
  'wind-south': '南',
  'wind-west': '西',
  'wind-north': '北',
  // Dragons
  'dragon-red': '中',
  'dragon-green': '發',
  'dragon-white': '白',
  // Flowers
  'flower-plum': '梅',
  'flower-orchid': '蘭',
  'flower-chrysanthemum': '菊',
  'flower-bamboo': '竹',
  'flower-spring': '春',
  'flower-summer': '夏',
  'flower-autumn': '秋',
  'flower-winter': '冬'
};

function getTileKey(tile: TileType): string {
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

function getTileClass(tile: TileType): string {
  if (tile.type === 'dragon') {
    if (tile.dragon === 'red') return 'tile--red';
    if (tile.dragon === 'green') return 'tile--green';
  }
  if (tile.type === 'flower') return 'tile--flower';
  return '';
}

export function Tile({ tile, onClick, selected, disabled, hidden, small, horizontal }: TileProps) {
  const key = getTileKey(tile.tile);
  const symbol = TILE_SYMBOLS[key] || '?';
  const colorClass = getTileClass(tile.tile);
  
  const classes = [
    'tile',
    colorClass,
    selected && 'tile--selected',
    disabled && 'tile--disabled',
    hidden && 'tile--hidden',
    small && 'tile--small',
    horizontal && 'tile--horizontal',
    onClick && !disabled && 'tile--clickable'
  ].filter(Boolean).join(' ');

  const isClickable = onClick && !disabled;
  
  return (
    <div 
      className={classes} 
      onClick={!disabled ? onClick : undefined}
      role={isClickable ? 'button' : undefined}
      tabIndex={isClickable ? 0 : undefined}
      aria-label={hidden ? 'Hidden tile' : symbol}
      onKeyDown={isClickable ? (e) => e.key === 'Enter' && onClick?.() : undefined}
    >
      {hidden ? (
        <div className="tile__back" />
      ) : (
        <div className="tile__face">
          <span className="tile__symbol">{symbol}</span>
        </div>
      )}
    </div>
  );
}

interface TileGroupProps {
  tiles: TileInstance[];
  hidden?: boolean;
  small?: boolean;
  horizontal?: boolean;
}

export function TileGroup({ tiles, hidden, small, horizontal }: TileGroupProps) {
  return (
    <div className={`tile-group ${horizontal ? 'tile-group--horizontal' : ''}`}>
      {tiles.map((tile) => (
        <Tile key={tile.id} tile={tile} hidden={hidden} small={small} horizontal={horizontal} />
      ))}
    </div>
  );
}
