import { useState, useEffect, useMemo } from 'react';
import GameBackButton from '../GameBackButton';
import { api } from '../../api/client';
import { INITIAL_GLOSSARY_TERMS } from '../../data/glossaryData';
import { parseDefinitionWithLinks } from './glossaryParser';
import GlossaryJsonImportModal from './GlossaryJsonImportModal';
import { glossaryKeys } from '../../utils/glossaryLinks';
import './GlossaryStyles.css';

function getYouTubeEmbedUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/);
  return match ? `https://www.youtube-nocookie.com/embed/${match[1]}` : null;
}

function isDirectVideoUrl(url) {
  if (!url || typeof url !== 'string') return false;
  return /\.(mp4|webm|ogg)($|\?)/i.test(url);
}

// Mục "Có thể bạn sẽ quan tâm": related_terms NULL = gắn tự động, JSON mảng tên thuật ngữ = admin chọn tay
function parseRelatedTerms(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.map((n) => String(n).trim()).filter(Boolean) : null;
  } catch {
    return null;
  }
}

// Gợi ý tự động, chỉ lấy quan hệ chắc chắn (cha và con đã hiện ở breadcrumb / mục Thuật ngữ con):
// - cùng nhóm cha (nhóm do người viết Glossary sắp);
// - trùng tên: tên thuật ngữ này nằm trong tên thuật ngữ kia (Projectile <-> Projectile Invulnerability);
// - nhắc nhau: định nghĩa của mỗi bên đều nhắc tới bên kia (nhắc một chiều thì đã là link ngay trong bài).
function computeAutoRelated(term, glossaries) {
  if (!term || !(term.term || '').trim()) return [];
  const childIds = glossaries.filter((g) => term.id && g.parent_id === term.id).map((g) => g.id);
  const skip = new Set([term.id, term.parent_id, ...childIds]);
  const escape = (k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const wordRe = (k) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(k)}(?=$|[^\\p{L}\\p{N}])`, 'iu');
  const keysOf = (g) => glossaryKeys(g.term).filter((k) => k.length >= 3).map(wordRe);
  const activeKeys = keysOf(term);
  const mentions = (text, keys) => keys.some((re) => re.test(text || ''));
  return glossaries
    .filter((g) => {
      if (skip.has(g.id)) return false;
      if (term.parent_id && g.parent_id === term.parent_id) return true;
      const keys = keysOf(g);
      if (mentions(g.term, activeKeys) || mentions(term.term, keys)) return true;
      return mentions(g.definition, activeKeys) && mentions(term.definition, keys);
    })
    .slice(0, 10);
}

function getAncestorIds(termId, termMap) {
  const ancestors = [];
  const visited = new Set([termId]);
  let current = termMap.get(termId);
  let steps = 0;

  while (current && current.parent_id && steps < 100) {
    if (visited.has(current.parent_id)) break;
    visited.add(current.parent_id);
    ancestors.push(current.parent_id);
    current = termMap.get(current.parent_id);
    steps++;
  }
  return ancestors;
}

function getAncestorChain(termId, termMap) {
  const chain = [];
  const visited = new Set([termId]);
  let current = termMap.get(termId);
  let steps = 0;

  while (current && current.parent_id && steps < 100) {
    if (visited.has(current.parent_id)) break;
    visited.add(current.parent_id);
    const parent = termMap.get(current.parent_id);
    if (!parent) break;
    chain.unshift(parent);
    current = parent;
    steps++;
  }
  return chain;
}

function getDescendantIds(rootId, allItems) {
  const descendants = new Set([rootId]);
  const childrenLookup = new Map();

  for (const item of allItems) {
    if (item.parent_id) {
      if (!childrenLookup.has(item.parent_id)) {
        childrenLookup.set(item.parent_id, []);
      }
      childrenLookup.get(item.parent_id).push(item.id);
    }
  }

  const queue = [rootId];
  while (queue.length > 0) {
    const currentId = queue.shift();
    const kids = childrenLookup.get(currentId) || [];
    for (const kidId of kids) {
      if (!descendants.has(kidId)) {
        descendants.add(kidId);
        queue.push(kidId);
      }
    }
  }
  return descendants;
}

function getGlossaryImageList(term) {
  if (!term) return [];
  if (Array.isArray(term.image_urls) && term.image_urls.length > 0) {
    return term.image_urls;
  }
  if (typeof term.image_urls === 'string' && term.image_urls.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(term.image_urls);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {
      // ignore
    }
  }
  if (term.image_url) return [term.image_url];
  return [];
}

export default function GlossaryScreen({
  level = 'basic', // 'basic' | 'advanced'
  isAuthenticated = false,
  initialTermId = null,
  onBackHome,
  onSwitchPage,
}) {
  const isAdvanced = level === 'advanced';
  const pageTitle = isAdvanced ? 'Advanced Glossary' : 'Basic Glossary';

  const [glossaries, setGlossaries] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTermId, setActiveTermId] = useState(initialTermId);
  const [searchQuery, setSearchQuery] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [expandedParentIds, setExpandedParentIds] = useState(new Set());
  const [lightboxImage, setLightboxImage] = useState(null); // { url, caption }
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [isImportOpen, setIsImportOpen] = useState(false);

  // Form state cho Admin
  const [formData, setFormData] = useState({
    id: null,
    term: '',
    definition: '',
    level: level,
    parent_id: null,
    video_url: '',
    images: [],
    image_preview: '',
    remove_image: false,
  });

  // Tải danh sách thuật ngữ từ Database (hoặc fallback nếu chưa có)
  const fetchGlossaries = async () => {
    setIsLoading(true);
    try {
      const data = await api.getGlossaries();
      if (Array.isArray(data) && data.length > 0) {
        setGlossaries(data);
      } else {
        setGlossaries(INITIAL_GLOSSARY_TERMS);
      }
    } catch {
      setGlossaries(INITIAL_GLOSSARY_TERMS);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchGlossaries();
  }, []);

  // Map toàn bộ thuật ngữ theo ID để tra cứu chuỗi tổ tiên đa cấp nhanh chóng
  const glossariesById = useMemo(() => {
    const map = new Map();
    for (const g of glossaries) {
      map.set(g.id, g);
    }
    return map;
  }, [glossaries]);

  // Đếm tổng số nhánh con trực tiếp cho từng thuật ngữ (dùng hiển thị huy hiệu trên Mini Card)
  const directChildrenCountMap = useMemo(() => {
    const counts = new Map();
    for (const g of glossaries) {
      if (g.parent_id) {
        counts.set(g.parent_id, (counts.get(g.parent_id) || 0) + 1);
      }
    }
    return counts;
  }, [glossaries]);

  // Cập nhật khi initialTermId từ ngoài truyền vào (tự động bung toàn bộ chuỗi tổ tiên)
  useEffect(() => {
    if (initialTermId) {
      setActiveTermId(initialTermId);
      const ancestors = getAncestorIds(initialTermId, glossariesById);
      if (ancestors.length > 0) {
        setExpandedParentIds((prev) => new Set([...prev, ...ancestors]));
      }
    }
  }, [initialTermId, glossariesById]);

  // Reset form & active khi chuyển level
  useEffect(() => {
    setIsEditing(false);
    setIsCreating(false);
    if (!initialTermId) {
      setActiveTermId(null);
    }
  }, [level]);

  // Lọc danh sách thuật ngữ theo trang hiện tại
  const currentLevelTerms = useMemo(() => {
    return glossaries.filter((g) => {
      const itemLevel = (g.level || 'basic').toLowerCase();
      if (isAdvanced) {
        return itemLevel === 'advanced' || itemLevel === 'advance';
      }
      return itemLevel === 'basic';
    });
  }, [glossaries, isAdvanced]);

  // Cấu trúc cây phân cấp đa tầng (Smart Recursive Accordion)
  const { rootTerms, childrenMap, searchExpandIds } = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const termMap = new Map();
    const fullChildrenMap = new Map();

    for (const term of currentLevelTerms) {
      termMap.set(term.id, term);
    }

    // Nhóm các con trực tiếp theo parent_id ở mọi tầng
    for (const term of currentLevelTerms) {
      if (term.parent_id && termMap.has(term.parent_id)) {
        if (!fullChildrenMap.has(term.parent_id)) {
          fullChildrenMap.set(term.parent_id, []);
        }
        fullChildrenMap.get(term.parent_id).push(term);
      }
    }

    const allRoots = currentLevelTerms.filter(
      (term) => !term.parent_id || !termMap.has(term.parent_id)
    );

    if (!q) {
      return {
        rootTerms: allRoots,
        childrenMap: fullChildrenMap,
        searchExpandIds: new Set(),
      };
    }

    const isSelfMatch = (term) =>
      (term.term && term.term.toLowerCase().includes(q)) ||
      (term.definition && term.definition.toLowerCase().includes(q));

    const visibleIds = new Set();
    const autoExpand = new Set();

    const evaluateSubtree = (node, visited = new Set()) => {
      if (!node || visited.has(node.id)) return false;
      const nextVisited = new Set(visited);
      nextVisited.add(node.id);

      const selfMatched = isSelfMatch(node);
      const kids = fullChildrenMap.get(node.id) || [];
      let childMatched = false;

      for (const kid of kids) {
        if (evaluateSubtree(kid, nextVisited)) {
          childMatched = true;
        }
      }

      if (selfMatched || childMatched) {
        visibleIds.add(node.id);
        if (childMatched) {
          autoExpand.add(node.id);
        }
        return true;
      }
      return false;
    };

    for (const root of allRoots) {
      evaluateSubtree(root);
    }

    const filteredChildrenMap = new Map();
    for (const [parentId, kids] of fullChildrenMap.entries()) {
      const visibleKids = kids.filter((k) => visibleIds.has(k.id));
      if (visibleKids.length > 0) {
        filteredChildrenMap.set(parentId, visibleKids);
      }
    }

    return {
      rootTerms: allRoots.filter((r) => visibleIds.has(r.id)),
      childrenMap: filteredChildrenMap,
      searchExpandIds: autoExpand,
    };
  }, [currentLevelTerms, searchQuery]);

  // Tự động mở rộng chuỗi cha-con khi có từ khóa tìm kiếm ở mọi độ sâu
  useEffect(() => {
    if (searchQuery.trim() && searchExpandIds.size > 0) {
      setExpandedParentIds((prev) => new Set([...prev, ...searchExpandIds]));
    }
  }, [searchQuery, searchExpandIds]);

  // Thuật ngữ đang được chọn
  const activeTerm = useMemo(() => {
    if (activeTermId) {
      const found = currentLevelTerms.find((t) => t.id === activeTermId);
      if (found) return found;
    }
    return rootTerms[0] || currentLevelTerms[0] || null;
  }, [currentLevelTerms, rootTerms, activeTermId]);

  // Chuỗi tổ tiên đầy đủ của activeTerm (từ Gốc -> ... -> Cha trực tiếp) để vẽ Breadcrumb đa cấp
  const activeAncestorChain = useMemo(() => {
    if (!activeTerm) return [];
    return getAncestorChain(activeTerm.id, glossariesById);
  }, [activeTerm, glossariesById]);

  // Danh sách các con trực tiếp của activeTerm
  const activeTermChildren = useMemo(() => {
    if (!activeTerm) return [];
    return glossaries.filter((g) => g.parent_id === activeTerm.id);
  }, [activeTerm, glossaries]);

  // Bảng tra tên thuật ngữ (không phân biệt hoa thường) cho danh sách "Có thể bạn sẽ quan tâm" chọn tay
  const glossariesByName = useMemo(() => {
    const map = new Map();
    glossaries.forEach((g) => map.set((g.term || '').trim().toLowerCase(), g));
    return map;
  }, [glossaries]);

  // Mục "Có thể bạn sẽ quan tâm": admin chọn tay thì theo danh sách đó, không thì gợi ý tự động
  const relatedTerms = useMemo(() => {
    if (!activeTerm) return [];
    const manual = parseRelatedTerms(activeTerm.related_terms);
    if (!manual) return computeAutoRelated(activeTerm, glossaries);
    return manual
      .map((name) => glossariesByName.get(name.toLowerCase()))
      .filter((g) => g && g.id !== activeTerm.id);
  }, [activeTerm, glossaries, glossariesByName]);
  const otherLevel = (t) => (t.level || 'basic').toLowerCase() !== (isAdvanced ? 'advanced' : 'basic');

  // Thuật ngữ cha trực tiếp (nếu có)
  const parentTerm = useMemo(() => {
    if (!activeTerm || !activeTerm.parent_id) return null;
    return glossariesById.get(Number(activeTerm.parent_id)) || glossariesById.get(activeTerm.parent_id) || null;
  }, [activeTerm, glossariesById]);

  // Danh sách hình ảnh của thuật ngữ đang xem
  const activeImages = useMemo(() => {
    return getGlossaryImageList(activeTerm);
  }, [activeTerm]);

  // Reset selected image index khi đổi thuật ngữ
  useEffect(() => {
    setSelectedImageIdx(0);
  }, [activeTerm?.id]);

  // Đóng Lightbox khi bấm phím Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && lightboxImage) {
        setLightboxImage(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxImage]);

  // Danh sách ứng viên có thể làm cha trong Form (loại trừ chính nó + toàn bộ con/cháu để chống vòng lặp)
  const potentialParents = useMemo(() => {
    const targetLevel = (formData.level || level).toLowerCase();
    const excludedIds = formData.id ? getDescendantIds(formData.id, glossaries) : new Set();

    const sameLevelItems = glossaries.filter((g) => {
      if (excludedIds.has(g.id)) return false;
      const gLevel = (g.level || 'basic').toLowerCase();
      return gLevel === targetLevel || (targetLevel === 'advanced' && gLevel === 'advance');
    });

    const itemMap = new Map(sameLevelItems.map((i) => [i.id, i]));
    const childMap = new Map();
    const roots = [];

    for (const item of sameLevelItems) {
      if (item.parent_id && itemMap.has(item.parent_id)) {
        if (!childMap.has(item.parent_id)) childMap.set(item.parent_id, []);
        childMap.get(item.parent_id).push(item);
      } else {
        roots.push(item);
      }
    }

    const flattened = [];
    const visited = new Set();
    const traverse = (node, depth = 0) => {
      if (visited.has(node.id)) return;
      visited.add(node.id);
      const indent = depth > 0 ? `${'\u00A0\u00A0'.repeat(depth)}↳ ` : '';
      flattened.push({
        ...node,
        depth,
        displayLabel: `${indent}${node.term}`,
      });
      const kids = childMap.get(node.id) || [];
      for (const kid of kids) {
        traverse(kid, depth + 1);
      }
    };

    for (const root of roots) {
      traverse(root, 0);
    }

    return flattened;
  }, [glossaries, formData.id, formData.level, level]);

  // Đổi mục chọn (cập nhật chi tiết + mở chuỗi tổ tiên; nếu bấm vào node có con thì mở trực tiếp cấp con của nó)
  const handleSelectTerm = (term, expandSelf = false) => {
    setActiveTermId(term.id);
    setIsEditing(false);
    setIsCreating(false);

    const ancestors = getAncestorIds(term.id, glossariesById);
    if (ancestors.length > 0 || expandSelf) {
      setExpandedParentIds((prev) => {
        const next = new Set(prev);
        for (const ancId of ancestors) {
          next.add(ancId);
        }
        if (expandSelf) {
          next.add(term.id);
        }
        return next;
      });
    }
  };

  // Toggle mở / đóng accordion cho riêng một nhánh
  const handleToggleAccordion = (parentId, e) => {
    if (e) e.stopPropagation();
    setExpandedParentIds((prev) => {
      const next = new Set(prev);
      if (next.has(parentId)) {
        next.delete(parentId);
      } else {
        next.add(parentId);
      }
      return next;
    });
  };

  // Điều hướng khi click vào cross-link, breadcrumb hoặc Mini Card
  const handleSelectCrossLink = (targetTerm, expandSelf = false) => {
    if (!targetTerm) return;
    const targetIsAdvanced = (targetTerm.level || 'basic').toLowerCase() === 'advanced';

    if (targetIsAdvanced !== isAdvanced) {
      if (onSwitchPage) {
        onSwitchPage(targetTerm.id);
      }
    } else {
      handleSelectTerm(targetTerm, expandSelf);
      window.requestAnimationFrame(() => {
        const el = document.getElementById(`glossary-item-${targetTerm.id}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
  };

  // Mở form chỉnh sửa (Admin)
  const handleStartEdit = () => {
    if (!activeTerm) return;
    const existingList = getGlossaryImageList(activeTerm);
    setFormData({
      id: activeTerm.id,
      term: activeTerm.term || '',
      definition: activeTerm.definition || '',
      level: activeTerm.level || level,
      parent_id: activeTerm.parent_id || null,
      video_url: activeTerm.video_url || '',
      images: [],
      image_preview: activeTerm.image_url || '',
      image_urls: activeTerm.image_urls || '',
      image_urls_text: existingList.join(', '),
      remove_image: false,
      related_mode: parseRelatedTerms(activeTerm.related_terms) ? 'manual' : 'auto',
      related_list: parseRelatedTerms(activeTerm.related_terms)
        || computeAutoRelated(activeTerm, glossaries).map((g) => g.term),
    });
    setIsEditing(true);
    setIsCreating(false);
  };

  // Mở form tạo mới (Admin) - hỗ trợ truyền sẵn defaultParentId để tạo nhanh nhánh con
  const handleStartCreate = (defaultParentId = null) => {
    setFormData({
      id: null,
      term: '',
      definition: '',
      level: level,
      parent_id: defaultParentId || null,
      video_url: '',
      images: [],
      image_preview: '',
      image_urls: '',
      image_urls_text: '',
      remove_image: false,
      related_mode: 'auto',
      related_list: [],
    });
    setIsCreating(true);
    setIsEditing(false);
  };

  // Gợi ý tự động theo nội dung đang nhập trong form (tên, định nghĩa, nhóm cha)
  const formAutoRelated = useMemo(() => {
    if (!isEditing && !isCreating) return [];
    return computeAutoRelated(
      { id: formData.id, term: formData.term, definition: formData.definition, parent_id: formData.parent_id },
      glossaries,
    );
  }, [isEditing, isCreating, formData.id, formData.term, formData.definition, formData.parent_id, glossaries]);

  // Thuật ngữ còn có thể thêm vào danh sách chọn tay (bỏ chính nó và cái đã chọn), chia theo cấp độ
  const relatedOptions = useMemo(() => {
    const picked = new Set((formData.related_list || []).map((n) => n.toLowerCase()));
    const self = (formData.term || '').trim().toLowerCase();
    const free = glossaries
      .filter((g) => g.id !== formData.id && (g.term || '').trim().toLowerCase() !== self)
      .filter((g) => !picked.has((g.term || '').trim().toLowerCase()))
      .sort((a, b) => a.term.localeCompare(b.term));
    return {
      basic: free.filter((g) => (g.level || 'basic').toLowerCase() !== 'advanced'),
      advanced: free.filter((g) => (g.level || 'basic').toLowerCase() === 'advanced'),
    };
  }, [glossaries, formData.id, formData.term, formData.related_list]);

  const setRelatedMode = (mode) => {
    setFormData((prev) => ({
      ...prev,
      related_mode: mode,
      // Chuyển sang sửa tay khi danh sách trống thì lấy sẵn gợi ý tự động để sửa tiếp
      related_list: mode === 'manual' && !(prev.related_list || []).length
        ? formAutoRelated.map((g) => g.term)
        : prev.related_list || [],
    }));
  };
  const addRelatedTerm = (name) => {
    if (!name) return;
    setFormData((prev) => ({ ...prev, related_list: [...(prev.related_list || []), name] }));
  };
  const removeRelatedTerm = (name) => {
    setFormData((prev) => ({ ...prev, related_list: (prev.related_list || []).filter((n) => n !== name) }));
  };
  const moveRelatedTerm = (idx, delta) => {
    setFormData((prev) => {
      const list = [...(prev.related_list || [])];
      const to = idx + delta;
      if (to < 0 || to >= list.length) return prev;
      [list[idx], list[to]] = [list[to], list[idx]];
      return { ...prev, related_list: list };
    });
  };

  // Lấy danh sách ảnh hiện tại trong form (gồm ảnh URL cũ + ảnh mới chọn từ máy)
  const formImageList = useMemo(() => {
    const raw = formData.image_urls_text !== undefined ? formData.image_urls_text : (formData.image_urls || formData.image_url || '');
    const fromText = String(raw)
      .split(/[\n,]/)
      .map((u) => u.trim())
      .filter(Boolean)
      .map((url, idx) => ({ url, isNewFile: false, urlIndex: idx }));
    const fromFiles = (formData.images || []).map((item, idx) => ({
      url: item.preview,
      isNewFile: true,
      fileIndex: idx,
      name: item.file?.name || 'Ảnh mới',
    }));
    const combined = [...fromText, ...fromFiles];
    if (combined.length > 0) return combined;
    if (formData.image_preview && !formData.remove_image) {
      return [{ url: formData.image_preview, isNewFile: false, urlIndex: 0 }];
    }
    return [];
  }, [formData.image_urls_text, formData.image_urls, formData.image_url, formData.image_preview, formData.images, formData.remove_image]);

  // Xóa toàn bộ hình ảnh trong form
  const handleClearAllImages = () => {
    (formData.images || []).forEach((item) => {
      if (item.preview) URL.revokeObjectURL(item.preview);
    });
    setFormData((prev) => ({
      ...prev,
      images: [],
      image_preview: '',
      image_url: '',
      image_urls: '',
      image_urls_text: '',
      remove_image: true,
    }));
  };

  // Xóa 1 ảnh cụ thể trong danh sách (hỗ trợ cả URL cũ và file mới chọn)
  const handleRemoveSingleImage = (itemToRemove) => {
    if (itemToRemove.isNewFile) {
      const removed = (formData.images || [])[itemToRemove.fileIndex];
      if (removed?.preview) URL.revokeObjectURL(removed.preview);
      const nextImages = (formData.images || []).filter((_, idx) => idx !== itemToRemove.fileIndex);
      setFormData((prev) => ({
        ...prev,
        images: nextImages,
        remove_image: nextImages.length === 0 && !(prev.image_urls_text || '').trim(),
      }));
      return;
    }

    const raw = formData.image_urls_text !== undefined ? formData.image_urls_text : (formData.image_urls || formData.image_url || '');
    const existingUrls = String(raw).split(/[\n,]/).map((u) => u.trim()).filter(Boolean);
    const updated = existingUrls.filter((_, idx) => idx !== itemToRemove.urlIndex);
    const newText = updated.join(', ');
    const first = updated[0] || '';
    setFormData((prev) => ({
      ...prev,
      image_urls_text: newText,
      image_urls: updated.length > 0 ? JSON.stringify(updated) : '',
      image_url: first,
      image_preview: first,
      remove_image: updated.length === 0 && (!prev.images || prev.images.length === 0),
    }));
  };

  // Lưu thuật ngữ (Tạo mới hoặc Cập nhật)
  const handleSubmitForm = async (e) => {
    e.preventDefault();
    if (!formData.term.trim() || !formData.definition.trim()) {
      alert('Vui lòng điền đầy đủ Thuật ngữ và Định nghĩa!');
      return;
    }

    const rawImgUrls = formData.image_urls_text !== undefined ? formData.image_urls_text : (formData.image_urls || formData.image_url || '');
    const imgArray = String(rawImgUrls)
      .split(/[\n,]/)
      .map((u) => u.trim())
      .filter(Boolean);
    const uploadedFiles = formData.images || [];
    const hasAnyImage = imgArray.length > 0 || uploadedFiles.length > 0;
    const primaryImgUrl = imgArray[0] || uploadedFiles[0]?.preview || (formData.remove_image || !hasAnyImage ? '' : (formData.image_preview || ''));
    const imageUrlsJson = imgArray.length > 0 ? JSON.stringify(imgArray) : '';
    // Chuỗi rỗng = gắn tự động (server ghi NULL)
    const relatedJson = formData.related_mode === 'manual' ? JSON.stringify(formData.related_list || []) : '';

    try {
      const form = new FormData();
      form.append('term', formData.term.trim());
      form.append('definition', formData.definition.trim());
      form.append('level', level);
      form.append('parent_id', formData.parent_id ? String(formData.parent_id) : '');
      // Luôn gửi video_url (kể cả rỗng) để server và database xóa sạch liên kết cũ
      form.append('video_url', formData.video_url ? formData.video_url.trim() : '');
      // Luôn gửi image_urls (kể cả rỗng) để backend cập nhật đồng bộ
      form.append('image_urls', imageUrlsJson);
      form.append('related_terms', relatedJson);
      if (formData.remove_image || !hasAnyImage) {
        form.append('remove_image', 'true');
      }
      uploadedFiles.forEach((item) => {
        if (item.file) form.append('images', item.file);
      });

      let savedId = formData.id;
      let res = null;
      if (isCreating) {
        res = await api.createGlossary(form);
        savedId = res?.glossary?.id || savedId;
      } else if (isEditing && formData.id) {
        res = await api.updateGlossary(formData.id, form);
      }
      // Backend bản cũ chưa có cột related_terms -> bỏ qua trường này mà không báo lỗi
      if (relatedJson && res?.glossary && !('related_terms' in res.glossary)) {
        alert('Đã lưu thuật ngữ, nhưng server chưa hỗ trợ mục "Có thể bạn sẽ quan tâm" chọn tay (cần deploy backend bản mới). Mục này vẫn đang gắn tự động.');
      }

      await fetchGlossaries();
      if (savedId) setActiveTermId(savedId);
      if (formData.parent_id) {
        const pId = Number(formData.parent_id);
        const ancestors = getAncestorIds(pId, glossariesById);
        setExpandedParentIds((prev) => new Set([...prev, pId, ...ancestors]));
      }
      setIsEditing(false);
      setIsCreating(false);
    } catch {
      // Fallback offline: Cập nhật state cục bộ để UI phản hồi ngay lập tức
      const updatedItem = {
        id: formData.id || Date.now(),
        term: formData.term.trim(),
        definition: formData.definition.trim(),
        level: level,
        parent_id: formData.parent_id || null,
        video_url: formData.video_url ? formData.video_url.trim() : '',
        image_url: hasAnyImage ? primaryImgUrl : null,
        image_urls: hasAnyImage && imageUrlsJson ? imageUrlsJson : null,
        related_terms: relatedJson || null,
      };

      setGlossaries((prev) => {
        if (isCreating) {
          return [...prev, updatedItem];
        }
        return prev.map((t) => (t.id === formData.id ? { ...t, ...updatedItem } : t));
      });

      if (updatedItem.parent_id) {
        const pId = Number(updatedItem.parent_id);
        const ancestors = getAncestorIds(pId, glossariesById);
        setExpandedParentIds((prev) => new Set([...prev, pId, ...ancestors]));
      }
      setActiveTermId(updatedItem.id);
      setIsEditing(false);
      setIsCreating(false);
    }
  };

  // Xóa thuật ngữ (Admin)
  const handleDeleteTerm = async () => {
    if (!activeTerm) return;
    if (!window.confirm(`Bạn có chắc chắn muốn xóa thuật ngữ "${activeTerm.term}"?`)) return;

    try {
      await api.deleteGlossary(activeTerm.id);
      await fetchGlossaries();
      setActiveTermId(null);
    } catch {
      // Fallback offline xóa cục bộ
      setGlossaries((prev) => prev.filter((t) => t.id !== activeTerm.id));
      setActiveTermId(null);
    }
  };

  const handleCancelForm = () => {
    setIsEditing(false);
    setIsCreating(false);
  };

  // Hàm đệ quy render cây thuật ngữ đa cấp cho Sidebar (Smart Recursive Accordion)
  const renderTreeNodes = (nodes, depth = 0, ancestryGuard = new Set()) => {
    return nodes.map((node) => {
      if (ancestryGuard.has(node.id)) return null;
      const nextGuard = new Set(ancestryGuard);
      nextGuard.add(node.id);

      const children = childrenMap.get(node.id) || [];
      const hasChildren = children.length > 0;
      const isExpanded = expandedParentIds.has(node.id);
      const isSelected = activeTerm?.id === node.id;
      const depthTier = Math.min(depth, 4);

      return (
        <div
          key={node.id}
          className={`figma-glossary-accordion-group depth-${depthTier}`}
        >
          <div
            id={`glossary-item-${node.id}`}
            className={`figma-glossary-card figma-glossary-node-row ${
              depth > 0 ? 'figma-glossary-child-card' : ''
            } ${isSelected ? 'active' : ''} ${hasChildren ? 'is-parent' : ''}`}
          >
            <button
              type="button"
              role="listitem"
              className="figma-glossary-node-select-btn"
              onClick={() => handleSelectTerm(node, true)}
              title={node.term}
            >
              {depth > 0 && (
                <span className="figma-glossary-child-bullet" aria-hidden="true">
                  ↳
                </span>
              )}
              <span className="figma-glossary-card-title">{node.term}</span>
            </button>

            {hasChildren && (
              <div className="figma-glossary-accordion-meta">
                <span
                  className="figma-glossary-child-count"
                  title={`Có ${children.length} nhánh con trực tiếp`}
                >
                  ({children.length})
                </span>
                <button
                  type="button"
                  className={`figma-glossary-arrow-toggle ${isExpanded ? 'open' : ''}`}
                  onClick={(e) => handleToggleAccordion(node.id, e)}
                  title={isExpanded ? 'Thu gọn nhánh con' : 'Mở rộng nhánh con'}
                  aria-label={isExpanded ? `Thu gọn ${node.term}` : `Mở rộng ${node.term}`}
                  aria-expanded={isExpanded}
                >
                  ▾
                </button>
              </div>
            )}
          </div>

          {hasChildren && isExpanded && (
            <div
              className={`figma-glossary-children-container depth-container-${Math.min(depth + 1, 4)}`}
              data-depth={depth + 1}
            >
              {renderTreeNodes(children, depth + 1, nextGuard)}
            </div>
          )}
        </div>
      );
    });
  };

  return (
    <main className="figma-glossary-screen" aria-label={`Màn hình ${pageTitle}`}>
      {/* Khung tổng thể kính mờ */}
      <section className="figma-glossary-container">
        {/* CỘT TRÁI: DANH SÁCH THUẬT NGỮ (SMART ACCORDION - PHƯƠNG ÁN A) */}
        <aside className="figma-glossary-sidebar" aria-label={`Danh sách ${pageTitle}`}>
          <div className="figma-glossary-sidebar-header">
            <div className="figma-glossary-header-actions">
              {/* Nút quay lại: về trang đang xem dở (vd Collab) hoặc danh mục Glossary */}
              <GameBackButton onClick={() => onBackHome?.()} ariaLabel="Quay lại trang trước" />
              <h2 className="figma-glossary-sidebar-title">
                <span>{pageTitle}</span>
              </h2>
            </div>

            {/* Nút thêm mới / nhập JSON dành cho Admin */}
            {isAuthenticated && (
              <div className="figma-glossary-admin-head-actions">
                <button
                  type="button"
                  className="figma-glossary-add-btn"
                  onClick={() => setIsImportOpen(true)}
                  title="Nhập nhiều thuật ngữ từ file JSON"
                >
                  📦 Nhập JSON
                </button>
                <button
                  type="button"
                  className="figma-glossary-add-btn"
                  onClick={() => handleStartCreate()}
                  title={`Thêm thuật ngữ ${isAdvanced ? 'nâng cao' : 'cơ bản'} mới`}
                >
                  + Thêm
                </button>
              </div>
            )}
          </div>

          {/* Nút chuyển đổi nhanh giữa 2 trang Basic và Advanced */}
          {onSwitchPage && (
            <button
              type="button"
              className="figma-glossary-switch-page-btn"
              onClick={() => onSwitchPage()}
              title={`Chuyển sang trang ${isAdvanced ? 'Cơ bản (Basic)' : 'Nâng cao (Advanced)'}`}
            >
              <span>{isAdvanced ? '⬅ Sang trang Cơ Bản (Basic)' : 'Sang trang Nâng Cao (Advanced) ➡'}</span>
            </button>
          )}

          {/* Thanh tìm kiếm trực tiếp */}
          <div className="figma-glossary-search-wrap">
            <input
              type="text"
              className="figma-glossary-search-input"
              placeholder={`Tìm kiếm trong ${pageTitle}...`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Tìm kiếm thuật ngữ"
            />
            {searchQuery && (
              <button
                type="button"
                className="figma-glossary-search-clear"
                onClick={() => setSearchQuery('')}
                aria-label="Xóa tìm kiếm"
              >
                &times;
              </button>
            )}
          </div>

          {/* Danh sách cuộn dạng Cây Đệ Quy Đa Cấp (Smart Recursive Accordion) */}
          <div className="figma-glossary-list" role="list">
            {isLoading ? (
              <div className="figma-glossary-empty">Đang tải thuật ngữ...</div>
            ) : rootTerms.length === 0 ? (
              <div className="figma-glossary-empty">
                {searchQuery ? 'Không tìm thấy thuật ngữ phù hợp' : 'Chưa có thuật ngữ nào ở mục này'}
              </div>
            ) : (
              renderTreeNodes(rootTerms, 0)
            )}
          </div>
        </aside>

        {/* CỘT PHẢI: CHI TIẾT THUẬT NGỮ HOẶC FORM CRUD */}
        <section className="figma-glossary-content-panel" aria-label="Chi tiết thuật ngữ">
          {isEditing || isCreating ? (
            /* Form thêm / sửa thuật ngữ cho Admin */
            <form className="figma-glossary-form" onSubmit={handleSubmitForm}>
              <h2 className="figma-glossary-form-title">
                {isCreating ? `Thêm thuật ngữ ${pageTitle}` : `Chỉnh sửa: ${formData.term}`}
              </h2>

              <div className="figma-glossary-form-grid">
                <div className="figma-glossary-field">
                  <label className="figma-glossary-label" htmlFor="glossary-term-input">
                    Tên thuật ngữ (*)
                  </label>
                  <input
                    id="glossary-term-input"
                    type="text"
                    className="figma-glossary-input"
                    value={formData.term}
                    onChange={(e) => setFormData({ ...formData, term: e.target.value })}
                    placeholder="VD: Startup, Blockstun, Okizeme..."
                    required
                  />
                </div>

                <div className="figma-glossary-field">
                  <label className="figma-glossary-label" htmlFor="glossary-parent-select">
                    Thuật ngữ cha (Thuộc nhóm nào)
                  </label>
                  <select
                    id="glossary-parent-select"
                    className="figma-glossary-input"
                    value={formData.parent_id || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        parent_id: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                  >
                    <option value="">-- Không có (Thuật ngữ độc lập / Gốc) --</option>
                    {potentialParents.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.displayLabel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="figma-glossary-form-grid">
                <div className="figma-glossary-field">
                  <div className="figma-glossary-field-title-wrap">
                    <label className="figma-glossary-label" htmlFor="glossary-video-input">
                      Video URL minh họa (YouTube / MP4)
                    </label>
                    {formData.video_url && (
                      <button
                        type="button"
                        className="figma-glossary-clear-link-btn"
                        onClick={() => setFormData({ ...formData, video_url: '' })}
                        title="Xóa link video này"
                      >
                        ✕ Xóa link video
                      </button>
                    )}
                  </div>
                  <input
                    id="glossary-video-input"
                    type="url"
                    className="figma-glossary-input"
                    value={formData.video_url}
                    onChange={(e) => setFormData({ ...formData, video_url: e.target.value })}
                    placeholder="https://youtube.com/watch?v=... hoặc .mp4"
                  />
                </div>

                <div className="figma-glossary-field">
                  <div className="figma-glossary-field-title-wrap">
                    <label className="figma-glossary-label" htmlFor="glossary-image-file">
                      Tải lên hình ảnh mới (chọn nhiều ảnh)
                    </label>
                    {formImageList.length > 0 && (
                      <button
                        type="button"
                        className="figma-glossary-clear-link-btn"
                        onClick={handleClearAllImages}
                        title="Xóa tất cả ảnh minh họa"
                      >
                        ✕ Xóa tất cả ảnh ({formImageList.length})
                      </button>
                    )}
                  </div>
                  <input
                    id="glossary-image-file"
                    type="file"
                    accept="image/*"
                    multiple
                    className="figma-glossary-file-input"
                    onChange={(e) => {
                      const selectedFiles = Array.from(e.target.files || []);
                      if (selectedFiles.length > 0) {
                        const newItems = selectedFiles.map((file) => ({
                          file,
                          preview: URL.createObjectURL(file),
                        }));
                        setFormData((prev) => ({
                          ...prev,
                          images: [...(prev.images || []), ...newItems],
                          image_preview: prev.image_preview || newItems[0].preview,
                          remove_image: false,
                        }));
                      }
                      e.target.value = '';
                    }}
                  />
                </div>

                <div className="figma-glossary-field" style={{ gridColumn: '1 / -1' }}>
                  <label className="figma-glossary-label" htmlFor="glossary-image-urls-input">
                    Hoặc nhập URL ảnh minh họa (nhiều ảnh, phân tách bằng dấu phẩy)
                  </label>
                  <input
                    id="glossary-image-urls-input"
                    type="text"
                    className="figma-glossary-input"
                    value={formData.image_urls_text !== undefined ? formData.image_urls_text : (formData.image_urls || formData.image_url || '')}
                    onChange={(e) => {
                      const val = e.target.value;
                      const first = val.split(/[\n,]/)[0]?.trim() || '';
                      setFormData((prev) => ({
                        ...prev,
                        image_urls_text: val,
                        image_url: first,
                        image_preview: first,
                        remove_image: !val.trim() && (!prev.images || prev.images.length === 0),
                      }));
                    }}
                    placeholder="VD: https://.../step1.png, https://.../step2.png"
                  />

                  {/* Thumbnail gallery preview trong form edit với nút xóa từng ảnh */}
                  {formImageList.length > 0 && (
                    <div className="figma-glossary-form-thumbnails-wrap">
                      <span className="figma-glossary-form-thumbnails-label">
                        Các ảnh đang dùng ({formImageList.length}):
                      </span>
                      <div className="figma-glossary-form-thumbnails-list">
                        {formImageList.map((item, idx) => (
                          <div key={`${item.url}-${idx}`} className="figma-glossary-form-thumbnail-item">
                            <img src={item.url} alt={`Ảnh ${idx + 1}`} className="figma-glossary-form-thumbnail-img" />
                            <span className="figma-glossary-form-thumbnail-badge">
                              {item.isNewFile ? 'Mới' : `#${idx + 1}`}
                            </span>
                            <button
                              type="button"
                              className="figma-glossary-form-thumbnail-del-btn"
                              onClick={() => handleRemoveSingleImage(item)}
                              title={`Xóa ảnh #${idx + 1}`}
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="figma-glossary-field figma-glossary-related-field">
                <div className="figma-glossary-field-title-wrap">
                  <span className="figma-glossary-label">Có thể bạn sẽ quan tâm</span>
                  <div className="figma-glossary-related-mode" role="radiogroup" aria-label="Cách gắn thuật ngữ">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={formData.related_mode !== 'manual'}
                      className={`figma-glossary-related-mode-btn${formData.related_mode !== 'manual' ? ' active' : ''}`}
                      onClick={() => setRelatedMode('auto')}
                    >
                      <span>Gắn tự động</span>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={formData.related_mode === 'manual'}
                      className={`figma-glossary-related-mode-btn${formData.related_mode === 'manual' ? ' active' : ''}`}
                      onClick={() => setRelatedMode('manual')}
                    >
                      <span>Sửa tay</span>
                    </button>
                  </div>
                </div>

                {formData.related_mode !== 'manual' ? (
                  <>
                    <p className="figma-glossary-related-hint">
                      Tự gắn thuật ngữ cùng nhóm cha, tên chứa nhau hoặc định nghĩa nhắc tới nhau.
                      {formAutoRelated.length === 0 && ' Hiện chưa có thuật ngữ nào khớp.'}
                    </p>
                    {formAutoRelated.length > 0 && (
                      <div className="figma-glossary-related-list">
                        {formAutoRelated.map((t) => (
                          <span key={t.id} className="figma-glossary-related-chip is-static">
                            <span>{t.term}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <p className="figma-glossary-related-hint">
                      Chỉ hiện các thuật ngữ bạn chọn, theo đúng thứ tự dưới đây. Để trống = không hiện mục này.
                    </p>
                    {(formData.related_list || []).length > 0 && (
                      <div className="figma-glossary-related-list">
                        {formData.related_list.map((name, idx) => {
                          const found = glossariesByName.get(name.toLowerCase());
                          return (
                            <span
                              key={name}
                              className={`figma-glossary-related-chip is-static${found ? '' : ' is-missing'}`}
                              title={found ? '' : 'Không còn thuật ngữ tên này (sẽ không hiện)'}
                            >
                              <span>{name}</span>
                              <span className="figma-glossary-related-tools">
                                <button type="button" onClick={() => moveRelatedTerm(idx, -1)} disabled={idx === 0} title="Đưa lên trước" aria-label={`Đưa ${name} lên trước`}>◀</button>
                                <button type="button" onClick={() => moveRelatedTerm(idx, 1)} disabled={idx === formData.related_list.length - 1} title="Đưa xuống sau" aria-label={`Đưa ${name} xuống sau`}>▶</button>
                                <button type="button" onClick={() => removeRelatedTerm(name)} title="Bỏ khỏi danh sách" aria-label={`Bỏ ${name}`}>✕</button>
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    )}
                    <div className="figma-glossary-related-add">
                      <select
                        className="figma-glossary-input"
                        value=""
                        onChange={(e) => addRelatedTerm(e.target.value)}
                        aria-label="Thêm thuật ngữ vào danh sách"
                      >
                        <option value="">+ Thêm thuật ngữ...</option>
                        {relatedOptions.basic.length > 0 && (
                          <optgroup label="Cơ bản">
                            {relatedOptions.basic.map((g) => <option key={g.id} value={g.term}>{g.term}</option>)}
                          </optgroup>
                        )}
                        {relatedOptions.advanced.length > 0 && (
                          <optgroup label="Nâng cao">
                            {relatedOptions.advanced.map((g) => <option key={g.id} value={g.term}>{g.term}</option>)}
                          </optgroup>
                        )}
                      </select>
                      <button
                        type="button"
                        className="figma-glossary-related-reset-btn"
                        onClick={() => setFormData((prev) => ({ ...prev, related_list: formAutoRelated.map((g) => g.term) }))}
                        title="Thay danh sách bằng các gợi ý tự động hiện tại"
                      >
                        ↺ Lấy lại gợi ý tự động
                      </button>
                    </div>
                  </>
                )}
              </div>

              <div className="figma-glossary-field" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                <label className="figma-glossary-label" htmlFor="glossary-def-textarea">
                  Định nghĩa &amp; Hướng dẫn chi tiết (*)
                </label>
                <textarea
                  id="glossary-def-textarea"
                  className="figma-glossary-textarea"
                  value={formData.definition}
                  onChange={(e) => setFormData({ ...formData, definition: e.target.value })}
                  placeholder="Nhập định nghĩa, cách áp dụng trong game, lưu ý khi thi đấu..."
                  rows={8}
                  required
                />
              </div>

              <div className="figma-glossary-form-actions">
                <button type="button" className="figma-glossary-btn-cancel" onClick={handleCancelForm}>
                  Hủy
                </button>
                <button type="submit" className="figma-glossary-btn-save">
                  {isCreating ? 'Đăng' : 'Lưu'}
                </button>
              </div>
            </form>
          ) : (
            /* Chế độ xem chi tiết thuật ngữ */
            activeTerm && (
              <>
                <header className="figma-glossary-article-header">
                  <div className="figma-glossary-article-title-wrap">
                    {/* Breadcrumb phân cấp đa tầng khi đang xem thuật ngữ con/cháu */}
                    {activeAncestorChain.length > 0 && (
                      <nav className="figma-glossary-hierarchy-nav" aria-label="Đường dẫn phân cấp thuật ngữ">
                        {activeAncestorChain.map((anc, idx) => (
                          <span key={anc.id} className="figma-glossary-breadcrumb-segment">
                            <button
                              type="button"
                              className="figma-glossary-breadcrumb-item parent"
                              onClick={() => handleSelectCrossLink(anc)}
                              title={`Xem nhánh: ${anc.term}`}
                            >
                              <span className="figma-glossary-breadcrumb-icon">{idx === 0 ? '📁' : '📂'}</span>
                              {idx === 0 && (
                                <span className="figma-glossary-breadcrumb-parent-label">Nhóm:</span>
                              )}
                              <strong className="figma-glossary-breadcrumb-parent-name">{anc.term}</strong>
                            </button>
                            <span className="figma-glossary-breadcrumb-separator" aria-hidden="true">➔</span>
                          </span>
                        ))}
                        <span className="figma-glossary-breadcrumb-current" title="Thuật ngữ đang xem">
                          {activeTerm.term}
                        </span>
                      </nav>
                    )}

                    <h1 className="figma-glossary-article-title">{activeTerm.term}</h1>
                  </div>

                  {/* Thanh công cụ Admin */}
                  {isAuthenticated && (
                    <div className="figma-glossary-admin-actions">
                      <button
                        type="button"
                        className="figma-glossary-btn-add-child"
                        onClick={() => handleStartCreate(activeTerm.id)}
                        title={`Thêm nhánh con trực tiếp dưới "${activeTerm.term}"`}
                      >
                        + Nhánh con
                      </button>
                      <button
                        type="button"
                        className="figma-glossary-btn-edit"
                        onClick={handleStartEdit}
                        title="Chỉnh sửa thuật ngữ"
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        className="figma-glossary-btn-delete"
                        onClick={handleDeleteTerm}
                        title="Xóa thuật ngữ"
                      >
                        Xóa
                      </button>
                    </div>
                  )}
                </header>

                <div className="figma-glossary-body-scroll">
                  <div className={`figma-glossary-article-layout ${Boolean(activeTerm.video_url || activeImages.length > 0) ? 'has-media' : 'no-media'}`}>
                    {/* CỘT TRÁI: ĐỊNH NGHĨA & CÁC NHÁNH CON */}
                    <div className="figma-glossary-article-main">
                      {/* Nội dung định nghĩa tích hợp Term Cross-linking & Hover Tooltip */}
                      <div className="figma-glossary-body-text">
                        {parseDefinitionWithLinks(
                          activeTerm.definition,
                          glossaries,
                          activeTerm.id,
                          handleSelectCrossLink
                        )}
                      </div>

                      {/* Khối hiển thị các thuật ngữ con dạng Mini Cards Grid */}
                      {activeTermChildren.length > 0 && (
                        <div className="figma-glossary-children-box">
                          <div className="figma-glossary-children-header">
                            <div className="figma-glossary-children-title-wrap">
                              <h3 className="figma-glossary-media-title">
                                Thuật ngữ con ({activeTermChildren.length})
                              </h3>
                            </div>
                            <span className="figma-glossary-children-hint">Bấm vào thẻ để mở chi tiết &amp; nhánh sâu hơn</span>
                          </div>

                          <div className="figma-glossary-subterms-grid">
                            {activeTermChildren.map((child) => {
                              const childIsAdvanced = (child.level || 'basic').toLowerCase() === 'advanced';
                              const grandChildrenCount = directChildrenCountMap.get(child.id) || 0;
                              const excerpt = child.definition
                                ? child.definition.replace(/\s+/g, ' ').slice(0, 110) +
                                  (child.definition.length > 110 ? '...' : '')
                                : 'Chưa có định nghĩa chi tiết.';
                              return (
                                <button
                                  key={child.id}
                                  type="button"
                                  className="figma-glossary-subterm-mini-card"
                                  onClick={() => handleSelectCrossLink(child, true)}
                                  title={`Xem chi tiết thuật ngữ: ${child.term}`}
                                >
                                  <div className="figma-glossary-subterm-card-header">
                                    <div className="figma-glossary-subterm-card-title-wrap">
                                      <span className="figma-glossary-subterm-bullet">↳</span>
                                      <strong className="figma-glossary-subterm-card-title">{child.term}</strong>
                                    </div>
                                    <span className={`figma-glossary-badge-mini ${childIsAdvanced ? 'advanced' : 'basic'}`}>
                                      {childIsAdvanced ? 'Nâng cao' : 'Cơ bản'}
                                    </span>
                                  </div>
                                  <p className="figma-glossary-subterm-card-desc">{excerpt}</p>
                                  <div className="figma-glossary-subterm-card-footer">
                                    {grandChildrenCount > 0 && (
                                      <span className="figma-glossary-subterm-nested-badge">
                                        +{grandChildrenCount} thuật ngữ con
                                      </span>
                                    )}
                                    <span className="figma-glossary-subterm-card-link">Xem</span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Thuật ngữ liên quan */}
                      {relatedTerms.length > 0 && (
                        <div className="figma-glossary-related">
                          <h3 className="figma-glossary-related-title">Có thể bạn sẽ quan tâm</h3>
                          <div className="figma-glossary-related-list">
                            {relatedTerms.map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                className={`figma-glossary-related-chip${otherLevel(t) ? ' other-level' : ''}`}
                                onClick={() => handleSelectCrossLink(t, true)}
                                title={(t.definition || '').slice(0, 160)}
                              >
                                <span>{t.term}</span>
                                {otherLevel(t) && (
                                  <span className="figma-glossary-related-level">
                                    {isAdvanced ? 'Cơ bản' : 'Nâng cao'}
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* CỘT PHẢI: MEDIA MINH HỌA (Chỉ hiển thị khi thuật ngữ có Video hoặc Ảnh) */}
                    {(activeTerm.video_url || activeImages.length > 0) && (
                      <aside className="figma-glossary-article-aside">
                        <div className="figma-glossary-media-sidebar-box">
                          {/* Video minh họa (nếu có) */}
                          {activeTerm.video_url && (
                            <div className="figma-glossary-media-subgroup">
                              <div className="figma-glossary-media-header-compact">
                                <h4 className="figma-glossary-media-title" style={{ fontSize: '13px', margin: 0 }}>Video minh họa</h4>
                                <a
                                  href={activeTerm.video_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="figma-glossary-video-link"
                                  style={{ fontSize: '12px' }}
                                  title="Mở video trong tab mới"
                                >
                                  Mở ↗
                                </a>
                              </div>
                              {getYouTubeEmbedUrl(activeTerm.video_url) ? (
                                <div className="figma-glossary-video-embed-wrap">
                                  <iframe
                                    src={getYouTubeEmbedUrl(activeTerm.video_url)}
                                    title={`Video minh họa ${activeTerm.term}`}
                                    className="figma-glossary-video-iframe"
                                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                    allowFullScreen
                                  />
                                </div>
                              ) : isDirectVideoUrl(activeTerm.video_url) ? (
                                <div className="figma-glossary-video-embed-wrap">
                                  <video
                                    src={activeTerm.video_url}
                                    controls
                                    className="figma-glossary-video-tag"
                                    preload="metadata"
                                  />
                                </div>
                              ) : (
                                <div className="figma-glossary-video-fallback">
                                  <a
                                    href={activeTerm.video_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="figma-glossary-video-fallback-btn"
                                  >
                                    ▶ Xem video tại link
                                  </a>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Hình ảnh minh họa (nếu có) */}
                          {activeImages.length > 0 && (
                            <div className="figma-glossary-media-subgroup">
                              <div className="figma-glossary-media-header-compact">
                                <h4 className="figma-glossary-media-title" style={{ fontSize: '13px', margin: 0 }}>
                                  Hình ảnh {activeImages.length > 1 ? `(${selectedImageIdx + 1}/${activeImages.length})` : ''}
                                </h4>
                                <span style={{ fontSize: '11px', color: '#94a3b8' }}>Bấm để phóng to</span>
                              </div>

                              <div
                                className="figma-glossary-img-preview-box"
                                onClick={() =>
                                  setLightboxImage({
                                    url: activeImages[selectedImageIdx] || activeImages[0],
                                    caption: `${activeTerm.term}${activeImages.length > 1 ? ` (${selectedImageIdx + 1}/${activeImages.length})` : ''}`,
                                  })
                                }
                                title="Bấm để phóng to ảnh toàn màn hình"
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    setLightboxImage({
                                      url: activeImages[selectedImageIdx] || activeImages[0],
                                      caption: `${activeTerm.term}${activeImages.length > 1 ? ` (${selectedImageIdx + 1}/${activeImages.length})` : ''}`,
                                    });
                                  }
                                }}
                              >
                                <img
                                  src={activeImages[selectedImageIdx] || activeImages[0]}
                                  alt={`${activeTerm.term} minh họa`}
                                  className="figma-glossary-img-preview"
                                  loading="lazy"
                                />
                                <span className="figma-glossary-img-zoom-tag">🔍 Phóng to</span>
                              </div>

                              {/* Thumbnail strip nếu có nhiều ảnh */}
                              {activeImages.length > 1 && (
                                <div className="figma-glossary-thumbs-row">
                                  {activeImages.map((imgUrl, idx) => (
                                    <button
                                      key={idx}
                                      type="button"
                                      className={`figma-glossary-thumb-btn ${idx === selectedImageIdx ? 'active' : ''}`}
                                      onClick={() => setSelectedImageIdx(idx)}
                                      title={`Xem ảnh ${idx + 1}`}
                                      aria-label={`Xem ảnh ${idx + 1}`}
                                    >
                                      <img src={imgUrl} alt={`Thumb ${idx + 1}`} loading="lazy" />
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </aside>
                    )}
                  </div>
                </div>
              </>
            )
          )}
        </section>
      </section>

      {/* Lightbox Modal phóng to ảnh */}
      {lightboxImage && (
        <div
          className="figma-glossary-lightbox-backdrop"
          onClick={() => setLightboxImage(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Xem ảnh phóng to"
        >
          <div
            className="figma-glossary-lightbox-content"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="figma-glossary-lightbox-close"
              onClick={() => setLightboxImage(null)}
              aria-label="Đóng ảnh phóng to"
              title="Đóng (Esc)"
            >
              ✕
            </button>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.caption || 'Ảnh minh họa phóng to'}
              className="figma-glossary-lightbox-img"
            />
            {lightboxImage.caption && (
              <p className="figma-glossary-lightbox-caption">{lightboxImage.caption}</p>
            )}
          </div>
        </div>
      )}

      <GlossaryJsonImportModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onSuccess={() => fetchGlossaries()}
      />
    </main>
  );
}
