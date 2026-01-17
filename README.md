# Mahjong - Taiwanese Mahjong Online

A real-time multiplayer Taiwanese Mahjong game with score tracking and bilingual support (English/Mandarin).

## Features

- Real-time multiplayer (4 players)
- Taiwanese Mahjong rules with proper scoring (台數)
- Room-based matchmaking
- Bilingual UI (English / 中文)
- Score tracking
- All standard actions: Chi (吃), Pong (碰), Kong (槓), Hu (胡)
- Flower tiles with bonus scoring

## Tech Stack

- **Client**: React, TypeScript, Vite, Socket.io-client, i18next
- **Server**: Node.js, Express, Socket.io, TypeScript
- **Shared**: TypeScript types for type safety across client/server

## Getting Started

### Prerequisites

- Node.js 18+
- pnpm

### Installation

```bash
# Install dependencies
pnpm install

# Start development servers (client + server)
pnpm dev
```

The client will be available at `http://localhost:5173` and the server at `http://localhost:3001`.

### Building for Production

```bash
pnpm build
pnpm start
```

## Game Rules

This implementation follows Taiwanese Mahjong (台灣麻將) rules:

### Basic Play
1. 4 players sit at East, South, West, North positions
2. Each player receives 13 tiles (dealer gets 14)
3. Players take turns drawing and discarding tiles
4. Goal: Form a winning hand of 4 melds + 1 pair

### Actions
- **Chi (吃)**: Take discarded tile to form a sequence (only from player on your left)
- **Pong (碰)**: Take discarded tile to form a triplet
- **Kong (槓)**: Form a set of 4 identical tiles
- **Hu (胡)**: Declare a winning hand

### Scoring (台數)
Points are calculated based on patterns in your winning hand:

| Pattern | 台 | Chinese |
|---------|-------|---------|
| Self Draw | 1 | 自摸 |
| Concealed Hand | 1 | 門清 |
| No Flowers | 1 | 無花 |
| Seat/Round Wind | 1 | 自風刻/圈風刻 |
| Dragon Pong | 1 | 三元刻 |
| All Pongs | 4 | 碰碰胡 |
| Half Flush | 4 | 混一色 |
| Full Flush | 8 | 清一色 |
| Thirteen Orphans | 16 | 十三么 |
| ... and more |

## Project Structure

```
mahjong/
├── client/           # React frontend
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── i18n/
│   │   └── styles/
├── server/           # Node.js backend
│   └── src/
│       ├── game/     # Game logic
│       └── rooms/    # Room management
└── shared/           # Shared types
    └── src/
```

## License

MIT
