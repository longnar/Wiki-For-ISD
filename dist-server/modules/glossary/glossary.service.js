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
exports.GlossaryService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const glossary_entity_1 = require("../../entities/glossary.entity");
const storage_service_1 = require("../storage/storage.service");
let GlossaryService = class GlossaryService {
    constructor(glossaryRepo, storageService) {
        this.glossaryRepo = glossaryRepo;
        this.storageService = storageService;
    }
    async deleteUploadedFile(relativeUrl) {
        if (!relativeUrl)
            return;
        await this.storageService.deleteFile(relativeUrl);
    }
    parseImageUrls(raw) {
        if (!raw || typeof raw !== 'string')
            return [];
        const trimmed = raw.trim();
        if (!trimmed || trimmed === '[]')
            return [];
        if (trimmed.startsWith('[')) {
            try {
                const parsed = JSON.parse(trimmed);
                if (Array.isArray(parsed)) {
                    return parsed.map((u) => String(u).trim()).filter(Boolean);
                }
            }
            catch {
            }
        }
        return trimmed
            .split(/[\n,]/)
            .map((u) => u.trim())
            .filter(Boolean);
    }
    parseRelatedTerms(raw) {
        if (raw === undefined || raw === null)
            return null;
        const trimmed = String(raw).trim();
        if (!trimmed || trimmed === 'null' || trimmed === 'auto')
            return null;
        let list;
        try {
            list = JSON.parse(trimmed);
        }
        catch {
            throw new common_1.BadRequestException('related_terms phải là JSON mảng tên thuật ngữ.');
        }
        if (!Array.isArray(list)) {
            throw new common_1.BadRequestException('related_terms phải là JSON mảng tên thuật ngữ.');
        }
        const seen = new Set();
        const names = [];
        for (const item of list) {
            const name = String(item ?? '').trim();
            if (!name || seen.has(name.toLowerCase()))
                continue;
            seen.add(name.toLowerCase());
            names.push(name);
        }
        return JSON.stringify(names);
    }
    async renameInRelatedLists(oldName, newName) {
        const oldKey = oldName.trim().toLowerCase();
        const rows = await this.glossaryRepo.find({ where: { related_terms: (0, typeorm_2.Not)((0, typeorm_2.IsNull)()) }, select: ['id', 'related_terms'] });
        for (const row of rows) {
            let list;
            try {
                list = JSON.parse(row.related_terms || '[]');
            }
            catch {
                continue;
            }
            if (!Array.isArray(list))
                continue;
            let changed = false;
            const next = list.map((n) => {
                if (String(n).trim().toLowerCase() !== oldKey)
                    return n;
                changed = true;
                return newName;
            });
            if (changed)
                await this.glossaryRepo.update(row.id, { related_terms: JSON.stringify(next) });
        }
    }
    normalizeFiles(filesInput) {
        if (!filesInput)
            return [];
        return Array.isArray(filesInput) ? filesInput.filter(Boolean) : [filesInput];
    }
    async validateNoCycle(termId, proposedParentId) {
        if (proposedParentId === termId) {
            throw new common_1.BadRequestException('Một thuật ngữ không thể làm cha của chính nó.');
        }
        const visited = new Set([termId]);
        let currentParentId = proposedParentId;
        let steps = 0;
        const MAX_DEPTH = 100;
        while (currentParentId && steps < MAX_DEPTH) {
            if (visited.has(currentParentId)) {
                throw new common_1.BadRequestException('Không thể chọn thuật ngữ con/cháu làm cha vì sẽ tạo ra vòng lặp phân cấp.');
            }
            visited.add(currentParentId);
            const ancestor = await this.glossaryRepo.findOne({
                where: { id: currentParentId },
                select: ['id', 'parent_id'],
            });
            if (!ancestor) {
                if (steps === 0) {
                    throw new common_1.BadRequestException('Thuật ngữ cha được chọn không tồn tại.');
                }
                break;
            }
            currentParentId = ancestor.parent_id;
            steps++;
        }
    }
    async getAllGlossaries() {
        return this.glossaryRepo.find({
            relations: ['parent', 'children'],
            order: { term: 'ASC' },
        });
    }
    async createGlossary(dto, filesInput) {
        const { term, definition, level, video_url, parent_id } = dto;
        const glossaryLevel = level === 'advanced' ? 'advanced' : 'basic';
        const files = this.normalizeFiles(filesInput);
        const uploadedUrls = [];
        for (const file of files) {
            const url = await this.storageService.uploadFile(file, 'glossary');
            if (url)
                uploadedUrls.push(url);
        }
        const dtoUrls = this.parseImageUrls(dto.image_urls);
        const mergedUrls = Array.from(new Set([...dtoUrls, ...uploadedUrls]));
        const primaryImageUrl = mergedUrls[0] || null;
        const finalImageUrls = mergedUrls.length > 0 ? JSON.stringify(mergedUrls) : null;
        const cleanupUploaded = async () => {
            for (const u of uploadedUrls) {
                await this.deleteUploadedFile(u);
            }
        };
        let parentIdNum = null;
        if (parent_id !== undefined && parent_id !== null && `${parent_id}`.trim() !== '') {
            parentIdNum = Number(parent_id);
            if (!isNaN(parentIdNum) && parentIdNum > 0) {
                const parentTerm = await this.glossaryRepo.findOne({ where: { id: parentIdNum } });
                if (!parentTerm) {
                    await cleanupUploaded();
                    throw new common_1.BadRequestException('Thuật ngữ cha được chọn không tồn tại.');
                }
            }
            else {
                parentIdNum = null;
            }
        }
        try {
            const existing = await this.glossaryRepo.findOne({ where: { term } });
            if (existing) {
                await cleanupUploaded();
                throw new common_1.BadRequestException(`The glossary term '${term}' already exists.`);
            }
            const newGlossary = this.glossaryRepo.create({
                term,
                definition,
                level: glossaryLevel,
                parent_id: parentIdNum,
                image_url: primaryImageUrl,
                image_urls: finalImageUrls,
                video_url: video_url && video_url.trim() !== '' ? video_url.trim() : null,
                related_terms: this.parseRelatedTerms(dto.related_terms),
            });
            const saved = await this.glossaryRepo.save(newGlossary);
            return { message: 'Glossary term created successfully.', glossary: saved };
        }
        catch (error) {
            await cleanupUploaded();
            throw error;
        }
    }
    async updateGlossary(id, dto, filesInput) {
        const glossary = await this.glossaryRepo.findOne({ where: { id } });
        if (!glossary) {
            throw new common_1.NotFoundException('Glossary term not found.');
        }
        if (dto.term && dto.term !== glossary.term) {
            const existing = await this.glossaryRepo.findOne({ where: { term: dto.term, id: (0, typeorm_2.Not)(id) } });
            if (existing) {
                throw new common_1.BadRequestException(`The term '${dto.term}' is already in use.`);
            }
        }
        let nextParentId = glossary.parent_id;
        if (dto.parent_id !== undefined) {
            if (dto.parent_id === null || `${dto.parent_id}`.trim() === '' || Number(dto.parent_id) === 0) {
                nextParentId = null;
            }
            else {
                const pId = Number(dto.parent_id);
                await this.validateNoCycle(id, pId);
                nextParentId = pId;
            }
        }
        const files = this.normalizeFiles(filesInput);
        const uploadedUrls = [];
        for (const file of files) {
            const url = await this.storageService.uploadFile(file, 'glossary');
            if (url)
                uploadedUrls.push(url);
        }
        const oldUrls = Array.from(new Set([
            ...(glossary.image_url ? [glossary.image_url] : []),
            ...this.parseImageUrls(glossary.image_urls),
        ]));
        let baseUrls;
        if (dto.image_urls !== undefined) {
            baseUrls = this.parseImageUrls(dto.image_urls);
        }
        else if (dto.remove_image === 'true' || dto.remove_image === '1') {
            baseUrls = [];
        }
        else {
            baseUrls = [...oldUrls];
        }
        const finalUrls = Array.from(new Set([...baseUrls, ...uploadedUrls]));
        const imageUrl = finalUrls[0] || null;
        const nextImageUrls = finalUrls.length > 0 ? JSON.stringify(finalUrls) : null;
        const finalSet = new Set(finalUrls);
        for (const oldUrl of oldUrls) {
            if (!finalSet.has(oldUrl)) {
                await this.deleteUploadedFile(oldUrl);
            }
        }
        const oldTerm = glossary.term;
        glossary.parent_id = nextParentId;
        glossary.term = dto.term !== undefined ? dto.term : glossary.term;
        glossary.definition = dto.definition !== undefined ? dto.definition : glossary.definition;
        glossary.level = dto.level !== undefined ? (dto.level === 'advanced' ? 'advanced' : 'basic') : glossary.level;
        glossary.image_url = imageUrl;
        glossary.image_urls = nextImageUrls;
        if (dto.video_url !== undefined) {
            glossary.video_url = dto.video_url && dto.video_url.trim() !== '' ? dto.video_url.trim() : null;
        }
        if (dto.related_terms !== undefined) {
            glossary.related_terms = this.parseRelatedTerms(dto.related_terms);
        }
        const saved = await this.glossaryRepo.save(glossary);
        if (oldTerm !== saved.term) {
            await this.renameInRelatedLists(oldTerm, saved.term);
        }
        return { message: 'Glossary term updated successfully.', glossary: saved };
    }
    async deleteGlossary(id) {
        const glossary = await this.glossaryRepo.findOne({ where: { id } });
        if (!glossary)
            throw new common_1.NotFoundException('Glossary term not found.');
        const urlsToDelete = Array.from(new Set([
            ...(glossary.image_url ? [glossary.image_url] : []),
            ...this.parseImageUrls(glossary.image_urls),
        ]));
        await this.glossaryRepo.remove(glossary);
        for (const url of urlsToDelete) {
            await this.deleteUploadedFile(url);
        }
        return { message: 'Glossary term deleted successfully.' };
    }
};
exports.GlossaryService = GlossaryService;
exports.GlossaryService = GlossaryService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(glossary_entity_1.Glossary)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        storage_service_1.StorageService])
], GlossaryService);
//# sourceMappingURL=glossary.service.js.map