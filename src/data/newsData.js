// Dữ liệu dự phòng cho trang News khi API lỗi/chưa có: lấy thẳng từ danh sách patch notes chính thức
// trên Steam (database/data/game_news.json, sinh bởi database/tools/extract_steam_news.js).
// Nội dung là bản tóm tắt tiếng Việt (database/data/news_summaries_vi.json) kèm link bài gốc.
import gameNewsData from '../../database/data/game_news.json';

export const GAME_NEWS_JSON = gameNewsData;

export const INITIAL_NEWS_PATCHES = gameNewsData.patches.map((p, i) => ({
  ...p,
  id: i + 1,
}));
