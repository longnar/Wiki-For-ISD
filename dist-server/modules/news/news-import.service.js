"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NewsImportService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const news_entity_1 = require("../../entities/news.entity");
const MAX_PATCHES = 2000;
const dateStr = (v) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : null);
const clip = (v, max) => String(v ?? '').trim().slice(0, max);
function parseRows(data) {
    const list = Array.isArray(data) ? data : data?.patches;
    if (!Array.isArray(list) || list.length === 0) {
        throw new common_1.BadRequestException('File JSON không có danh sách "patches".');
    }
    if (list.length > MAX_PATCHES) {
        throw new common_1.BadRequestException(`Quá nhiều bản cập nhật (tối đa ${MAX_PATCHES}).`);
    }
    return list.map((p, i) => {
        const title = clip(p?.title, 255);
        const content = String(p?.content ?? '').trim();
        if (!title || !content) {
            throw new common_1.BadRequestException(`Bản thứ ${i + 1} thiếu tiêu đề hoặc nội dung.`);
        }
        const date = dateStr(p?.release_date);
        if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            throw new common_1.BadRequestException(`Bản "${title}" có ngày không hợp lệ: ${p.release_date}`);
        }
        return {
            source_id: clip(p?.source_id, 40),
            title,
            version: clip(p?.version, 50) || '-',
            release_date: date,
            is_major: Number(p?.is_major) ? 1 : 0,
            content,
        };
    });
}
let NewsImportService = class NewsImportService {
    constructor(newsRepo) {
        this.newsRepo = newsRepo;
    }
    async importNews(data, options = {}) {
        const { apply = false, replace = false } = options;
        const rows = parseRows(data);
        const run = async (manager) => {
            const repo = manager.getRepository(news_entity_1.News);
            const existing = await repo.find();
            const used = new Set();
            const findMatch = (r) => existing.find((e) => !used.has(e.id) && r.source_id && String(e.content).includes(`/${r.source_id}`))
                ?? existing.find((e) => !used.has(e.id) && e.title === r.title && dateStr(e.release_date) === r.release_date);
            const created = [];
            const updated = [];
            let unchanged = 0;
            for (const r of rows) {
                const { source_id: _sourceId, ...values } = r;
                const old = findMatch(r);
                if (!old) {
                    created.push(`${r.version} — ${r.title}`);
                    if (apply)
                        await repo.insert(values);
                    continue;
                }
                used.add(old.id);
                const same = old.title === values.title && old.version === values.version
                    && dateStr(old.release_date) === values.release_date && Number(old.is_major) === values.is_major
                    && old.content === values.content;
                if (same) {
                    unchanged += 1;
                    continue;
                }
                updated.push(`${r.version} — ${r.title}`);
                if (apply)
                    await repo.update({ id: old.id }, values);
            }
            const stale = existing.filter((e) => !used.has(e.id));
            if (apply && replace && stale.length)
                await repo.delete(stale.map((e) => e.id));
            return { created, updated, unchanged, stale };
        };
        const result = apply
            ? await this.newsRepo.manager.transaction((manager) => run(manager))
            : await run(this.newsRepo.manager);
        const staleList = result.stale.map((e) => ({ id: e.id, version: e.version, title: e.title }));
        return {
            applied: apply,
            replace,
            totals: {
                inJson: rows.length,
                created: result.created.length,
                updated: result.updated.length,
                unchanged: result.unchanged,
                stale: staleList.length,
                deleted: apply && replace ? staleList.length : 0,
            },
            created: result.created,
            updated: result.updated,
            stale: staleList,
            message: apply
                ? `Đã nhập: ${result.created.length} bản mới, ${result.updated.length} cập nhật${replace ? `, ${staleList.length} xóa` : ''}.`
                : 'Chạy thử: chưa ghi gì vào cơ sở dữ liệu.',
        };
    }
};
exports.NewsImportService = NewsImportService;
exports.NewsImportService = NewsImportService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(news_entity_1.News)),
    __metadata("design:paramtypes", [typeorm_2.Repository])
], NewsImportService);
//# sourceMappingURL=news-import.service.js.map