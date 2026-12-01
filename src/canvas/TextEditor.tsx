import { useEffect, useRef, useState } from 'react';
import { useStore } from '../model/context.tsx';
import { LINE_HEIGHT } from '../model/geometry.ts';
import { isShape, type BoardElement, type Viewport } from '../model/types.ts';
import { toScreen } from '../lib/viewport.ts';
import { FONT_FAMILY } from './ElementView.tsx';

/**
 * A textarea placed over the element being edited, scaled with the zoom.
 * Enter adds a line; Escape, Ctrl/⌘+Enter or clicking elsewhere saves.
 * Text that ends up empty is removed.
 */
export function TextEditor({ element, viewport }: { element: BoardElement; viewport: Viewport }) {
  const store = useStore();
  const initial = isShape(element) ? element.label : element.type === 'text' ? element.text : '';
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.select();
  }, []);

  function commit() {
    if (done.current) return;
    done.current = true;
    const text = value.replace(/\s+$/, '');
    if (element.type === 'text' && !text) {
      // An empty new text box leaves no trace; an emptied existing one is deleted.
      if (store.inGesture) store.cancel();
      else {
        store.select([element.id]);
        store.deleteSelected();
      }
    } else if (text !== initial) {
      store.update([element.id], (el) => (isShape(el) ? { ...el, label: text } : el.type === 'text' ? { ...el, text } : el));
      store.end();
    } else {
      store.end();
    }
    store.set({ editingId: null, tool: store.getState().toolLocked ? store.getState().tool : 'select' });
  }

  const z = viewport.zoom;
  const fontSize = element.fontSize * z;
  const lines = Math.max(1, value.split('\n').length);
  const style: React.CSSProperties = {
    fontSize,
    fontFamily: FONT_FAMILY,
    lineHeight: LINE_HEIGHT,
    color: element.stroke,
    height: lines * fontSize * LINE_HEIGHT + 4,
  };

  if (isShape(element)) {
    const c = toScreen({ x: element.x + element.width / 2, y: element.y + element.height / 2 }, viewport);
    const width = Math.max(element.width * z - 16, 80);
    Object.assign(style, { left: c.x - width / 2, top: c.y - (lines * fontSize * LINE_HEIGHT) / 2, width, textAlign: 'center' });
  } else if (element.type === 'text') {
    const p = toScreen({ x: element.x, y: element.y }, viewport);
    const longest = Math.max(4, ...value.split('\n').map((l) => l.length));
    Object.assign(style, { left: p.x, top: p.y, width: longest * fontSize * 0.62 + 24 });
  }

  return (
    <textarea
      ref={ref}
      className="text-editor"
      style={style}
      value={value}
      aria-label={isShape(element) ? 'Shape label' : 'Text'}
      spellCheck={false}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
          e.preventDefault();
          commit();
        }
      }}
    />
  );
}
