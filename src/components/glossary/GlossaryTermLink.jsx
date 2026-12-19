import { splitGlossaryText } from '../../utils/glossaryLinks';
import './GlossaryTermLink.css';

// Chữ gạch chân, bấm để mở thuật ngữ trong Glossary (giữ nguyên màu/cỡ chữ của chỗ đặt nó)
export function GlossaryTermLink({ term, onOpen, children }) {
  if (!term || !onOpen) return children;
  return (
    <button
      type="button"
      className="glossary-term-link"
      onClick={(e) => {
        e.stopPropagation();
        onOpen(term);
      }}
      title={`Xem "${term.term}" trong Glossary`}
    >
      {children}
    </button>
  );
}

// Câu mô tả: các thuật ngữ có trong Glossary thành link (mỗi thuật ngữ link lần đầu)
export function GlossaryText({ text, index, onOpen }) {
  if (!onOpen) return text;
  return splitGlossaryText(text, index).map((p, i) =>
    p.term ? (
      <GlossaryTermLink key={i} term={p.term} onOpen={onOpen}>
        {p.text}
      </GlossaryTermLink>
    ) : (
      p.text
    )
  );
}
