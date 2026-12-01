import { getBounds, unionBounds } from '../model/geometry.ts';
import { encodeShare, parseBoard, toFile } from '../model/serialize.ts';
import type { BoardStore } from '../model/store.ts';
import { download, pickFile, timestamp, toPng, toSvg } from './export.ts';
import { clampZoom, fitBox, zoomAt } from './viewport.ts';

export type Notify = (message: string) => void;

/** Everything the menu and the keyboard shortcuts can do, in one place. */
export function createActions(
  store: BoardStore,
  notify: Notify,
  screen: () => { width: number; height: number },
  onShare: (url: string) => void = () => {}
) {
  const exportTargets = () => {
    const { elements } = store.getState();
    const selected = store.selected();
    return { items: selected.length ? selected : elements, all: elements, scope: selected.length ? 'selection' : 'board' };
  };

  const zoomBy = (factor: number) => {
    const v = store.getState().viewport;
    const { width, height } = screen();
    store.set({ viewport: zoomAt(v, { x: width / 2, y: height / 2 }, clampZoom(v.zoom * factor)) });
  };

  return {
    undo: () => store.undo(),
    redo: () => store.redo(),

    zoomIn: () => zoomBy(1.25),
    zoomOut: () => zoomBy(1 / 1.25),
    zoomReset: () => {
      const v = store.getState().viewport;
      const { width, height } = screen();
      store.set({ viewport: zoomAt(v, { x: width / 2, y: height / 2 }, 1) });
    },
    zoomToFit: () => {
      const { elements } = store.getState();
      const all = new Map(elements.map((e) => [e.id, e]));
      const box = unionBounds(elements.map((e) => getBounds(e, all)));
      const { width, height } = screen();
      store.set({ viewport: box ? fitBox(box, width, height) : { x: 0, y: 0, zoom: 1 } });
    },

    newBoard: () => {
      if (store.getState().elements.length === 0) return;
      store.load([]);
      notify('Board cleared. Press Ctrl+Z to bring it back.');
    },

    saveFile: () => {
      download(JSON.stringify(toFile(store.getState().elements), null, 2), `inkboard-${timestamp()}.inkboard.json`, 'application/json');
      notify('Board saved to a file.');
    },

    openFile: async () => {
      const text = await pickFile('.json,.inkboard.json,application/json');
      if (text === null) return;
      try {
        store.load(parseBoard(JSON.parse(text)));
        notify('Board opened.');
      } catch (err) {
        notify(err instanceof SyntaxError ? 'That file is not valid JSON.' : (err as Error).message);
      }
    },

    exportSvg: () => {
      const { items, all, scope } = exportTargets();
      if (!items.length) return notify('Nothing to export yet.');
      download(toSvg(items, all), `inkboard-${timestamp()}.svg`, 'image/svg+xml');
      notify(`Exported the ${scope} as SVG.`);
    },

    exportPng: async () => {
      const { items, all, scope } = exportTargets();
      if (!items.length) return notify('Nothing to export yet.');
      try {
        download(await toPng(items, all), `inkboard-${timestamp()}.png`);
        notify(`Exported the ${scope} as PNG.`);
      } catch {
        notify('Could not create the image.');
      }
    },

    /** Builds a link that contains the whole board and opens the share dialog with it. */
    share: async () => {
      const { elements } = store.getState();
      if (!elements.length) return notify('Draw something first, then share it.');
      onShare(`${location.origin}${location.pathname}${await encodeShare(elements)}`);
    },
  };
}

export type Actions = ReturnType<typeof createActions>;
