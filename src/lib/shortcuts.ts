import { useEffect } from 'react';
import { parseBoard, toFile } from '../model/serialize.ts';
import type { BoardStore } from '../model/store.ts';
import { isShape, type BoardElement, type Tool } from '../model/types.ts';
import type { Actions, Notify } from './actions.ts';

const TOOL_KEYS: Record<string, Tool> = { v: 'select', h: 'hand', r: 'rectangle', o: 'ellipse', d: 'diamond', a: 'arrow', l: 'line', p: 'pen', t: 'text' };

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

/**
 * Global keyboard shortcuts plus copy, cut and paste. Copied elements go to the
 * system clipboard as Inkboard JSON, so they can be pasted into another tab.
 */
export function useShortcuts(store: BoardStore, actions: Actions, notify: Notify, openHelp: () => void, setSpace: (held: boolean) => void) {
  useEffect(() => {
    let internalClipboard: BoardElement[] = [];
    let pasteCount = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const state = store.getState();

      if (e.key === ' ' && !e.repeat) {
        setSpace(true);
        e.preventDefault();
        return;
      }

      if (mod) {
        const handlers: Record<string, () => void> = {
          z: () => (e.shiftKey ? store.redo() : store.undo()),
          y: () => store.redo(),
          d: () => store.duplicateSelected(),
          a: () => store.selectAll(),
          s: () => actions.saveFile(),
          o: () => void actions.openFile(),
          e: () => e.shiftKey && void actions.exportPng(),
          '0': () => actions.zoomReset(),
          '[': () => store.reorder('back'),
          ']': () => store.reorder('front'),
          '=': () => actions.zoomIn(),
          '+': () => actions.zoomIn(),
          '-': () => actions.zoomOut(),
        };
        if (handlers[key]) {
          e.preventDefault();
          handlers[key]();
        }
        return;
      }

      if (e.key === 'Escape') {
        if (store.inGesture) store.cancel();
        else if (state.selectedIds.length) store.select([]);
        store.set({ tool: 'select' });
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        store.deleteSelected();
        return;
      }
      if (e.key === 'Enter' && state.selectedIds.length === 1) {
        const el = state.elements.find((x) => x.id === state.selectedIds[0]);
        if (el && (isShape(el) || el.type === 'text')) {
          e.preventDefault();
          store.set({ editingId: el.id });
        }
        return;
      }
      if (e.key.startsWith('Arrow') && state.selectedIds.length) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        store.moveSelected(dx, dy);
        return;
      }
      if (e.key === '!' || (e.shiftKey && e.code === 'Digit1')) return actions.zoomToFit();
      // '?' sits on different keys depending on the keyboard layout, so match the character or Shift + the slash key.
      if (e.key === '?' || (e.shiftKey && e.code === 'Slash')) return openHelp();
      if (e.key === '[') return store.reorder('backward');
      if (e.key === ']') return store.reorder('forward');
      if (e.key === '+' || e.key === '=') return actions.zoomIn();
      if (e.key === '-') return actions.zoomOut();
      if (key === 'g') {
        store.set({ snapToGrid: !state.snapToGrid });
        return notify(state.snapToGrid ? 'Snap to grid off.' : 'Snap to grid on.');
      }
      if (TOOL_KEYS[key] && !e.altKey) store.set({ tool: TOOL_KEYS[key], editingId: null });
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ') setSpace(false);
    };

    const onCopy = (e: ClipboardEvent) => {
      if (isTyping(e.target)) return;
      const selected = store.selected();
      if (!selected.length) return;
      internalClipboard = selected;
      pasteCount = 0;
      e.clipboardData?.setData('text/plain', JSON.stringify(toFile(selected)));
      e.preventDefault();
      notify(`Copied ${selected.length} element${selected.length > 1 ? 's' : ''}.`);
    };

    const onCut = (e: ClipboardEvent) => {
      if (isTyping(e.target)) return;
      onCopy(e);
      store.deleteSelected();
    };

    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target)) return;
      let source = internalClipboard;
      const text = e.clipboardData?.getData('text/plain');
      if (text) {
        try {
          source = parseBoard(JSON.parse(text));
        } catch {
          // Not Inkboard data: paste it as a text element in the middle of the view.
          e.preventDefault();
          const v = store.getState().viewport;
          const el: BoardElement = {
            id: crypto.randomUUID(),
            type: 'text',
            x: (innerWidth / 2 - v.x) / v.zoom,
            y: (innerHeight / 2 - v.y) / v.zoom,
            text: text.slice(0, 2000),
            ...store.getState().style,
          };
          store.insert([el]);
          return;
        }
      }
      if (!source.length) return;
      e.preventDefault();
      pasteCount++;
      store.insert(store.cloneElements(source, 24 * pasteCount));
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCut);
    document.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCut);
      document.removeEventListener('paste', onPaste);
    };
  }, [store, actions, notify, openHelp, setSpace]);
}
