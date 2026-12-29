# Idol Showdown Wiki — Tra cứu Frame Data & Glossary cho người mới

Web app wiki cho game đối kháng **Idol Showdown** (hololive fan game): xem danh sách nhân vật,
frame data từng đòn đánh, chỉ số cơ bản, thuật ngữ fighting game (Basic / Advanced) và tin
patch. Khách chỉ xem; **admin** đăng nhập để CRUD dữ liệu. Giao diện tiếng Việt.

## Tech stack

| Tầng | Công nghệ |
|---|---|
| Frontend | React 19 + Vite 8 (port 3000), CSS thuần (không dùng Tailwind), font Pixelify Sans |
| Backend | **NestJS 10** + TypeORM 0.3 + Passport JWT + Swagger, biên dịch TS → `dist-server/` (port 5000) |
| Database | MySQL 8.4 (Docker local) / Aiven Cloud MySQL (prod, SSL) |
| Deploy | Render (`*.onrender.com`), Node 20.x |
| Dev env | Dev Container (`.devcontainer/`) + `docker-compose.yml` |

## Luồng chạy runtime

```text
Browser ──> React (Vite :3000) ──proxy /api, /uploads──> NestJS (:5000) ──TypeORM──> MySQL
                                                          ├─ /uploads  -> thư mục uploads/ (ảnh upload)
                                                          ├─ /*        -> dist/ (frontend build, SPA)
                                                          └─ /api/docs -> Swagger UI
```

- `server.js` (entry `npm start`) chỉ nạp `.env` rồi `require('dist-server/main.js')`.
  Nếu chưa build NestJS → báo lỗi và thoát. **Phải `npm run build` (hoặc `build:nestjs`) trước.**
- `npm start` = `node database/migrate.js && node server.js` → migration tự chạy mỗi lần khởi động.
- Mọi request đi qua `SecurityMiddleware` (áp cho `*`).

## Cấu trúc thư mục

```text
.
├── server.js                  # Entry: load dist-server/main.js
├── server/
│   └── src/                   # ★ NestJS source (backend)
│       ├── main.ts            # bootstrap: CORS, ValidationPipe, Swagger, trust proxy, HOST/PORT
│       ├── app.module.ts      # TypeORM (MySQL), ServeStatic (uploads, dist), import modules
│       ├── app.controller.ts  # GET /api, GET /health/db
│       ├── entities/          # User, Character, CharacterMove, CharacterBaseStat, Glossary, NewsPatch, SecurityAuditLog
│       └── modules/
│           ├── auth/          # login/register, JwtStrategy, JwtAuthGuard + RolesGuard, @Roles()
│           ├── character/     # CRUD nhân vật, moves (kèm ảnh hitbox), base stats
│           ├── glossary/      # CRUD thuật ngữ (kèm ảnh)
│           ├── news/          # CRUD patch notes (JSON body) + nhập JSON (news-import.service)
│           └── security/      # IDS middleware, audit log, Discord webhook
├── dist-server/               # Output build NestJS (ĐƯỢC commit vào git — build lại sau mỗi lần sửa server/src)
├── src/                       # ★ React frontend
│   ├── main.tsx               # mount <App/>
│   ├── App.jsx                # State-based router (activePage), login modal, trang Home/Contacts/Glossary hub/Thêm nhân vật
│   ├── App.css, index.css     # Style chính (KHÔNG đổi giá trị kích thước/vị trí khi refactor)
│   ├── api/                   # client.js (apiRequest + Bearer token + object `api`), character.api.js
│   ├── components/
│   │   ├── character/         # CharacterSelectGrid, CharacterDetailView (frame data), FrameDataJsonImportModal
│   │   ├── glossary/          # GlossaryScreen (list + search + CRUD)
│   │   └── news/              # NewsScreen (patch notes + CRUD), NewsJsonImportModal
│   ├── data/                  # Dữ liệu hiện khi chờ/lỗi API: gameMoves + gameCharacterStats (trích từ game), glossaryData, newsData
│   ├── utils/                 # characterAssets (map tên → ảnh), characterButtons, decodeImage
│   └── assets/                # Ảnh branding, cards, buttons, decorative
├── asset/                     # Promo Art TP + Cutout (import từ src/utils/characterAssets.js) và logo nhân vật (chưa dùng)
├── public/cards/              # Ảnh card nhân vật dạng base64 (.txt) + manifest.json cho carousel trang chủ
├── database/
│   ├── schema/                # 001_initial_schema.sql (bảng chính + seed admin, dùng cho Docker initdb)
│   ├── migrations/            # db_migration_002..006_*.sql — chạy bởi migrate.js
│   ├── migrate.js             # Runner migration idempotent (bảng schema_migrations)
│   ├── setup.js               # Chạy 001_initial_schema.sql
│   ├── seed_characters.js     # Seed nhân vật + stats + moves
│   ├── import_game_framedata.js # Nhập data/game_framedata.json vào character_moves (mặc định chạy thử, --apply để ghi)
│   ├── data/game_framedata.json # Frame data 13 nhân vật trích từ file game (Idol Showdown 6.0.2)
│   ├── data/mizuumi_names.json # Quy tắc đặt tên (theo command list game) + gộp follow-up (extractor đọc file này)
│   ├── tools/extract_game_framedata.js # Sinh lại game_framedata.json từ bản export AssetRipper của game
│   └── update_admin_password.js
├── docs/                      # ARCHITECTURE.md, DATABASE.md, DEPLOY_AIVEN.md, tài liệu .docx
├── .devcontainer/             # Dev Container Node 20 + MySQL
├── .github/                   # dependabot + skills/archify (skill vendored bên thứ 3, không liên quan app)
├── docker-compose.yml         # MySQL 8.4, mount 001_initial_schema.sql vào initdb
├── vite.config.mjs            # proxy /api & /uploads → localhost:5000
├── tsconfig.json              # cho frontend (noEmit)
└── tsconfig.server.json       # build server/src → dist-server (commonjs, decorators)
```

