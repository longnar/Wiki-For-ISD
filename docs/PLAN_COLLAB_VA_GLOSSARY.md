# Kế hoạch: mục Collab + bổ sung Glossary

Ngày lập: 2026-12-07. Nguồn dữ liệu: bản export game Idol Showdown 6.0.2 (`general.dat`, `Resources/collab_prefabs`)
và Glossary đang chạy trên prod (`GET /api/glossaries`, 108 thuật ngữ).

---

## Phần A — Mục Collab

### A1. Dữ liệu game đã có

16 collab, mỗi collab có 2 chiêu. Text lấy từ `general.dat` (khóa `<Tên>_Off Collab_*`, `<Tên>_STAR Call-In_*`),
prefab ở `Resources/collab_prefabs/CO_<Tên>_callin.prefab` và `CO_<Tên>_offcollab.prefab`.

| Collab | STAR Call-In (2 STAR Meter) | Tag | Off-Collab | Superchat | Tag / ghi chú |
|---|---|---|---|---|---|
| Mio | Full Power Flaming Punch | Anti-Air, Wallbounce | Omen | 2 | 4 hiệu ứng ngẫu nhiên: độc, giảm STAR meter, giảm công, tăng damage khi đỡ |
| Marine | The Aquamarine | Multi-Hit | Hugging Pirate | 2 | — |
| Kanata | 50kg Grip | Command Grab, Knockdown | Soran Bushi | 3 | Sóng không gây damage |
| Risu | Isekai Truck | — | Non-stop Nuts | 3 | Multi-Hit; bắn hạt khi dùng đòn thường |
| Kiara | SPARKS | Multi-Hit | HINOTORI | 2 | — |
| Ame | Ground Pound | Đánh trúng đối thủ đang nằm (OTG) | Time Slow | 3 | — |
| Iroha | Eggplant Slice | Anti-Air | NinNinjanai | 2 | Anti-Air, Multi-Hit; hụt đối thủ đứng đất |
| Roboco | Hi-Spec Beam | Multi-Hit | Hi-Spec Missiles | 3 | Multi-Hit |
| Miko | Lava Disaster | Multi-Hit | Demon King Miko | 3 | Multi-Hit |
| AZKi | Zero-Guessr | Multi-Hit | ERROR | 2 | Multi-Hit |
| Moona | Supernova | Multi-Hit | High Tide | 3 | Multi-Hit |
| Kaela | Get Some Help! | — | Lvl.69 Smithing Grindset | 2 | 3 buff lần lượt (Shield…) |
| Subaru | Legendary Sausage | Multi-Hit | Oozora Police | 2 | Multi-Hit |
| Fauna | Return to Nature | Multi-Hit | Nature's Charm | 2 | Multi-Hit |
| Kronii | Hour Hand | Multi-Hit | Time Counter | 3 | — |
| Flayon | R-Trus Rampage | — | Shield | 2 | — |

Ảnh:
- Icon trong game (`Texture2D/<tên>_icon.png`) chỉ 32×32 px, Kronii không có, Flayon là `Flayon_icon_temp.png`
  → quá nhỏ cho thẻ.
- Đề xuất: dùng `hitbox_render.js` vẽ sprite của prefab `CO_<Tên>_callin` (giống ảnh tư thế chiêu không đánh), xuất
  `public/collabs/<tên>.png`. Nếu chất lượng chưa ổn thì admin tự upload ảnh thay thế.

### A2. Vị trí trong giao diện (nằm giữa Character và Glossary)

| Chỗ | File | Thay đổi |
|---|---|---|
| Thẻ ở trang chủ | `src/App.jsx` (section `directory`) | Thứ tự `Character` → **`Collab`** → `Glossary` |
| Menu trên | `src/components/SiteHeader.jsx` | Thêm nút `Collab` ngay sau `Frame Data` (prop mới `onNavigateCollab`) |
| Footer | `src/components/Footer.jsx` | Thêm `Danh sách Collab` giữa `Danh sách Nhân vật` và `Thuật ngữ Cơ bản` |
| Điều hướng | `src/App.jsx` | `activePage`: `collab` (lưới 16 collab), `collab-detail` (+ state `selectedCollabId`) |

- CSS: `.directory-card` đang `width: min(300px, 42%)`. Với 3 thẻ, flex sẽ tự co (`flex-shrink`). **Không sửa giá trị
  cũ trong `App.css`.** Nếu cần, chỉ thêm rule mới cho thẻ Collab, rồi kiểm tra ở desktop và mobile (mobile đã xếp cột).
