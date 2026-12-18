/**
 * Sinh database/data/game_news.json = danh sách patch notes chính thức của Idol Showdown trên Steam.
 *
 * - Danh sách bài (tiêu đề, ngày, link) lấy từ Steam Web API ISteamNews/GetNewsForApp (appid 1742020),
 *   chỉ giữ bài "Community Announcements" của Besto Game Team (bỏ bài báo PC Gamer, PCGamesN...).
 * - Nội dung KHÔNG chép nguyên văn patch notes tiếng Anh: mỗi bài dùng bản tóm tắt tiếng Việt trong
 *   database/data/news_summaries_vi.json (khóa = gid của bài trên Steam) + link tới bài gốc.
 *
 * Cách chạy:
 *   node database/tools/extract_steam_news.js            # tải danh sách mới từ Steam rồi ghi game_news.json
 *   node database/tools/extract_steam_news.js --cache f  # đọc kết quả API đã lưu trong file f (không tải lại)
 *   DUMP_MISSING=<file> node ...                          # xuất nội dung gốc của các bài chưa có tóm tắt (để viết thêm)
 *
 * Sau đó nhập vào DB bằng nút "📦 Nhập JSON" ở trang News (admin) → POST /api/admin/news/import.
 */
const fs = require('fs');
const path = require('path');

const APP_ID = 1742020;
const API_URL = `https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=${APP_ID}&count=1000&maxlength=0&format=json`;
const ROOT = path.resolve(__dirname, '..', '..');
const SUMMARY_FILE = path.join(ROOT, 'database', 'data', 'news_summaries_vi.json');
const OUT_FILE = path.join(ROOT, 'database', 'data', 'game_news.json');

// Bỏ thẻ BBCode của Steam → văn bản thường (chỉ dùng cho DUMP_MISSING khi viết tóm tắt)
function bbcodeToText(s) {
  return String(s || '')
    .replace(/\[\*\]/g, '\n- ')
    .replace(/\[(?:h\d|p)\]/g, '\n')
    .replace(/\[\/?[a-z0-9]+(?:=[^\]]*)?\]/gi, '')
    .replace(/\{STEAM_CLAN_IMAGE\}[^\s]*/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// "Patch v5.1.12" → "v5.1.12"; "Patch 2.0.8 Hotfix" → "v2.0.8"; "Idol Showdown: Next Fes" → "v4.0.0"
function parseVersion(title) {
  const m = String(title).match(/v?\s?(\d+\.\d+(?:\.\d+)?)/i);
  if (m) return `v${m[1]}`;
  if (/Next Fes/i.test(title)) return 'v4.0.0';
  return '';
}

async function loadApi(cacheFile) {
  if (cacheFile) return JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
  const res = await fetch(API_URL);
  if (!res.ok) throw new Error(`Steam API trả về ${res.status}`);
  return res.json();
}

async function main() {
  const cacheIdx = process.argv.indexOf('--cache');
  const api = await loadApi(cacheIdx > 0 ? process.argv[cacheIdx + 1] : null);
  const items = (api.appnews?.newsitems || [])
    .filter((n) => n.feedname === 'steam_community_announcements')
    .sort((a, b) => b.date - a.date);

  const summaries = fs.existsSync(SUMMARY_FILE) ? JSON.parse(fs.readFileSync(SUMMARY_FILE, 'utf8')) : {};
  const missing = [];
  const patches = [];

  for (const n of items) {
    const gid = String(n.gid);
    const vi = summaries[gid];
    if (!vi || !vi.content) {
      missing.push(n);
      continue;
    }
    const releaseDate = new Date(n.date * 1000).toISOString().slice(0, 10);
    patches.push({
      source_id: gid,
      version: vi.version || parseVersion(n.title),
      title: vi.title || n.title.trim(),
      release_date: releaseDate,
      is_major: vi.major ? 1 : 0,
      content: `${vi.content.trim()}\n\nBài gốc (tiếng Anh): ${n.url.replace(/ /g, '%20')}`,
    });
  }

  const out = {
    source: `Steam News — Idol Showdown (appid ${APP_ID}), tóm tắt tiếng Việt`,
    generatedAt: new Date().toISOString(),
    patches,
  };
  fs.writeFileSync(OUT_FILE, `${JSON.stringify(out, null, 2)}\n`);
  console.log(`Đã ghi ${patches.length} bản cập nhật → ${path.relative(ROOT, OUT_FILE)}`);

  if (missing.length) {
    console.warn(`⚠ ${missing.length} bài chưa có tóm tắt tiếng Việt (bị bỏ qua):`);
    for (const n of missing) console.warn(`  ${n.gid}  ${n.title}`);
    if (process.env.DUMP_MISSING) {
      const dump = missing
        .map((n) => `=== ${n.gid} | ${new Date(n.date * 1000).toISOString().slice(0, 10)} | ${n.title}\n${bbcodeToText(n.contents)}`)
        .join('\n\n');
      fs.writeFileSync(process.env.DUMP_MISSING, dump);
      console.warn(`  → nội dung gốc đã xuất ra ${process.env.DUMP_MISSING}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