## Scripts (`package.json`)

| Lệnh | Tác dụng |
|---|---|
| `npm run dev` | Chạy song song `dev:server` (build NestJS + nodemon server.js) và `dev:client` (Vite) |
| `npm run build` | `tsc -p tsconfig.server.json && vite build` → `dist-server/` + `dist/` |
| `npm start` / `start:server` | Migrate DB rồi chạy server |
| `npm run build:nestjs` / `start:nestjs` | Build / chạy riêng NestJS |
| `npm run db:up` / `db:down` / `db:logs` | Docker MySQL |
| `npm run db:migrate` / `db:setup` | Migration / khởi tạo schema |
| `npm run db:import-framedata [-- --apply] [-- --replace]` | Nhập frame data trích từ game (mặc định chỉ chạy thử, in kế hoạch) |
| `npm test` | Chưa có test |

URL: Frontend `http://localhost:3000`, API `http://localhost:5000`, Swagger `http://localhost:5000/api/docs`.

## API (NestJS)

Public:
- `GET /api` — trạng thái, `GET /health/db`
- `POST /api/auth/login`, `POST /api/auth/register`
- `GET /api/characters`, `GET /api/characters/:id` (kèm `moves`, `base_stats`), `GET /api/characters/:id/moves`, `GET /api/characters/:id/base-stats`
- `GET /api/glossaries`
- `GET /api/news`, `GET /api/news/:id`

Admin (JWT Bearer + `@Roles('admin')`):
- `POST|PUT|DELETE /api/admin/characters[/:id]` — multipart, field ảnh `image`
- `POST|PUT|DELETE /api/admin/characters/:id/moves[/:moveId]` — multipart/JSON, field ảnh `hitbox`
- `PUT /api/admin/characters/:id/base-stats`
- `POST /api/admin/framedata/import` — JSON `{ data: <game_framedata.json>, apply?, replace?, only? }`; `apply=false`
  chỉ chạy thử, trả kế hoạch theo từng nhân vật; ghi thật trong 1 transaction. Cùng quy tắc với
  `database/import_game_framedata.js` (logic ở `framedata-import.service.ts`, sửa thì sửa cả hai). Giao diện: nút
  "📦 Nhập JSON" (admin) ở màn chọn nhân vật → `FrameDataJsonImportModal`. Giới hạn body JSON nâng lên 5MB trong `main.ts`.
- `POST|PUT|DELETE /api/admin/glossaries[/:id]` — multipart, field `image`
- `POST|PUT|DELETE /api/admin/news[/:id]` — JSON `{ title, content, version?, release_date?, is_major? }`, trả `{ message, patch }`
- `POST /api/admin/news/import` — JSON `{ data: <game_news.json>, apply?, replace? }`; `apply=false` chỉ chạy thử. Bản đã có khớp theo
  link bài gốc Steam (chứa `source_id`) trong `content`, không thì theo tiêu đề + ngày; `replace` xóa bản không có trong file.
  Giao diện: nút "📦 Nhập JSON" (admin) ở trang News → `NewsJsonImportModal` (có nút dùng luôn dữ liệu đóng gói trong web). Backend chưa có route này (404) → modal tự lập kế hoạch trên trình duyệt
  (`src/components/news/newsImportPlan.js`, cùng quy tắc) và ghi từng bản qua `POST|PUT|DELETE /api/admin/news`.
- `GET /api/admin/security/logs?limit=`, `POST /api/admin/security/test-webhook`

Upload lưu ở `uploads/` với tên `<fieldname>-<timestamp>-<random><ext>`, DB lưu URL `/uploads/...`;
file cũ bị xóa khi thay ảnh hoặc xóa bản ghi.

## Database

