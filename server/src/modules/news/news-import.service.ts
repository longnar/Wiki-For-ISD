import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { News } from '../../entities/news.entity';

/**
 * Nhập danh sách patch notes dạng JSON (database/data/game_news.json do
 * database/tools/extract_steam_news.js sinh ra) vào bảng news.
 * - Mỗi bản có source_id = gid bài trên Steam; nội dung kết thúc bằng link bài gốc chứa gid đó
 *   → bản trong DB khớp theo link (không cần thêm cột), không có link thì khớp theo tiêu đề + ngày.
 * - Bản đã có: cập nhật nếu khác; bản mới: thêm.
 * - Bản trong DB không có trong JSON (vd tin tự nhập tay) chỉ liệt kê, replace=true mới xóa.
 */

interface NewsImportOptions {
  apply?: boolean;
  replace?: boolean;
}

interface NewsRow {
  source_id: string;
  title: string;
  version: string;
  release_date: string | null;
  is_major: number;
  content: string;
}

const MAX_PATCHES = 2000;
const dateStr = (v: unknown) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : null);
const clip = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

function parseRows(data: any): NewsRow[] {
  const list = Array.isArray(data) ? data : data?.patches;
  if (!Array.isArray(list) || list.length === 0) {
    throw new BadRequestException('File JSON không có danh sách "patches".');
  }
  if (list.length > MAX_PATCHES) {
    throw new BadRequestException(`Quá nhiều bản cập nhật (tối đa ${MAX_PATCHES}).`);
  }
  return list.map((p: any, i: number) => {
    const title = clip(p?.title, 255);
    const content = String(p?.content ?? '').trim();
    if (!title || !content) {
      throw new BadRequestException(`Bản thứ ${i + 1} thiếu tiêu đề hoặc nội dung.`);
    }
    const date = dateStr(p?.release_date);
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new BadRequestException(`Bản "${title}" có ngày không hợp lệ: ${p.release_date}`);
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

@Injectable()
export class NewsImportService {
  constructor(
    @InjectRepository(News)
    private readonly newsRepo: Repository<News>,
  ) {}

  async importNews(data: any, options: NewsImportOptions = {}) {
    const { apply = false, replace = false } = options;
    const rows = parseRows(data);

    const run = async (manager: EntityManager) => {
      const repo = manager.getRepository(News);
      const existing = await repo.find();
      const used = new Set<number>();
      const findMatch = (r: NewsRow) =>
        existing.find((e) => !used.has(e.id) && r.source_id && String(e.content).includes(`/${r.source_id}`))
        ?? existing.find((e) => !used.has(e.id) && e.title === r.title && dateStr(e.release_date) === r.release_date);

      const created: string[] = [];
      const updated: string[] = [];
      let unchanged = 0;
      for (const r of rows) {
        const { source_id: _sourceId, ...values } = r;
        const old = findMatch(r);
        if (!old) {
          created.push(`${r.version} — ${r.title}`);
          if (apply) await repo.insert(values);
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
        if (apply) await repo.update({ id: old.id }, values);
      }

      const stale = existing.filter((e) => !used.has(e.id));
      if (apply && replace && stale.length) await repo.delete(stale.map((e) => e.id));
      return { created, updated, unchanged, stale };
    };

    // Ghi thật: gói trong 1 transaction, lỗi giữa chừng thì không ghi gì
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
}
