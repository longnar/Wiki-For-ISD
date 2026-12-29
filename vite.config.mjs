import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// import 'virtual:game-moves' -> bản nhẹ của game_framedata.json: chỉ các cột hiện trên trang, bỏ link ảnh hitbox
const GAME_MOVES_ID = 'virtual:game-moves';
const FRAMEDATA_FILE = fileURLToPath(new URL('./database/data/game_framedata.json', import.meta.url));
const MOVE_FIELDS = [
  'CHAR_MOVE', 'move_type', 'DAMAGE', 'START_UP', 'ACTIVE', 'RECOVERY', 'ADV_ON_BLOCK', 'ADV_ON_HIT',
  'guard', 'INVULNERABILITY', 'properties', 'description',
];
const gameMovesPlugin = () => ({
  name: 'game-moves-lite',
  resolveId: (id) => (id === GAME_MOVES_ID ? `\0${GAME_MOVES_ID}` : null),
  async load(id) {
    if (id !== `\0${GAME_MOVES_ID}`) return null;
    this.addWatchFile(FRAMEDATA_FILE);
    const data = JSON.parse(await readFile(FRAMEDATA_FILE, 'utf8'));
    const characters = Object.fromEntries(Object.entries(data.characters).map(([key, c]) => [
      key,
      c.moves.map((m) => ({
        ...Object.fromEntries(MOVE_FIELDS.filter((f) => m[f] != null).map((f) => [f, m[f]])),
        ...(m.hitbox_urls?.length ? { hasHitbox: true } : {}),
      })),
    ]));
    return `export default ${JSON.stringify({ version: data.version, characters })}`;
  },
});

export default defineConfig({
  plugins: [gameMovesPlugin(), react()],
  server: {
    host: '127.0.0.1',
    port: 3000,
    open: false,
    watch: {
      usePolling: true,
    },
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      }
    }
  }
});