Bảng: `users` (role `admin|guest`), `characters`, `character_moves` (FK cascade, cột frame data viết HOA:
`CHAR_NAME, CHAR_MOVE, DAMAGE, START_UP, ACTIVE, RECOVERY, ADV_ON_BLOCK, ADV_ON_HIT, INVULNERABILITY` +
`hitbox_url, hitbox_caption, move_type, guard, version, properties, description`), `character_base_stats`
(1-1, cột `HP, WALKSPEED, JUMP_START_UP, DASH_START_UP, BACKDASH, REVERSAL`), `glossaries` (`level basic|advanced`),
`news_patches` (migration 006), `security_audit_logs`, `schema_migrations`.

- `character_moves.DAMAGE` là VARCHAR(100) từ migration 010: ghi damage kiểu Mizuumi (`140(40, 100)`, `20x3`).
  `ADV_ON_HIT` là VARCHAR (migration 008) để chứa `SKD`, `HKD`, `Launch`, `OTG`...
  Đạn nhiều hit: số hit = min(`maxNumberOfHits`, `durability`) (BaseProjectile.cs trừ 1 durability mỗi lần trúng),
  damage từng hit theo list `damage`/`hitStunFrames` của đạn (UpdateProjectileHitboxProps); ngoại lệ ở `PROJ_HITS`.
  Hitbox đánh nhiều lần (Hitbox.cs): số hit = min(`maxNumberOfHits`, (end−start)/max(1, refresh − hitstop) + 1) —
  refresh (`framesUntilMultiHitRefreshes`) đo theo thời gian thực còn clip đứng yên trong hitstop. Hitstop =
  `hitStopFrames` nếu `autoCalculateHitstop: 0`, không thì đòn thường L 8 / M 12 / H 15, còn lại 12 (Korone 214L 10x6).
  `syncMaxHitsAcrossHitboxes`: `maxNumberOfHits` tính chung cả chiêu (Fubuki 5H 30, 55). Hitbox khác bật sau khi
  hitbox trước đang active (không sync) = hit riêng (Botan 236H 40x3); bật cùng frame = 1 hit; `ACTIVE` đếm frame hợp.
  Hitbox nhiều hit đổi `damage`/`maxNumberOfHits` giữa lúc active → tách đoạn. Có đòn vẫn không tính đúng số hit
  từ file → `DAMAGE_FIX` ghi theo Mizuumi (Botan 236S `255(1, 78, 5x16, 8x12)`).
  Đạn: tổng hit mọi cửa sổ hitbox ≤ durability (Ollie 236L 70). Vật nổ ra (`itemCreatedOnDestroy`) cộng thêm khi đạn
  gốc 0 damage, hoặc khi damage khác hitbox của đạn gốc (Pekora 22S `(20, 25)x4`; TNT 100 nổ 100 = 1 hit).
  Cộng damage state nối khi trúng (`transitionOnHitConfirmName`) rồi `transitionOnMoveCompletionName` / chạm đất
  (transition Animator `LandedAerialAction`), chỉ vào state cinematic: confirm/cutscene/`*_ult_N`/`*ultimate_follow*`
  (Koyori g.236M → `*_offense_confirm` 140); đòn vật 0 damage trên không đi cả state ném (Botan j.G → Air_Throw →
  AirGrab_Land 90). Kết quả khi trúng lấy theo hit cuối của đoạn nối. Koyori c.214H giữa màn 70(60, 10), Mizuumi 180
  là bản ở góc (`transitionOnCornerName`, không cộng). Đòn mà clip/prefab ghi rõ damage khác Mizuumi (bản patch mới:
  Ina [2]8H 26, Bijou 22L 80, Koyori j.L 40, Korone 236H list `damage` 46/60...) giữ theo game.
  Chiêu không đánh: `RECOVERY` = tổng frame clip (Coco j.S 37), trừ state nối tiếp sang state giữ nút (Coco 22S).
  Node `SpawnPoint` cũng tính là spawner; spawner trung gian (prefab sinh prefab, vd Suisei 22S) được lần theo.
- Chiêu giữ nút (đọc từ AnimatorController, không đoán):
  - `CHARGE_MOVES` (Suisei 214L/M → `214L (Lv2/Lv3)`; Bijou 214L/M/H, Ollie 214M → `214[L]`): các mức lấy từ transition
    điều kiện `Charge` (mode 3 `>` / 4 `<`) của state, giữ sớm nhất = max(`minimumCharge`, ngưỡng)+1 (ChargeableMove.cs);
    frame = state khởi đầu + đoạn giữ nút + state thả của mức đó. State đích không tách dòng riêng.
  - State có behaviour `holdRequired: 1` + `movesToCancel[].chargeRequirementFrames` → tự thêm dòng `[X]` (Coco 236[L],
    Ollie 22[L]/22[H]); `HOLD_SKIP` bỏ qua (Bijou 22S giữ = kéo dài thế phản đòn).
  - Chuyển state theo stack (`framesUntilStackApplied` × `targetStacksUntilTransition`, Suisei 22S → `22S (Comet)`),
    state không clip điều hướng theo power-up (lấy nhánh mặc định `powerUpToSearchFor: {fileID: 0}`).
  - State không hitbox vẫn giữ nếu là chiêu có trong Moveset (lướt/đổi stance/buff: Korone 22S, Aki 22S…);
    `KEEP_STATES` ép giữ, `STATE_LOC` lấy tên/mô tả riêng (Koyori 22S vào stance = `DD_SE` Gadget, rời = `DD_SC`).
