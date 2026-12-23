import { describe, expect, it } from 'vitest';
import { createElement } from './factory.ts';
import {
  boundaryPoint,
  distanceToSegment,
  elementAt,
  hitTest,
  pointInShape,
  resizeBox,
  resolveEndpoints,
  simplify,
  textSize,
} from './geometry.ts';
import { deflateRawSync } from 'node:zlib';
import { decodeShare, encodeShare, loadSaved, parseBoard, save, toFile } from './serialize.ts';
import { BoardStore, DEFAULT_STYLE, HISTORY_LIMIT } from './store.ts';
import type { BoardElement, LinearElement, ShapeElement } from './types.ts';

const shape = (type: ShapeElement['type'], x: number, y: number, w: number, h: number, id = `${type}-${x}`): ShapeElement => ({
  ...(createElement(type, { x, y }, DEFAULT_STYLE) as ShapeElement),
  id,
  width: w,
  height: h,
});

const arrow = (from: [number, number], to: [number, number], start: string | null = null, end: string | null = null): LinearElement => ({
  ...(createElement('arrow', { x: from[0], y: from[1] }, DEFAULT_STYLE) as LinearElement),
  id: 'arrow',
  points: [
    { x: from[0], y: from[1] },
    { x: to[0], y: to[1] },
  ],
  startBinding: start,
  endBinding: end,
});

