// Dữ liệu dự phòng cho trang Collab khi API lỗi/chưa có: lấy thẳng từ file trích từ game
// (database/data/game_collabdata.json, sinh bởi database/tools/extract_game_collabdata.js).
import gameCollabData from '../../database/data/game_collabdata.json';

export const COLLAB_FALLBACK = gameCollabData.collabs.map((c) => ({
  ...c,
  id: c.sort_order,
  moves: c.moves.map((m, i) => ({ ...m, id: c.sort_order * 10 + i })),
}));