- Tên chiêu: **chuẩn theo command list trong game** (general.dat key `<Nhân vật>_<animation>_Name`, ưu tiên hơn
  displayName của Moveset). Mizuumi chỉ dùng cho phần game không đặt tên (ký hiệu follow-up `236L~L`, stance Koyori
  `c.`/`g.`, nhãn SSR); Mizuumi hay gộp nhiều nút thành 1 tên → không theo Mizuumi ở đó. Bảng quy tắc:
  `database/data/mizuumi_names.json` (khóa = input của đòn trong game). Follow-up tự động khi trúng/cinematic được
  gộp vào chiêu gốc, không tách dòng riêng. Sửa file này rồi chạy lại extractor (cần bản export game).
- `move_type` quyết định mục hiển thị giống command list trong game (`src/utils/moveSections.js`):
  `normal` → Normals, `command_normal` → Command Normals, `special` → Special Attacks, `star_special` → STAR Specials
  (Moveset moveType 3), `super` → Super STAR Attacks, `throw`/`universal` → Universal. Thứ tự trong mục do frontend sắp.
- `properties` trích từ game chỉ ghi **thuật ngữ đã có trong Glossary** (Projectile, Armor, Unblockable, Air Unblockable,
  OTG, Command Grab), không ghi startup/damage/animation/follow-up/EX (đã có ở cột hoặc tiêu đề mục).
  Thêm `Invulnerability` / `Head|Grab|Projectile|Strike Invulnerability` / `Counter (Guard Point)` và `Self-Gatling: N`.
- `INVULNERABILITY` (cột Kháng đòn) ghi kiểu Mizuumi `1~5 Full, 1~19 Grab`, `5~14 Head`, `8~19 Counter`: đọc cờ
  `*Vulnerable`/`guardPoint` của Hurtbox (Hurtbox.cs) theo từng frame trong clip, trừ super freeze như startup.
  Self-Gatling = `selfCancelLimit` của InputMove (bộ chiêu chung SharedLargeMoveset* bị bộ riêng ghi đè theo
  animationName; Koyori g.2L dùng `overrideSelfCancelLimit` khi có SEKoyoriStance; đòn trên không không self-gatling).
- `description`: game chỉ có en/jp → bản dịch tiếng Việt ở `database/data/move_descriptions_vi.json` (khóa = câu tiếng
  Anh của key `<Nhân vật>_<animation>_Description` trong general.dat). Extractor báo câu nào chưa dịch
  (`DUMP_MISSING_VI=<file>` để xuất danh sách). Importer giữ mô tả tiếng Việt người viết, thay mô tả tiếng Anh cũ và
  bản dịch do script sinh (JSON mang `generated_descriptions` = mọi bản dịch trong file; dòng cũ khớp lại sang chiêu
  khác thì mô tả cũ được thay). Chiêu không đánh: trường frame data game để trống nằm trong `knownNull` (ghi null).
