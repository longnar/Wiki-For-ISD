// Frame data thật trích từ game, hiện ngay trong lúc chờ database (backend có thể mất cả phút để khởi động).
// 'virtual:game-moves' = bản nhẹ của game_framedata.json do plugin trong vite.config.mjs cắt lúc build: không có link ảnh hitbox,
// chỉ đánh dấu hasHitbox để trang chừa chỗ "Đang tải ảnh…". Tải riêng khi mở trang frame data.
import { findGameStats } from './gameCharacterStats';

export async function loadGameMoves(characterName) {
  const key = findGameStats({ name: characterName })?.name;
  if (!key) return [];
  const { default: data } = await import('virtual:game-moves');
  return (data.characters[key] || []).map((m) => ({ ...m, version: data.version }));
}
