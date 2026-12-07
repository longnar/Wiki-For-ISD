// Import 13 cặp ảnh nút nhân vật
// Lưu ý: Trong file export Figma, các file gắn nhãn "_hover" thực chất là ảnh xám viền khung (chưa chọn)
// còn các file "_default" là ảnh có màu rực rỡ (khi được chọn/hover)
import cocoColor from '../assets/buttons/coco_default.png';
import cocoGray from '../assets/buttons/coco_hover.png';
import inaColor from '../assets/buttons/ina_default.png';
import inaGray from '../assets/buttons/ina_hover.png';
import koroneColor from '../assets/buttons/korone_default.png';
import koroneGray from '../assets/buttons/korone_hover.png';
import soraColor from '../assets/buttons/sora_default.png';
import soraGray from '../assets/buttons/sora_hover.png';
import suiseiColor from '../assets/buttons/suisei_default.png';
import suiseiGray from '../assets/buttons/suisei_hover.png';
import pekoraColor from '../assets/buttons/pekora_default.png';
import pekoraGray from '../assets/buttons/pekora_hover.png';
import ollieColor from '../assets/buttons/ollie_default.png';
import ollieGray from '../assets/buttons/ollie_hover.png';
import bibooColor from '../assets/buttons/biboo_default.png';
import bibooGray from '../assets/buttons/biboo_hover.png';
import fubukiColor from '../assets/buttons/fubuki_default.png';
import fubukiGray from '../assets/buttons/fubuki_hover.png';
import koyoriColor from '../assets/buttons/koyori_default.png';
import koyoriGray from '../assets/buttons/koyori_hover.png';
import akiColor from '../assets/buttons/aki_default.png';
import akiGray from '../assets/buttons/aki_hover.png';
import ayameColor from '../assets/buttons/ayame_default.png';
import ayameGray from '../assets/buttons/ayame_hover.png';
import botanColor from '../assets/buttons/botan_default.png';
import botanGray from '../assets/buttons/botan_hover.png';

import randomTile from '../assets/buttons/random.png';

// Kích thước vùng chứa cụm nút (giữ đúng khung Figma 528 x 597px để không đổi CSS)
export const FIGMA_BUTTON_CLUSTER = {
  width: 528.06,
  height: 597.05,
  buttonWidth: 148,
  buttonHeight: 148,
};

// Bố cục giống màn chọn nhân vật trong game (scene CharacterSelect, CharacterDiamond/CharacterButtons):
// anchoredPosition (gx, gy) của từng nút, hàng 1-2-3-2-3-2-1 từ trên xuống, ô Random ở đỉnh.
// Toạ độ game (đơn vị UI) được co theo GAME_SCALE để vừa khung 597px chiều cao rồi căn giữa theo chiều ngang.
const GAME_LAYOUT = [
  { key: 'random', gx: 0, gy: 189.7 },
  { key: 'fubuki', gx: -77.5, gy: 112.2 },
  { key: 'korone', gx: 77.5, gy: 112.2 },
  { key: 'suisei', gx: -155, gy: 34.7 },
  { key: 'koyori', gx: 0, gy: 34.7 },
  { key: 'sora', gx: 155, gy: 34.7 },
  { key: 'ollie', gx: -77.5, gy: -42.8 },
  { key: 'ina', gx: 77.5, gy: -42.8 },
  { key: 'aki', gx: -155, gy: -120.3 },
  { key: 'pekora', gx: 0, gy: -120.3 },
  { key: 'ayame', gx: 155, gy: -120.3 },
  { key: 'coco', gx: -77.5, gy: -197.8 },
  { key: 'botan', gx: 77.5, gy: -197.8 },
  { key: 'biboo', gx: 0, gy: -273.9 },
];
const GY_TOP = 189.7, GY_BOTTOM = -273.9, GX_MIN = -155, GX_MAX = 155;
const GAME_SCALE = (FIGMA_BUTTON_CLUSTER.height - FIGMA_BUTTON_CLUSTER.buttonWidth) / (GY_TOP - GY_BOTTOM);
const OFFSET_X = (FIGMA_BUTTON_CLUSTER.width - ((GX_MAX - GX_MIN) * GAME_SCALE + FIGMA_BUTTON_CLUSTER.buttonWidth)) / 2;