- **Ảnh hitbox** vẽ từ dữ liệu game bởi `database/tools/hitbox_render.js` (gọi từ extractor, cần `sharp`):
  `public/hitboxes/game/<nhân vật>/<input>[_n].png`, URL `/hitboxes/game/...` (ảnh tĩnh của frontend, không phải upload).
  Chọn frame như Mizuumi: frame active đầu + mỗi khi hitbox đổi hình (tối đa 4 ảnh); hurtbox xanh, hitbox đỏ.
  Ảnh đạn = nhân vật ở frame ném + đạn ở frame hitbox đầu của nó (đặt theo Spawner; `targetPointLocked` /
  `SpawnAboveProjectile` → đặt ở vị trí đối thủ giả định cách 2.2; LinearProjectile dời theo `speed`/60 mỗi frame;
  vật sinh khi nổ `itemCreatedOnDestroy` → đặt tại vật gốc; CustomArcProjectile đi theo spline `controlPoints`).
  Đạn bay tới 1 chỗ rồi đứng yên (`restFrame`, ≤ `REST_MAX` 150 frame): `Mine.cs` (speed × `deceleration` mỗi frame,
  tới khi < 0.002/frame hoặc hết giờ: mìn Sora 214L/M/H, Ollie 236M/H) và spline tới nút cuối trước khi hết giờ ≥10
  frame (mũi tên Pekora 22S) → vẽ đạn + vật nó sinh ở chỗ dừng, không dời sang phải, caption `(Projectile, vị trí dừng)`.
  Nhiều đạn đứng yên sinh ở các frame khác nhau → gộp 1 ảnh (Pekora 22S: 4 mũi tên, `Frame 15 + 30 + 46 + 60`).
  `SHOT_EXTRA` thêm ảnh trước ảnh vụ nổ: `flying: N` = mọi đạn đang bay N frame sau đạn cuối (Pekora 22H: bom xanh
  `HomingArc` vy −= `decreaseFactor` mỗi frame + bom đỏ, `17 + 19 (Projectile, đang bay)`); `placed: <clip>` = vật vừa
  đặt xuống với clip chờ nổ (Pekora 22L: `pekora_tnt_idle`, `(Projectile, đặt xuống)`); ảnh vụ nổ ghi `(Projectile, khi nổ)`.
  Đạn bay cao hơn đầu nhân vật → lùi tối đa 90 frame tới khi hạ xuống ngang người; đạn che >50% người → dời sang phải
  (trừ đòn thường: giữ tầm với). Đạn tự có hitbox rồi sinh vật khác khi trúng/hết giờ (lựu đạn Botan 236L/M, mìn Sora
  214H, Pekora 22H) → 2 ảnh: `(Projectile, đang bay)` (chỉ hitbox của đạn) + `(Projectile, khi nổ/trúng)`; renderer chạy
  thử (`dryRun`) và bỏ ảnh "đang bay" nếu đạn không có hitbox thật (vd triệu hồi của Aki). Clip của spawner có thể ghi
  đè `inheritTransformRotation` (Suisei 22S: SpawnPoint xoay 270° nhưng sao chổi không xoay). Chiêu không hitbox/đạn
  (lướt, nhảy, đổi stance, buff) có 1 ảnh tư thế (chỉ hurtbox) ở ~50% đoạn cuối, frame không có sprite thì thử frame khác. `LEAD_IN` (Bijou 236S) thêm tư thế chuẩn bị đặt bên trái ảnh, caption `Frame 1→14`. Texture có thể nằm ở bản export khác → renderer đọc
  Sprite/Texture2D của mọi bản export. Bỏ sprite editor (`*Drawer`, `*Preview*`) và `Shadow`.
  JSON có `hitbox_urls` + `hitbox_caption` (`Frame 9, 11 (Projectile)`); importer (CLI + web) ghi vào `hitbox_url(s)`,
  giữ ảnh/caption người dùng tự upload, thay ảnh `/hitboxes/` và ảnh Mizuumi cũ. `StorageService.deleteFile` không
  xóa URL tĩnh ngoài `/uploads/`. `NO_HITBOX_IMAGES=1` để chạy extractor không vẽ ảnh; `DEBUG_SHOT=<regex>` in đạn.
  Debug khác: `DEBUG_STATES=<regex nhân vật>` (state → clip → dòng), `DEBUG_MISSING=1` (state có hitbox mà không thành
  dòng), `DEBUG_MOVE=<regex nhân vật/state>`, `DEBUG_CHAIN=1` (hit đoạn cinematic), `DEBUG_LINKS=<regex nhân vật/state>`, `HB_LOG=1` (log renderer).

- TypeORM `synchronize: false` → schema do file SQL quản lý. Thêm cột = thêm file
  `database/migrations/db_migration_<số>_<tên>.sql` **và** cập nhật entity tương ứng.
- `migrate.js` tách statement bằng `;` → không viết `;` bên trong chuỗi/procedure.
- Seed admin mặc định trong `001_initial_schema.sql`: `admin` / `admin123` (prod đã đổi qua `update_admin_password.js`).

## Biến môi trường (`.env`, xem `.env.example`)

`DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME, DB_SSL, DB_CA_PATH`, `JWT_SECRET, JWT_EXPIRES_IN`,
`PORT, HOST, NODE_ENV, APP_URL`, `DISCORD_WEBHOOK_URL`. Render tự set `RENDER`/`RENDER_SERVICE_ID`.

## Frontend — cách tổ chức

- **Không dùng react-router** (dù có cài): điều hướng bằng state `activePage` trong `App.jsx`
  (`home`, `news`, `contacts`, `collab`, `glossary`, `glossary-basic`, `glossary-advanced`, `selection`, `selection-add`).
- Auth: token JWT lưu `localStorage['idol-showdown-token']`. `apiRequest` tự gắn `Authorization`;
  gặp 401/403 → xóa token và phát event `auth-expired` → App mở lại modal login.