- Component mới (CSS riêng cạnh component, có dấu chấm phẩy như các component mới):
  - `src/components/collab/CollabSelectGrid.jsx`: lưới thẻ (ảnh + tên).
  - `src/components/collab/CollabDetailView.jsx`: đầu trang (ảnh, tên) + 2 thẻ **STAR Call-In** và **Off-Collab**.
    Mỗi thẻ có tên chiêu, giá meter, mô tả tiếng Việt, tag dạng nhãn có link sang Glossary, ghi chú.
    Phase 3 thêm bảng frame data và ảnh hitbox (dùng lại cách hiển thị của `CharacterDetailView`).
  - `src/components/collab/Collab.css`
  - `src/api/collab.api.js`
  - `src/data/collabFallbackData.js`: dữ liệu dự phòng khi API lỗi, giống Glossary/News.

### A3. Backend + DB

- Migration `database/migrations/db_migration_011_collabs.sql`:
  - `collabs`: `id, name, slug, image_url, description, sort_order, created_at, updated_at`
  - `collab_moves`: `id, collab_id (FK cascade), kind ENUM('star_call_in','off_collab'), name, meter_type
    ENUM('star','superchat'), meter_cost, tags (VARCHAR, cách nhau dấu phẩy), notes TEXT, description TEXT,
    description_en TEXT`, cùng các cột frame data để trống cho phase 3 (`DAMAGE, START_UP, ACTIVE, RECOVERY,
    ADV_ON_BLOCK, ADV_ON_HIT, hitbox_url, hitbox_urls, hitbox_caption`).
  - Tách bảng riêng, không dùng chung `characters`: collab không có base stats, chiêu có giá meter, ghép được với mọi
    nhân vật.
- Entity `server/src/entities/Collab.ts`, `CollabMove.ts`.
- Module `server/src/modules/collab/`:
  - Public: `GET /api/collabs`, `GET /api/collabs/:id` (kèm `moves`).
  - Admin (`@Roles('admin')`): `POST|PUT|DELETE /api/admin/collabs[/:id]` (multipart, field `image`), `PUT /api/admin/collabs/:id/moves/:moveId`.
  - Admin: `POST /api/admin/collabdata/import`, gồm chạy thử và ghi thật, cùng quy tắc với importer CLI, giống
    framedata import.
- Build lại `dist-server` và commit theo quy định.

### A4. Trích dữ liệu

- Extractor mới `database/tools/extract_game_collabdata.js` (hoặc thêm 1 bước vào extractor hiện tại):
  - Đọc `general.dat`.
  - Tách `Conditions_*` thành 3 phần: giá meter (`[2 STAR Meter]`, `[3 Superchat Meter]`), tag (Anti-Air,
    Multi-Hit…) và ghi chú (câu dài).
  - Ghi ra `database/data/game_collabdata.json`.
- Bản dịch: `database/data/collab_descriptions_vi.json` (khóa = câu tiếng Anh), giống `move_descriptions_vi.json`.
- Importer CLI `database/import_game_collabdata.js`, mặc định chạy thử, `--apply` để ghi. Giữ mô tả và ảnh admin tự sửa.

### A5. Các bước làm

| Bước | Nội dung | Kết quả |
|---|---|---|
| 1 | Extractor + JSON + bản dịch + ảnh collab | `game_collabdata.json`, `public/collabs/*.png` |
| 2 | Trang Collab ở frontend, dùng dữ liệu dự phòng | Xem được trang ngay, chưa cần DB |
| 3 | Migration + entity + module API + importer, nối frontend sang API | Dữ liệu từ DB, admin sửa được |
| 4 | Admin UI (sửa, upload ảnh, nút nhập JSON) | Giống luồng nhân vật |
| 5 | (Sau) Frame data + ảnh hitbox cho chiêu collab, đọc từ `CO_*` prefab | Cần tìm hiểu thêm: collab là nhân vật phụ có Animator riêng |

Kiểm tra: chạy `npm run build`, mở trang trong trình duyệt (desktop và mobile), nhập vào DB local (`idol-preview`).
Prod chỉ nhập khi được duyệt.

---

## Phần B — Thuật ngữ game dùng mà Glossary còn thiếu

So 108 thuật ngữ đang có trên prod với: (1) nhãn web đang hiển thị trong bảng frame data (`game_framedata.json`),
(2) tutorial và command list trong game (`general.dat`), (3) tag của chiêu Collab.

