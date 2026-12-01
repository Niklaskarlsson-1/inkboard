import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ElementView } from '../canvas/ElementView.tsx';
import { getBounds, unionBounds } from '../model/geometry.ts';
import type { BoardElement } from '../model/types.ts';

export const EXPORT_BACKGROUND = '#14161b';
const PADDING = 32;

/**
 * The board (or a selection) as a standalone SVG document, drawn with the same
 * component as the canvas so the export looks exactly like the screen.
 */
export function toSvg(elements: BoardElement[], all: BoardElement[] = elements): string {
  const lookup = new Map(all.map((e) => [e.id, e]));
  const box = unionBounds(elements.map((e) => getBounds(e, lookup))) ?? { x: 0, y: 0, width: 0, height: 0 };
  const x = box.x - PADDING;
  const y = box.y - PADDING;
  const width = Math.ceil(box.width + PADDING * 2);
  const height = Math.ceil(box.height + PADDING * 2);
  const body = renderToStaticMarkup(
    h(
      'svg',
      { xmlns: 'http://www.w3.org/2000/svg', viewBox: `${x} ${y} ${width} ${height}`, width, height },
      h('rect', { x, y, width, height, fill: EXPORT_BACKGROUND }),
      ...elements.map((el) => h(ElementView, { key: el.id, element: el, all: lookup }))
    )
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n${body}`;
}

/** Renders the SVG onto a canvas at `scale`× for a sharp PNG. */
export async function toPng(elements: BoardElement[], all: BoardElement[] = elements, scale = 2): Promise<Blob> {
  const svg = toSvg(elements, all);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width * scale;
    canvas.height = img.height * scale;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the image.'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function download(data: Blob | string, filename: string, type = 'application/octet-stream') {
  const blob = typeof data === 'string' ? new Blob([data], { type }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Lets the user pick a file and returns its text, or null if they cancel. */
export function pickFile(accept: string): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      file.text().then(resolve, () => resolve(null));
    };
    input.click();
  });
}

export const timestamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