- **Trang frame data trong lúc chờ database** (backend có thể mất cả phút để khởi động): hiện ngay số liệu thật trích từ game
  (`src/data/gameMoves.js` → module ảo `virtual:game-moves` do plugin trong `vite.config.mjs` cắt từ `game_framedata.json`
  lúc build: bỏ link ảnh, ~14KB gzip, tải khi mở trang), ô ảnh ghi "Đang tải ảnh…"; database trả lời thì thay toàn bộ.
  `dbStatus` loading/ready/error trong `CharacterDetailView`: thử lại 3 lần (0/3/8 giây), tối đa 90 giây rồi hiện nút
  "Thử lại"; nút sửa/xóa của admin chỉ hiện khi `ready`. Nhân vật game chưa có → "Đang tải…" / "–". **Không thêm số bịa làm dữ liệu tạm.**
- **Offline fallback**: Glossary/News dùng dữ liệu trong `src/data/` khi API lỗi hoặc rỗng;
  thao tác CRUD thất bại sẽ cập nhật state cục bộ.
- Ảnh nhân vật map theo tên qua `src/utils/characterAssets.js` (13 nhân vật: Aki, Ayame, Biboo, Botan, Coco,
  Fubuki, Ina, Korone, Koyori, Ollie, Pekora, Sora, Suisei).
- Màn chọn nhân vật xếp theo `CharacterSelect.unity` của game (`src/utils/characterButtons.js`: tọa độ game → %
  trong khung, ô Random `?` trên cùng); khung xem trước bên trái ẩn khi màn hình ≤1280px. Khung này dựng lại đúng
  bên P1 màn chọn của game: `database/tools/extract_css_preview.js <assets>` đọc CharacterSelect.unity
  (CSSPlayerData P1: PortraitP1 1374x1879 kéo giãn + lật Y 180°/ShouldFlip, `PortraitPosition` từng nhân vật;
  DummySprite SetNativeSize mỗi frame = ô sprite sheet ×5 (Coco 112x158, Botan 160x160) pivot (0.5, 0.05); Name 248x124 ×1.7) → ảnh vẽ sẵn đúng khung
  `public/select-preview/<key>/portrait.webp|idle.png|name.png` (FullPortrait, frame idle đầu, charHUDIcon; vẽ nguyên
  texture / nguyên ô sprite sheet vì `m_Rect` của AssetRipper là vùng đã bỏ viền → méo ảnh, sprite/logo to nhỏ lệch) +
  `src/data/characterSelectPreview.json` (vị trí theo canvas 1920x1080). Web: cột phủ từ mép trái màn hình tới tâm
  màn (= tâm lưới = tâm canvas game x 960), 1 px game = chiều cao màn/1080, art cắt ở mép phải khung P1 (`panelRight`). Lệch so với game cho logo không che nhân vật: biến `--idle-dx/--idle-scale/--logo-dx/--logo-dy` trong CharacterStyles.css.
  Danh sách dùng thứ tự game `CHARACTER_ROSTER_ORDER` (Sora → Bijou). Bảng thông tin nhân vật nằm bên phải màn chọn
  (đi theo nhân vật đang rê chuột, ≤1280px xuống dưới lưới); bấm ô vào thẳng frame data (màn cảm ứng: chạm lần đầu chỉ
  xem thông tin). Không còn màn showcase trung gian.
- **Collab** (`src/components/collab/CollabScreen.jsx`, giữa Character và Glossary ở trang chủ/menu/footer): lưới 16
  collab + 2 chiêu STAR Call-In / Off-Collab. Gọi `GET /api/collabs` (chưa có backend → dùng
  `src/data/collabFallbackData.js` = `database/data/game_collabdata.json`). Tag trùng tên Glossary thành link.
  Dữ liệu sinh bởi `database/tools/extract_game_collabdata.js` (general.dat `<Collab>_STAR Call-In_*` /
  `_Off Collab_*`; "Ouro Kronii_*" là bản cũ bị tráo → dùng "Kronii_*"), icon pixel 32×32 của game →
  `public/collabs/<slug>.png` (hiển thị `image-rendering: pixelated`), bản dịch `database/data/collab_descriptions_vi.json`.
  Ảnh hitbox collab: extractor collab gọi `extract_game_framedata.js` với `COLLAB_HITBOX_OUT=<json>` (dùng chung
  analyse/projectileShot/renderer) → `public/hitboxes/collab/<slug>/call-in|off-collab[_n].png`: mỗi state (bỏ `*_loopable`)
  lấy frame hitbox `Hitbox*` (bỏ `HitboxEmpty`) + mỗi loại đạn gây damage 1 ảnh; ảnh gần giống nhau bị bỏ; không có
  hitbox → 1 ảnh tư thế vẽ mọi sprite (`hitbox_pose: true`). Renderer collab bật `respectAlpha` (sprite `m_Color.a` = 0
  không vẽ, vd MikoEffect sót trong prefab Marine) và bỏ sprite `*_white.png` (chớp trắng). Ảnh bấm để phóng to trên trang.
  Chiêu tự động vẽ sai → `COLLAB_FIX` trong extractor (`allLayers` cho R-TRUS ghép nhiều sprite; `replace`/`before`/`after`
  ảnh ghép từ nhiều prefab: `pieces` + `spawnAt` [frame, Spawner] + `crop` vùng world + `partner` = PreviewCharacter
  (Fubuki đứng yên, đồng đội giả của dev)). Vd đạn do script sinh: ninja Iroha (`IrohaOffCollabProjectile` →
  CO_Iroha_Ninja_slash), hạt dẻ Risu (CO_Risu_nutfollow); sóng Kanata / lực hút Moona phủ cả sân → cắt gần collab.
  `COLLAB_ONLY=<regex prefab>` vẽ lại vài chiêu khi thử (chạy thẳng extract_game_framedata.js với `COLLAB_HITBOX_OUT`).
  Renderer collab bỏ cả `SquareWhite` (Square ×30 chớp màn hình ở Moona call-in làm ảnh vượt 4000px); hitbox phủ cả
  màn (Kronii dừng thời gian 50×50) → `crop`.
