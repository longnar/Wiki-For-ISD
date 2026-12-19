// Lập kế hoạch + ghi thuật ngữ Glossary từ file JSON ({ terms: [{ term, level, parent_term, definition }] })
// ngay trên trình duyệt, qua API thêm thuật ngữ sẵn có (POST /api/admin/glossaries).
// Chỉ THÊM thuật ngữ chưa có (so theo tên, không phân biệt hoa thường); thuật ngữ đã có giữ nguyên để không ghi đè
// định nghĩa admin đã sửa tay.

const norm = (s) => String(s || '').trim().toLowerCase();

export function parseGlossaryTerms(data) {
  const terms = Array.isArray(data) ? data : data?.terms;
  if (!Array.isArray(terms) || !terms.length) throw new Error('File JSON không có danh sách "terms".');
  return terms.map((t, i) => {
    if (!String(t?.term || '').trim() || !String(t?.definition || '').trim()) {
      throw new Error(`Thuật ngữ thứ ${i + 1} thiếu "term" hoặc "definition".`);
    }
    const level = norm(t.level) === 'advanced' ? 'advanced' : 'basic';
    return { term: t.term.trim(), level, parent_term: t.parent_term ? String(t.parent_term).trim() : null, definition: t.definition.trim() };
  });
}

export function buildGlossaryPlan(data, existing = []) {
  const terms = parseGlossaryTerms(data);
  const existingByTerm = new Map(existing.map((g) => [norm(g.term), g]));
  const inFile = new Set(terms.map((t) => norm(t.term)));
  const toCreate = [];
  const unchanged = [];
  const warnings = [];
  for (const t of terms) {
    if (existingByTerm.has(norm(t.term))) {
      unchanged.push(t.term);
      continue;
    }
    if (t.parent_term && !existingByTerm.has(norm(t.parent_term)) && !inFile.has(norm(t.parent_term))) {
      warnings.push(`"${t.term}": không tìm thấy nhóm cha "${t.parent_term}" → thêm làm mục gốc.`);
    }
    toCreate.push(t);
  }
  // Nhóm cha mới phải được tạo trước con của nó
  const order = [];
  const pending = new Map(toCreate.map((t) => [norm(t.term), t]));
  const visit = (t, depth = 0) => {
    if (!pending.has(norm(t.term)) || depth > 20) return;
    const parent = t.parent_term && pending.get(norm(t.parent_term));
    if (parent && parent !== t) visit(parent, depth + 1);
    if (pending.delete(norm(t.term))) order.push(t);
  };
  toCreate.forEach((t) => visit(t));
  return {
    clientSide: true,
    ops: order,
    created: order.map((t) => `${t.term}${t.parent_term ? ` (nhóm: ${t.parent_term})` : ''} — ${t.level}`),
    unchanged,
    warnings,
    totals: { inJson: terms.length, created: order.length, unchanged: unchanged.length },
  };
}

// Ghi lần lượt; lỗi giữa chừng thì dừng, phần đã ghi giữ nguyên (chạy thử lại sẽ làm tiếp phần thiếu)
export async function applyGlossaryOps(ops, existing, api, onProgress) {
  const idByTerm = new Map(existing.map((g) => [norm(g.term), g.id]));
  let done = 0;
  for (const t of ops) {
    try {
      const form = new FormData();
      form.append('term', t.term);
      form.append('definition', t.definition);
      form.append('level', t.level);
      const parentId = t.parent_term ? idByTerm.get(norm(t.parent_term)) : null;
      form.append('parent_id', parentId ? String(parentId) : '');
      form.append('video_url', '');
      form.append('image_urls', '');
      const res = await api.createGlossary(form);
      const newId = res?.glossary?.id ?? res?.id;
      if (newId) idByTerm.set(norm(t.term), newId);
      done += 1;
      if (onProgress) onProgress(done, ops.length);
    } catch (failure) {
      return { done, total: ops.length, failure, failedTerm: t.term };
    }
  }
  return { done, total: ops.length };
}
