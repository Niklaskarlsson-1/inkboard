import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from './canvas/Canvas.tsx';
import { createActions } from './lib/actions.ts';
import { useShortcuts } from './lib/shortcuts.ts';
import { StoreProvider } from './model/context.tsx';
import { decodeShare, loadSaved, save, SHARE_PREFIX } from './model/serialize.ts';
import { BoardStore, useBoard } from './model/store.ts';
import { HelpDialog, ShareBar, ShareDialog, Toast, TopBar, ZoomControls } from './ui/Chrome.tsx';
import { StylePanel } from './ui/StylePanel.tsx';
import { Toolbar } from './ui/Toolbar.tsx';

export function App({ store: given }: { store?: BoardStore }) {
  const store = useMemo(() => given ?? new BoardStore(), [given]);
  const [toast, setToast] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const toastTimer = useRef<number>();

  const notify = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3500);
  }, []);
  const openHelp = useCallback(() => setHelp(true), []);
  const actions = useMemo(() => createActions(store, notify, () => ({ width: innerWidth, height: innerHeight }), setShareUrl), [store, notify]);

  useShortcuts(store, actions, notify, openHelp, setSpaceHeld);

  // Open a shared board from the link, otherwise restore the autosaved one. A link pasted
  // into a tab where Inkboard is already open only changes the #, so listen for that too.
  useEffect(() => {
    let cancelled = false;
    const openShared = async () => {
      if (!location.hash.startsWith(SHARE_PREFIX)) return false;
      try {
        const elements = await decodeShare(location.hash);
        if (cancelled) return true;
        // Undoable, so whatever was on the board before is one Ctrl+Z away.
        store.load(elements);
        actions.zoomToFit();
        notify('Opened a shared board. Press Ctrl+Z to go back to your own.');
      } catch (err) {
        notify((err as Error).message);
      }
      history.replaceState(null, '', location.pathname + location.search);
      return true;
    };
    (async () => {
      if (given) {
        await openShared();
        return;
      }
      const saved = loadSaved();
      if (saved?.length && !cancelled) {
        store.set({ elements: saved });
        actions.zoomToFit();
      }
      await openShared();
    })();
    const onHashChange = () => void openShared();
    window.addEventListener('hashchange', onHashChange);
    return () => {
      cancelled = true;
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [store, actions, notify, given]);

  // Autosave shortly after the board stops changing.
  const elements = useBoard(store, (s) => s.elements);
  useEffect(() => {
    const t = window.setTimeout(() => save(elements), 300);
    return () => window.clearTimeout(t);
  }, [elements]);

  return (
    <StoreProvider store={store}>
      <div className="app">
        <Canvas spaceHeld={spaceHeld} />
        {elements.length === 0 && (
          <div className="empty-hint" aria-hidden>
            <p>Pick a tool and draw, or press <kbd>R</kbd> for a rectangle.</p>
            <p className="muted">Double-click anywhere to write. Press <kbd>?</kbd> for all shortcuts.</p>
          </div>
        )}
        <TopBar actions={actions} onHelp={openHelp} />
        <Toolbar />
        <ShareBar actions={actions} onHelp={openHelp} />
        <StylePanel />
        <ZoomControls actions={actions} />
        <HelpDialog open={help} onClose={() => setHelp(false)} />
        <ShareDialog url={shareUrl} onClose={() => setShareUrl(null)} />
        <Toast message={toast} />
      </div>
    </StoreProvider>
  );
}
