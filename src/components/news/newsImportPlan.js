// Lập kế hoạch nhập patch notes ngay trên trình duyệt — dùng khi backend chưa có POST /api/admin/news/import
// (bản backend cũ). Cùng quy tắc với server/src/modules/news/news-import.service.ts, sửa thì sửa cả hai:
// - khớp bản đã có theo link bài gốc Steam (chứa source_id) trong content, không thì theo tiêu đề + ngày;
// - bản đã có mà khác thì cập nhật, chưa có thì thêm; bản trong DB không có trong file chỉ xóa khi replace.

const dateStr = (v) => (v ? String(v).slice(0, 10) : null);
const clip = (v, max) => String(v ?? '').trim().slice(0, max);

export function normalizeNewsRows(data) {
  const list = Array.isArray(data) ? data : data?.patches;
  if (!Array.isArray(list) || list.length === 0) throw new Error('File JSON không có danh sách "patches".');
  return list.map((p, i) => {
    const title = clip(p?.title, 255);
    const content = String(p?.content ?? '').trim();
    if (!title || !content) throw new Error(`Bản thứ ${i + 1} thiếu tiêu đề hoặc nội dung.`);
    return {
      source_id: clip(p?.source_id, 40),
      values: {
        title,
        version: clip(p?.version, 50) || '-',
        release_date: dateStr(p?.release_date),
        is_major: Number(p?.is_major) ? 1 : 0,
        content,
      },
    };
  });
}

export function buildNewsPlan(data, existing, replace) {
  const rows = normalizeNewsRows(data);
  const used = new Set();
  const findMatch = (r) =>
    existing.find((e) => !used.has(e.id) && r.source_id && String(e.content || '').includes(`/${r.source_id}`))
    ?? existing.find((e) => !used.has(e.id) && e.title === r.values.title && dateStr(e.release_date) === r.values.release_date);

  const toCreate = [];
  const toUpdate = [];
  let unchanged = 0;
  for (const r of rows) {
    const v = r.values;
    const old = findMatch(r);
    if (!old) {
      toCreate.push(v);
      continue;
    }
    used.add(old.id);
    const same = old.title === v.title && old.version === v.version && dateStr(old.release_date) === v.release_date
      && Number(old.is_major) === v.is_major && old.content === v.content;
    if (same) unchanged += 1;
    else toUpdate.push({ id: old.id, values: v });
  }
  const stale = existing.filter((e) => !used.has(e.id));

  return {
    clientSide: true,
    applied: false,
    replace,
    totals: {
      inJson: rows.length,
      created: toCreate.length,
      updated: toUpdate.length,
      unchanged,
      stale: stale.length,
      deleted: 0,
    },
    created: toCreate.map((v) => `${v.version} — ${v.title}`),
    updated: toUpdate.map((u) => `${u.values.version} — ${u.values.title}`),
    stale: stale.map((e) => ({ id: e.id, version: e.version, title: e.title })),
    // việc cần làm khi ghi thật (theo thứ tự)
    ops: [
      ...toCreate.map((values) => ({ type: 'create', values })),
      ...toUpdate.map((u) => ({ type: 'update', id: u.id, values: u.values })),
      ...(replace ? stale.map((e) => ({ type: 'delete', id: e.id })) : []),
    ],
  };
}

// Ghi từng bản qua các API có sẵn (POST/PUT/DELETE /api/admin/news), chạy song song vài request một lúc.
// Không có transaction: lỗi giữa chừng thì dừng, báo đã ghi được bao nhiêu (nhập lại sẽ chỉ làm phần còn thiếu).
export async function applyNewsOps(ops, api, onProgress, concurrency = 4) {
  let done = 0;
  let next = 0;
  let failure = null;
  const worker = async () => {
    while (!failure && next < ops.length) {
      const op = ops[next++];
      try {
        if (op.type === 'create') await api.createNews(op.values);
        else if (op.type === 'update') await api.updateNews(op.id, op.values);
        else await api.deleteNews(op.id);
        done += 1;
        if (onProgress) onProgress(done, ops.length);
      } catch (err) {
        failure = failure || err;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, ops.length) }, worker));
  return { done, total: ops.length, failure };
}
