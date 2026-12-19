// Chỉ số nhân vật trích từ file game (database/data/game_character_stats.json, sinh bởi
// STATS_OUT=... node database/tools/extract_game_framedata.js <assets>):
// HP (Health.maxHealth), tốc độ đi (<Tên>Data.asset), frame nhảy / dash / backdash (AnimatorController + Hurtbox),
// reversal (chiêu có Full invuln từ frame 1) và 5 chỉ số ngũ giác của màn chọn nhân vật (CharacterSelect.unity, thang 0-6).
import gameStats from '../../database/data/game_character_stats.json';

export const GAME_CHARACTER_STATS = gameStats.characters;

// Tìm theo id (wikiId 1-13) hoặc tên ("Shirakami Fubuki", "Ninomae Ina'nis", "Koseki Bijou"...)
export function findGameStats({ id, name } = {}) {
  if (id != null && GAME_CHARACTER_STATS[id]) return GAME_CHARACTER_STATS[id];
  const words = String(name || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  return Object.values(GAME_CHARACTER_STATS).find((s) => words.some((w) => w.startsWith(s.name.toLowerCase()))) || null;
}

// Đổi sang các cột của bảng character_base_stats (cộng 2 ghi chú chỉ hiển thị, không lưu DB)
export function toBaseStats(s) {
  if (!s) return null;
  return {
    HP: s.hp,
    WALKSPEED: s.walk_speed,
    JUMP_START_UP: s.jump_startup,
    DASH_START_UP: s.dash?.frames ?? null,
    BACKDASH: s.backdash?.frames ?? null,
    // không có chiêu riêng bất tử từ frame 1 -> chuỗi rỗng (6M+H là cơ chế chung, không ghi)
    REVERSAL: s.reversal || '',
    BACKDASH_NOTE: s.backdash?.invulnerability ? `(${s.backdash.invulnerability})` : '',
    DASH_NOTE: s.dash?.min_frames
      ? `(thả nút tiến: dừng sớm nhất F${s.dash.min_frames} + ${s.dash.break_frames}F hãm)`
      : '(bước lướt, không chạy liên tục)',
  };
}

// Các cột lưu trong DB, dùng khi so / ghi chỉ số
export const BASE_STAT_FIELDS = ['HP', 'WALKSPEED', 'JUMP_START_UP', 'DASH_START_UP', 'BACKDASH', 'REVERSAL'];