- Renderer: sprite tên `empty` (ô trong suốt, frame 0 của Oruyanke/bắp ngô Fubuki 236X) không tính là có sprite →
  ảnh đạn lùi tới frame có hình. Chạy lại extractor nhân vật làm mọi PNG đổi vài pixel do nén palette → chỉ commit
  ảnh thật sự khác (so pixel với bản cũ).
  Kế hoạch các bước tiếp (DB, API, admin): `docs/PLAN_COLLAB_VA_GLOSSARY.md`.
- **News** (patch notes): dữ liệu chuẩn ở `database/data/game_news.json` (185 bản, v1.0.3 → 6.0.3), sinh bởi
  `database/tools/extract_steam_news.js` từ Steam Web API `ISteamNews/GetNewsForApp` (appid 1742020, chỉ bài
  Community Announcements). Không chép nguyên văn patch notes: nội dung = tóm tắt tiếng Việt trong
  `database/data/news_summaries_vi.json` (khóa = gid bài Steam; `major`, `version`, `title` để ghi đè) + dòng
  `Bài gốc (tiếng Anh): <link>`. Bài mới trên Steam → chạy lại script, nó báo bài chưa có tóm tắt
  (`DUMP_MISSING=<file>` xuất nội dung gốc để viết), rồi admin nhập lại. `src/data/newsData.js` dùng file này làm
  dữ liệu dự phòng. Trang News có lọc "Chỉ bản cập nhật lớn", link trong nội dung tự thành thẻ <a>.
- **Link sang Glossary** (`src/utils/glossaryLinks.js` + `src/components/glossary/GlossaryTermLink.jsx`, chữ gạch
  chân bấm được): frame data (thuộc tính, cột Kháng đòn, mô tả, kiểu đỡ, On Hit dạng chữ, tiêu đề cột, nhãn mục đòn),
  Collab (mô tả, ghi chú, tag, loại chiêu, thanh năng lượng, câu giới thiệu) và nội dung News. App truyền
  `searchGlossaries` + `openGlossaryTerm` xuống (Back của Glossary quay lại đúng trang/bài/vị trí); rời Glossary thì
  tải lại danh sách để thuật ngữ admin vừa thêm được link ngay. Khớp theo tên + tên trong ngoặc (`A (B/C)` → a, b, c),
  `TEXT_ALIASES` (call-in, startup, recovery, tech ném...), số nhiều; trong câu mỗi thuật ngữ chỉ link lần đầu;
  `TEXT_SKIP` bỏ tên quá chung (off, counter, reset). Thuật ngữ thiếu: `database/data/glossary_additions.json`
  (`{ terms: [{ term, level, parent_term, definition }] }`) — được gộp vào Glossary dự phòng (`glossaryData.js`) và
  nhập vào DB bằng nút "📦 Nhập JSON" (admin) ở trang Glossary → `GlossaryJsonImportModal` (chạy trên trình duyệt qua
  API thêm thuật ngữ sẵn có, chỉ thêm tên chưa có, nhóm cha tìm theo tên).
- Thông tin nhân vật (loại, độ khó thang 1-6, ngày debut, mô tả) nằm trong DB; bản chuẩn + dữ liệu dự phòng của màn chọn ở
  `database/data/character_profiles_vi.json` (sửa ở đây rồi admin bấm "Nhập thông tin" ở màn chọn nhân vật → `CharacterProfileImportModal`:
  chạy thử so với DB, ghi trường đổi qua `PUT /api/admin/characters/:id`).
- Trang chủ = `src/components/home/HomeScreen.jsx` (+ CSS riêng): banner luân phiên 6 ảnh, thẻ patch mới nhất, 4 ô vào wiki,
  dải chân dung 13 nhân vật tự mở trái → phải và khung poster (Promo Art Big) của nhân vật đang mở, nút mở thẳng frame data.
  Ảnh lấy từ Idol Showdown Media Kit, đã chuyển WebP ở `public/home/` (`hero*`, `por_*` cắt giữa mặt, `logo_*`, `big_*`).
  Kiểu chơi / độ khó / mô tả đọc từ `database/data/character_profiles_vi.json`. Khung poster có ngũ giác chỉ số vẽ như
  game (StatsRadarChart.cs: 5 trục Speed→Damage→Defense→Range→Offense theo chiều kim đồng hồ, bán kính 50·v/6 trên ảnh lưới
  `public/home/radar-chart.png` 138×138, tâm (71.9, 73.65)), số liệu từ `database/data/game_character_stats.json`.