const CHARACTER_INFO = {
  fubuki: { name: 'Shirakami Fubuki', shortName: 'Fubuki', defaultImg: fubukiGray, hoverImg: fubukiColor, color: '#38bdf8' },
  korone: { name: 'Inugami Korone', shortName: 'Korone', defaultImg: koroneGray, hoverImg: koroneColor, color: '#eab308' },
  suisei: { name: 'Hoshimachi Suisei', shortName: 'Suisei', defaultImg: suiseiGray, hoverImg: suiseiColor, color: '#06b6d4' },
  koyori: { name: 'Hakui Koyori', shortName: 'Koyori', defaultImg: koyoriGray, hoverImg: koyoriColor, color: '#f472b6' },
  sora: { name: 'Tokino Sora', shortName: 'Sora', defaultImg: soraGray, hoverImg: soraColor, color: '#3b82f6' },
  ollie: { name: 'Kureiji Ollie', shortName: 'Ollie', defaultImg: ollieGray, hoverImg: ollieColor, color: '#ef4444' },
  ina: { name: "Ninomae Ina'nis", shortName: 'Ina', defaultImg: inaGray, hoverImg: inaColor, color: '#8b5cf6' },
  aki: { name: 'Aki Rosenthal', shortName: 'Aki', defaultImg: akiGray, hoverImg: akiColor, color: '#a3e635' },
  pekora: { name: 'Usada Pekora', shortName: 'Pekora', defaultImg: pekoraGray, hoverImg: pekoraColor, color: '#67e8f9' },
  ayame: { name: 'Nakiri Ayame', shortName: 'Ayame', defaultImg: ayameGray, hoverImg: ayameColor, color: '#f43f5e' },
  coco: { name: 'Kiryu Coco', shortName: 'Coco', defaultImg: cocoGray, hoverImg: cocoColor, color: '#f97316' },
  botan: { name: 'Shishiro Botan', shortName: 'Botan', defaultImg: botanGray, hoverImg: botanColor, color: '#94a3b8' },
  biboo: { name: 'Koseki Bijou', shortName: 'Biboo', defaultImg: bibooGray, hoverImg: bibooColor, color: '#c084fc' },
  random: { name: 'Ngẫu nhiên', shortName: 'Random', defaultImg: randomTile, hoverImg: randomTile, color: '#ffffff', isRandom: true },
};

// Ô trên lưới hình thoi (có cả ô Random), x/y = góc trên trái theo pixel của khung FIGMA_BUTTON_CLUSTER
export const CHARACTER_SELECT_SLOTS = GAME_LAYOUT.map(({ key, gx, gy }) => ({
  key,
  ...CHARACTER_INFO[key],
  x: OFFSET_X + (gx - GX_MIN) * GAME_SCALE,
  y: (GY_TOP - gy) * GAME_SCALE,
}));

// 13 nhân vật theo thứ tự trên màn chọn của game (từ trên xuống, trái sang phải)
// Thứ tự nhân vật trong game (theo thế hệ) cho các danh sách dạng hàng/cột và nút trước/sau;
// lưới kim cương vẫn giữ vị trí ô như CharacterSelect.unity.
export const CHARACTER_ROSTER_ORDER = ['sora', 'suisei', 'fubuki', 'aki', 'ayame', 'korone', 'pekora', 'coco', 'botan', 'ollie', 'ina', 'koyori', 'biboo'];

export const CHARACTER_SELECT_BUTTONS = CHARACTER_SELECT_SLOTS
  .filter((b) => !b.isRandom)
  .sort((x, y) => CHARACTER_ROSTER_ORDER.indexOf(x.key) - CHARACTER_ROSTER_ORDER.indexOf(y.key));