describe('geometry', () => {
  it('knows when a point is inside each shape type', () => {
    const r = shape('rectangle', 0, 0, 100, 50);
    const e = shape('ellipse', 0, 0, 100, 50);
    const d = shape('diamond', 0, 0, 100, 50);
    // A corner is inside a rectangle but outside an ellipse and a diamond.
    expect(pointInShape(r, { x: 5, y: 5 })).toBe(true);
    expect(pointInShape(e, { x: 5, y: 5 })).toBe(false);
    expect(pointInShape(d, { x: 5, y: 5 })).toBe(false);
    expect(pointInShape(d, { x: 50, y: 25 })).toBe(true);
  });

  it('measures distance to a segment, including past its ends', () => {
    expect(distanceToSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(3);
    expect(distanceToSegment({ x: 13, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5);
  });

  it('hits a line only near it, with the stroke width counted in', () => {
    const line = arrow([0, 0], [100, 0]);
    expect(hitTest(line, { x: 50, y: 4 }, 3)).toBe(true);
    expect(hitTest(line, { x: 50, y: 10 }, 3)).toBe(false);
  });

  it('picks the topmost element under a point', () => {
    const bottom = shape('rectangle', 0, 0, 100, 100, 'bottom');
    const top = shape('rectangle', 50, 50, 100, 100, 'top');
    expect(elementAt([bottom, top], { x: 75, y: 75 }, 0)?.id).toBe('top');
    expect(elementAt([bottom, top], { x: 10, y: 10 }, 0)?.id).toBe('bottom');
    expect(elementAt([bottom, top], { x: 500, y: 500 }, 0)).toBeNull();
  });

  it('finds where a line from the centre leaves each shape', () => {
    const r = shape('rectangle', 0, 0, 100, 50);
    expect(boundaryPoint(r, { x: 200, y: 25 })).toEqual({ x: 100, y: 25 });
    const e = shape('ellipse', 0, 0, 100, 100);
    const p = boundaryPoint(e, { x: 100, y: 100 });
    expect(Math.hypot(p.x - 50, p.y - 50)).toBeCloseTo(50);
    const d = shape('diamond', 0, 0, 100, 100);
    expect(boundaryPoint(d, { x: 50, y: -100 })).toEqual({ x: 50, y: 0 });
  });

  it('routes a bound arrow from edge to edge with a small gap', () => {
    const a = shape('rectangle', 0, 0, 100, 100, 'a');
    const b = shape('rectangle', 300, 0, 100, 100, 'b');
    const link = arrow([50, 50], [350, 50], 'a', 'b');
    const [start, end] = resolveEndpoints(link, new Map<string, BoardElement>([[a.id, a], [b.id, b], [link.id, link]]));
    expect(start).toEqual({ x: 106, y: 50 });
    expect(end).toEqual({ x: 294, y: 50 });
  });

  it('resizes from any handle, flips past the opposite edge and can keep proportions', () => {
    const box = { x: 0, y: 0, width: 100, height: 50 };
    expect(resizeBox(box, 'se', { x: 200, y: 80 })).toEqual({ x: 0, y: 0, width: 200, height: 80 });
    expect(resizeBox(box, 'e', { x: -20, y: 999 })).toEqual({ x: -20, y: 0, width: 20, height: 50 });
    expect(resizeBox(box, 'se', { x: 300, y: 60 }, true)).toEqual({ x: 0, y: 0, width: 300, height: 150 });
  });

  it('simplifies a freehand stroke without losing its shape', () => {
    const straight = Array.from({ length: 50 }, (_, i) => ({ x: i, y: 0.1 * Math.sin(i) }));
    expect(simplify(straight, 1)).toHaveLength(2);
    const corner = [...Array.from({ length: 10 }, (_, i) => ({ x: i * 10, y: 0 })), ...Array.from({ length: 10 }, (_, i) => ({ x: 90, y: i * 10 }))];
    expect(simplify(corner, 1)).toEqual([{ x: 0, y: 0 }, { x: 90, y: 0 }, { x: 90, y: 90 }]);
  });

  it('estimates text size from the longest line', () => {
    expect(textSize('ab\nabcd', 10)).toEqual({ width: 4 * 10 * 0.58, height: 2 * 10 * 1.25 });
  });
});

describe('store and history', () => {
  it('undoes and redoes element changes', () => {
    const store = new BoardStore();
    const r = shape('rectangle', 0, 0, 10, 10);
    store.add(r);
    store.moveSelected(5, 5);
    expect(store.getState().elements[0]).toMatchObject({ x: 5, y: 5 });

    store.undo();
    expect(store.getState().elements[0]).toMatchObject({ x: 0, y: 0 });
    store.undo();
    expect(store.getState().elements).toHaveLength(0);
    store.redo();
    store.redo();
    expect(store.getState().elements[0]).toMatchObject({ x: 5, y: 5 });
  });

  it('turns a whole drag into a single undo step', () => {
    const store = new BoardStore();
    store.add(shape('rectangle', 0, 0, 10, 10));
    store.begin();
    for (let i = 0; i < 30; i++) store.moveSelected(1, 0);
    store.end();
    expect(store.getState().elements[0]).toMatchObject({ x: 30 });
    store.undo();
    expect(store.getState().elements[0]).toMatchObject({ x: 0 });
  });

  it('restores the board when a gesture is cancelled (Escape)', () => {
    const store = new BoardStore();
    store.add(shape('rectangle', 0, 0, 10, 10));
    store.begin();
    store.moveSelected(50, 50);
    store.cancel();
    expect(store.getState().elements[0]).toMatchObject({ x: 0, y: 0 });
    expect(store.canRedo).toBe(false);
  });

  it('clears the redo stack after a new change and caps history length', () => {
    const store = new BoardStore();
    store.add(shape('rectangle', 0, 0, 10, 10));
    store.undo();
    store.add(shape('ellipse', 0, 0, 10, 10));
    expect(store.canRedo).toBe(false);
    for (let i = 0; i < HISTORY_LIMIT + 20; i++) store.moveSelected(1, 0);
    let steps = 0;
    while (store.canUndo) {
      store.undo();
      steps++;
    }
    expect(steps).toBe(HISTORY_LIMIT);
  });

  it('keeps arrows where they were when the shape they point at is deleted', () => {
    const store = new BoardStore();
    const target = shape('rectangle', 300, 0, 100, 100, 'target');
    store.add(target);
    store.add(arrow([0, 50], [350, 50], null, 'target'), false);
    store.select(['target']);
    store.deleteSelected();
    const [left] = store.getState().elements as LinearElement[];
    expect(left.endBinding).toBeNull();
    expect(left.points[1]).toEqual({ x: 294, y: 50 });
  });

  it('duplicates with new ids and keeps links between copied elements', () => {
    const store = new BoardStore();
    store.add(shape('rectangle', 0, 0, 50, 50, 'a'));
    store.add(shape('rectangle', 200, 0, 50, 50, 'b'));
    store.add(arrow([25, 25], [225, 25], 'a', 'b'));
    store.selectAll();
    store.duplicateSelected();
    const copies = store.selected();
    expect(copies).toHaveLength(3);
    const copiedArrow = copies.find((e) => e.type === 'arrow') as LinearElement;
    const copiedIds = copies.map((e) => e.id);
    expect(copiedIds).not.toContain('a');
    expect(copiedIds).toContain(copiedArrow.startBinding);
    expect(copiedIds).toContain(copiedArrow.endBinding);
  });

  it('changes drawing order', () => {
    const store = new BoardStore();
    for (const id of ['a', 'b', 'c']) store.add(shape('rectangle', 0, 0, 10, 10, id));
    store.select(['a']);
    store.reorder('forward');
    expect(store.getState().elements.map((e) => e.id)).toEqual(['b', 'a', 'c']);
    store.reorder('front');
    expect(store.getState().elements.map((e) => e.id)).toEqual(['b', 'c', 'a']);
    store.reorder('back');
    expect(store.getState().elements.map((e) => e.id)).toEqual(['a', 'b', 'c']);
  });

  it('applies style changes to the selection and to new elements', () => {
    const store = new BoardStore();
    store.add(shape('rectangle', 0, 0, 10, 10));
    store.setStyle({ stroke: '#ff8a65' });
    expect(store.getState().elements[0].stroke).toBe('#ff8a65');
    expect(store.getState().style.stroke).toBe('#ff8a65');
  });
});

describe('saving and sharing', () => {
  const board: BoardElement[] = [shape('rectangle', 10.123, 20, 100, 50, 'a'), arrow([0, 0], [100, 100], 'a', null)];

  it('round-trips a board through a share link', async () => {
    const link = await encodeShare(board);
    expect(link.startsWith('#board=')).toBe(true);
    const back = await decodeShare(link);
    expect(back).toHaveLength(2);
    expect(back[0]).toMatchObject({ id: 'a', x: 10.1 });
  });

  it('keeps share links short by compressing them', async () => {
    const many = Array.from({ length: 50 }, (_, i) => shape('rectangle', i * 10, 0, 50, 50, `r${i}`));
    const link = await encodeShare(many);
    expect(link.length).toBeLessThan(JSON.stringify(toFile(many)).length / 3);
  });

  it('rejects broken links and foreign files with a readable message', async () => {
    await expect(decodeShare('#board=not-really-a-board')).rejects.toThrow('The link is broken or incomplete.');
    expect(() => parseBoard({ hello: 'world' })).toThrow('This is not an Inkboard file.');
    expect(() => parseBoard({ type: 'inkboard', version: 1, elements: [{ type: 'rectangle' }] })).toThrow('damaged');
    expect(() => parseBoard({ type: 'inkboard', version: 99, elements: [] })).toThrow('newer version');
  });

  it('stops unpacking a link that expands to an enormous board', async () => {
    const bomb = deflateRawSync(Buffer.alloc(50_000_000, 32)).toString('base64url');
    await expect(decodeShare(`#board=${bomb}`)).rejects.toThrow('too big');
  });

  it('refuses colours that are not plain colour values', () => {
    const evil = { ...board[0], fill: 'url(javascript:alert(1))' };
    expect(() => parseBoard(toFile([evil]))).toThrow('damaged');
  });

  it('drops arrow links to elements that are missing from the file', () => {
    const [onlyArrow] = parseBoard(toFile([board[1]])) as LinearElement[];
    expect(onlyArrow.startBinding).toBeNull();
  });

  it('autosaves to storage and ignores damaged saves', () => {
    const storage = new Map<string, string>();
    const fake = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v) } as Storage;
    save(board, fake);
    expect(loadSaved(fake)).toHaveLength(2);
    storage.set('inkboard:board', '{nope');
    expect(loadSaved(fake)).toBeNull();
  });
});