### B1. Web đang hiển thị nhưng Glossary chưa có (ưu tiên cao)

| Thuật ngữ | Đang dùng ở đâu | Số dòng | Gợi ý cha / cấp |
|---|---|---|---|
| Launch | Cột Khi trúng (`ADV_ON_HIT`) | 46 | Knockdown? hoặc riêng, Basic |
| Wallbounce | Khi trúng; tag Mio STAR Call-In | 6 | Basic |
| Groundbounce | Khi trúng; mô tả chiêu Ollie, Suisei | 7 | Basic |
| Self-Gatling | Cột Thuộc tính (`Self-Gatling: N`) | 27 | con của Gatling / Cancel, Basic |
| Head Invulnerability | Thuộc tính + Kháng đòn `Head` | 29 | con của Invincible |
| Grab Invulnerability | Thuộc tính + Kháng đòn `Grab` | 23 | con của Invincible |
| Guard Point (Counter) | Thuộc tính `Counter (Guard Point)` | 2 | Advanced |
| Projectile Armor | Thuộc tính `Armor chống Projectile` | 3 | con của Armor |

Lệch tên (Glossary có nhưng tên khác chữ web hiển thị):
- `Invulnerability` (42 dòng) ↔ Glossary `Invincible`.
- `Projectile Invulnerability` ↔ `Projectile Invincible`.
- `SKD` / `HKD` ↔ `Soft Knockdown` / `Hard Knockdown`.

→ Đổi tên thành `Invincible (Invulnerability)`, hoặc ghi chữ viết tắt trong tên (`Soft Knockdown (SKD)`) để người
đọc tra được.

### B2. Nhóm chiêu theo command list game (tên các mục trong bảng frame data)

| Thuật ngữ | Ghi chú |
|---|---|
| Command Normal | Mục "Command Normals" (24 chiêu), chưa có |
| Special Move | Mục "Special Attacks" (139 chiêu), chưa có |
| STAR Special | Game gọi là STAR Special; Glossary đang có `EX Move` → thêm tên game vào hoặc tạo con |
| Super STAR Attack | Game gọi vậy; Glossary có `Super` → thêm tên game |

### B3. Cơ chế game (tutorial / Collab) chưa có

| Thuật ngữ | Nguồn trong game | Gợi ý cha |
|---|---|---|
| STAR Call-In | Tutorial Collabs: gọi collab, tốn 2 vạch STAR | `Collab (Assist)` |
| Off-Collab | Tutorial Collabs: tốn Superchat, hiệu ứng riêng từng collab | `Collab (Assist)` |
| Idol Skill | Tutorial Superchats: chiêu riêng giúp nạp Superchat nhanh | `Superchat (Assist) Meter` |
| Launcher | Tutorial: 2H là launcher chung, nhảy theo để combo trên không | gộp với Launch |
| Sweep | Tutorial Knockdown: đòn quét thấp gây knockdown, phải đỡ ngồi | `Low` |
| Charge Input | Tutorial Charge Inputs: giữ hướng ≥1 giây rồi bấm (chiêu `[X]`) | `Motion Input` |
| Run | Tutorial: giữ tiến khi Dash để chạy | `Dash` |
| Gatling / Chain | Tutorial: nối đòn thường cùng nút / khác nút | `Cancel` |
| Juggle | Mô tả chiêu (Pekora j.2H) | `Combo` |
| Multi-Hit | Tag 21 chiêu collab | Basic |
| Status Effect | Collab Mio (độc, giảm công…), Ame (Time Slow), Kaela (buff) | Advanced |
| Guard Cancel | Tên gốc trong game của `Superchat Reversal` | thêm tên vào `Superchat Reversal` |

Tổng: 8 thuật ngữ ở B1, 4 ở B2, 12 ở B3 (trong đó 2 thuật ngữ chỉ cần ghép tên vào thuật ngữ sẵn có), cùng 3 chỗ lệch tên.

### B4. Cách thêm

- Admin thêm trực tiếp trên web (CRUD Glossary đã có, hỗ trợ `parent_id`), hoặc soạn file JSON để nhập 1 lần.
  Hiện chưa có importer cho Glossary; nếu cần thì làm thêm `POST /api/admin/glossaries/import`.
- Sau khi Glossary đủ, có thể thêm tooltip/link từ cột Thuộc tính, Khi trúng, Kháng đòn trong `CharacterDetailView`
  và từ tag của Collab sang Glossary. Hiện bảng frame data chưa link sang Glossary.
