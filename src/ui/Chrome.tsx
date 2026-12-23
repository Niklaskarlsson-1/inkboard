import { useEffect, useRef, useState } from 'react';
import { useBoardState, useStore } from '../model/context.tsx';
import type { Actions } from '../lib/actions.ts';
import { Icons } from './icons.tsx';

/** Top-left: menu with file actions, plus undo and redo. */
export function TopBar({ actions, onHelp }: { actions: Actions; onHelp: () => void }) {
  const store = useStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // Re-render when history changes so undo/redo enable and disable correctly.
  useBoardState((s) => s.elements);
  const snap = useBoardState((s) => s.snapToGrid);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const item = (label: string, shortcut: string, run: () => void) => (
    <button
      role="menuitem"
      onClick={() => {
        setOpen(false);
        run();
      }}
    >
      <span>{label}</span>
      {shortcut && <kbd>{shortcut}</kbd>}
    </button>
  );

  return (
    <div className="topbar" ref={ref}>
      <div className="brand" aria-hidden>
        <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={22} height={22} />
        Inkboard
      </div>
      <button className="icon-btn" aria-haspopup="menu" aria-expanded={open} aria-label="Menu" onClick={() => setOpen((o) => !o)}>
        {Icons.menu}
      </button>
      {open && (
        <div className="menu" role="menu" aria-label="Menu">
          {item('Open…', 'Ctrl+O', actions.openFile)}
          {item('Save to file', 'Ctrl+S', actions.saveFile)}
          <hr />
          {item('Export PNG', 'Ctrl+Shift+E', actions.exportPng)}
          {item('Export SVG', '', actions.exportSvg)}
          {item('Copy share link', '', actions.share)}
          <hr />
          {item('Zoom to fit', 'Shift+1', actions.zoomToFit)}
          {item(snap ? 'Snap to grid: on' : 'Snap to grid: off', 'G', () => store.set({ snapToGrid: !snap }))}
          {item('Keyboard shortcuts', '?', onHelp)}
          <hr />
          {item('New board', '', actions.newBoard)}
        </div>
      )}
      <span className="toolbar-sep" aria-hidden />
      <button className="icon-btn" aria-label="Undo (Ctrl+Z)" title="Undo — Ctrl+Z" disabled={!store.canUndo} onClick={actions.undo}>
        {Icons.undo}
      </button>
      <button className="icon-btn" aria-label="Redo (Ctrl+Shift+Z)" title="Redo — Ctrl+Shift+Z" disabled={!store.canRedo} onClick={actions.redo}>
        {Icons.redo}
      </button>
    </div>
  );
}

/** Top-right: share and help. */
export function ShareBar({ actions, onHelp }: { actions: Actions; onHelp: () => void }) {
  return (
    <div className="sharebar">
      <button className="icon-btn" aria-label="Keyboard shortcuts (?)" title="Keyboard shortcuts — ?" onClick={onHelp}>
        {Icons.help}
      </button>
      <button className="share-btn" onClick={actions.share}>
        {Icons.share} Share
      </button>
    </div>
  );
}

/** Bottom-left: zoom out, current zoom (click to reset), zoom in, fit. */
export function ZoomControls({ actions }: { actions: Actions }) {
  const zoom = useBoardState((s) => s.viewport.zoom);
  const snap = useBoardState((s) => s.snapToGrid);
  const store = useStore();
  return (
    <div className="zoombar" role="group" aria-label="Zoom">
      <button className="icon-btn" aria-label="Zoom out (−)" onClick={actions.zoomOut}>
        −
      </button>
      <button className="zoom-value" aria-label={`Zoom ${Math.round(zoom * 100)}%, reset to 100%`} title="Reset zoom — Ctrl+0" onClick={actions.zoomReset}>
        {Math.round(zoom * 100)}%
      </button>
      <button className="icon-btn" aria-label="Zoom in (+)" onClick={actions.zoomIn}>
        +
      </button>
      <button className="fit-btn" onClick={actions.zoomToFit} title="Zoom to fit — Shift+1">
        Fit
      </button>
      <button className="icon-btn" aria-pressed={snap} aria-label="Snap to grid (G)" title="Snap to grid — G" onClick={() => store.set({ snapToGrid: !snap })}>
        {Icons.grid}
      </button>
    </div>
  );
}

export const SHORTCUTS: [string, string][] = [
  ['V / H', 'Select / pan'],
  ['R O D', 'Rectangle, ellipse, diamond'],
  ['A L P T', 'Arrow, line, pen, text'],
  ['Space + drag', 'Pan the board'],
  ['Ctrl + scroll / pinch', 'Zoom'],
  ['Two fingers', 'Pan and zoom on a touch screen'],
  ['Shift while drawing', 'Square, circle, keep proportions'],
  ['Double-click', 'Add text or edit a label'],
  ['Enter', 'Edit the selected shape’s label'],
  ['Ctrl+Z / Ctrl+Shift+Z', 'Undo / redo'],
  ['Ctrl+C / X / V', 'Copy, cut, paste'],
  ['Ctrl+D', 'Duplicate'],
  ['Ctrl+A', 'Select all'],
  ['Arrow keys', 'Nudge (Shift: 10 px)'],
  ['[ ]  /  Ctrl+[ ]', 'Backward / forward, to back / front'],
  ['Delete', 'Delete selection'],
  ['+ / − / Ctrl+0', 'Zoom in, out, reset'],
  ['Shift+1', 'Zoom to fit'],
  ['G', 'Snap to grid'],
  ['Escape', 'Cancel or deselect'],
];

export function HelpDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal?.();
    if (!open && d.open) d.close?.();
  }, [open]);

  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-labelledby="help-title">
      <div className="dialog-head">
        <h2 id="help-title">Keyboard shortcuts</h2>
        <button className="icon-btn" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <table className="shortcuts">
        <tbody>
          {SHORTCUTS.map(([keys, what]) => (
            <tr key={keys}>
              <th scope="row">
                <kbd>{keys}</kbd>
              </th>
              <td>{what}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">On a Mac, use ⌘ instead of Ctrl.</p>
    </dialog>
  );
}

/**
 * Shows a share link with a copy button. The board lives in the link itself
 * (after the #), so nothing is uploaded and the drawing stays private.
 */
export function ShareDialog({ url, onClose }: { url: string | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (url && !d.open) {
      setCopied(false);
      d.showModal?.();
      input.current?.select();
    }
    if (!url && d.open) d.close?.();
  }, [url]);

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Clipboard blocked: select the text so Ctrl+C works.
      input.current?.select();
    }
  }

  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-labelledby="share-title">
      <div className="dialog-head">
        <h2 id="share-title">Share this board</h2>
        <button className="icon-btn" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <p className="muted small">
        Anyone with the link gets their own copy of the board as it looks right now. The drawing is stored in the link itself, so nothing is uploaded.
      </p>
      <div className="share-row">
        <input ref={input} readOnly value={url ?? ''} aria-label="Share link" onFocus={(e) => e.target.select()} />
        <button className="share-btn" onClick={copy}>
          {copied ? 'Copied ✓' : 'Copy link'}
        </button>
      </div>
      <p className="muted small" role="status">
        {url ? `${url.length.toLocaleString('en-US')} characters` : ''}
      </p>
    </dialog>
  );
}

/** A short message at the bottom that screen readers also announce. */
export function Toast({ message }: { message: string | null }) {
  return (
    <div className={`toast${message ? ' show' : ''}`} role="status" aria-live="polite">
      {message}
    </div>
  );
}