- **Chỉ số cơ bản** (`database/data/game_character_stats.json`, sinh bằng `STATS_OUT=<file> NO_HITBOX_IMAGES=1 node
  database/tools/extract_game_framedata.js <assets>`): HP = `Health.maxHealth` của `CH_<Tên>.prefab`, tốc độ đi/chạy
  = `<Tên>Data.asset`, nhảy = frame clip JumpSquat / speed state, dash = tổng frame (thả nút tiến thì dừng sớm nhất ở
  `breakAnimationFrame` + DashBreak; Ina là bước lướt), backdash = tổng frame + invuln Hurtbox, reversal = chiêu có
  `1~N Full/Strike` trong game_framedata.json (bỏ đòn chung 6M+H, Burst; không có thì để trống → "Không có"), độ khó + ngũ giác = CSSButtonData trong `CharacterSelect.unity`.
  Web đọc qua `src/data/gameCharacterStats.js`: số hiện trong lúc chờ API và ghi chú dash/backdash
  ở trang frame data (DB không lưu ghi chú; chỉ hiện khi số frame trong DB khớp game, admin tự gõ ghi chú thì giữ).
  **Số trong DB được ưu tiên** khi hiển thị (admin sửa được). Cập nhật nhanh: modal "Nhập thông tin" ở màn chọn nhân vật
  (`CharacterProfileImportModal`) tự nhận file thông tin (`character_profiles_vi.json`) hay file chỉ số (có trường
  `hp/walk_speed/jump_startup/dash/backdash/reversal` hoặc tên cột DB `HP/WALKSPEED/...`); có nút dùng thẳng
  `game_character_stats.json` đóng gói trong web. File sửa tay chỉ cần ghi trường muốn đổi, khớp nhân vật theo tên
  ("Coco" ↔ "Kiryu Coco"), cột không ghi giữ số DB; số phải nguyên (DTO `IsInt`); ghi qua
  `PUT /api/admin/characters/:id/base-stats`.
- Mỗi màn hình có file CSS riêng cạnh component.

## Điểm nổi bật

- **Hệ thống phát hiện xâm nhập (IDS)** tự viết (`security.middleware.ts`): chặn dò file nhạy cảm
  (`/.env`, `/.git`, `/wp-admin`…), bot scanner theo User-Agent (sqlmap, nikto…), path traversal,
  mẫu SQLi/XSS trong query → ghi `security_audit_logs` (kèm geo-IP qua ip-api.com) và gửi
  **Discord webhook** (cooldown 5 phút / IP + lý do), chạy nền bằng `setImmediate`.
- Bảo mật: đăng ký luôn tạo role `guest` (chống leo quyền), chỉ admin login được, CORS whitelist
  (localhost, `APP_URL`, `*.onrender.com`; nới lỏng khi dev), `trust proxy` cho Render, local có thể khóa `HOST=127.0.0.1`.
- Swagger tự sinh tại `/api/docs`; DTO dùng `class-validator` + `ValidationPipe({ whitelist, transform })`.
- Frame data theo chuẩn Mizuumi Wiki; script đồng bộ fallback data ↔ DB.
- Migration runner nhẹ, idempotent, tự chạy khi start.

## Lưu ý / điểm cần biết khi sửa code

- Backend Express cũ đã bị xóa (10/2026); News đã được port sang `server/src/modules/news`.
- `GET /health/db` của NestJS trả `ok` cố định, không thực sự query DB.
- `dist-server/` và một phần `node_modules/` được giữ trong git theo chủ ý.
  Sau khi sửa `server/src` phải chạy `npm run build:nestjs` và commit `dist-server` để khớp.
- JWT secret có giá trị mặc định hardcode nếu thiếu `JWT_SECRET` — luôn set ở prod.
- `index.html` trỏ tới `/favicon.svg` nhưng file này không tồn tại trong `public/`.
- Quy tắc từ README: giữ nguyên API contract khi tái cấu trúc; **không đổi giá trị kích thước/vị trí
  trong `src/App.css` và `src/index.css`** khi refactor cấu trúc.
- Code style: frontend JSX không dấu chấm phẩy ở `App.jsx`, có dấu chấm phẩy ở các component mới;
  comment và message cho người dùng bằng tiếng Việt; backend NestJS dùng 2 spaces + single quote.
- Commit message theo Conventional Commits (`feat(scope): ...`, `fix(server): ...`, `chore: ...`).
