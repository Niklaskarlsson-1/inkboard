import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './App.tsx';
import { resolveEndpoints } from './model/geometry.ts';
import { encodeShare } from './model/serialize.ts';
import { BoardStore } from './model/store.ts';
import type { BoardElement, LinearElement, ShapeElement } from './model/types.ts';

// In jsdom the canvas sits at (0, 0) with zoom 1, so screen and board coordinates are the same.
function setup() {
  const store = new BoardStore();
  render(<App store={store} />);
  const canvas = screen.getByTestId('canvas');
  const drag = (from: [number, number], to: [number, number], opts: { shiftKey?: boolean } = {}) => {
    fireEvent.pointerDown(canvas, { clientX: from[0], clientY: from[1], button: 0, pointerId: 1, ...opts });
    fireEvent.pointerMove(canvas, { clientX: (from[0] + to[0]) / 2, clientY: (from[1] + to[1]) / 2, pointerId: 1, ...opts });
    fireEvent.pointerMove(canvas, { clientX: to[0], clientY: to[1], pointerId: 1, ...opts });
    fireEvent.pointerUp(canvas, { clientX: to[0], clientY: to[1], pointerId: 1 });
  };
  const key = (k: string, opts: KeyboardEventInit = {}) => act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: k, ...opts })));
  const els = () => store.getState().elements;
  return { store, canvas, drag, key, els };
}

beforeEach(() => localStorage.clear());

describe('drawing', () => {
  it('draws a rectangle by dragging and goes back to the select tool', () => {
    const { drag, key, els, store } = setup();
    key('r');
    drag([100, 100], [300, 220]);
    expect(els()[0]).toMatchObject({ type: 'rectangle', x: 100, y: 100, width: 200, height: 120 });
    expect(store.getState().tool).toBe('select');
    expect(store.getState().selectedIds).toEqual([els()[0].id]);
  });

  it('draws a perfect circle while holding Shift', () => {
    const { drag, key, els } = setup();
    key('o');
    drag([0, 0], [200, 80], { shiftKey: true });
    expect(els()[0]).toMatchObject({ type: 'ellipse', width: 200, height: 200 });
  });

  it('drops a default-sized shape on a plain click', () => {
    const { drag, key, els } = setup();
    key('d');
    drag([400, 400], [401, 401]);
    expect(els()[0]).toMatchObject({ type: 'diamond', width: 120, height: 80, x: 340, y: 360 });
  });

  it('keeps the tool active when it is locked', async () => {
    const { drag, key, els, store } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Keep the tool active after drawing' }));
    key('r');
    drag([0, 0], [50, 50]);
    drag([100, 0], [150, 50]);
    expect(els()).toHaveLength(2);
    expect(store.getState().tool).toBe('rectangle');
  });

  it('attaches an arrow to the shapes it starts and ends on, and the arrow follows them', () => {
    const { drag, key, els, store } = setup();
    key('r');
    drag([0, 0], [100, 100]);
    key('r');
    drag([300, 0], [400, 100]);
    key('a');
    drag([50, 50], [350, 50]);
    const [a, b, arrow] = els() as [ShapeElement, ShapeElement, LinearElement];
    expect(arrow).toMatchObject({ type: 'arrow', startBinding: a.id, endBinding: b.id });

    // Move the second shape down; the arrow end goes with it.
    store.select([b.id]);
    store.moveSelected(0, 200);
    const map = new Map<string, BoardElement>(els().map((e) => [e.id, e]));
    const [, end] = resolveEndpoints(els()[2] as LinearElement, map);
    expect(end.y).toBeGreaterThan(150);
  });

  it('throws away an arrow that was only clicked, not dragged', () => {
    const { drag, key, els, store } = setup();
    key('a');
    drag([10, 10], [11, 11]);
    expect(els()).toHaveLength(0);
    expect(store.canUndo).toBe(false);
  });
});

describe('selecting and editing', () => {
  it('selects everything inside a dragged box', () => {
    const { drag, key, store, els } = setup();
    key('r');
    drag([10, 10], [50, 50]);
    key('r');
    drag([100, 10], [140, 50]);
    key('r');
    drag([500, 500], [540, 540]);
    drag([0, 0], [200, 100]);
    expect(store.getState().selectedIds.sort()).toEqual([els()[0].id, els()[1].id].sort());
  });

  it('moves a shape by dragging it, as one undo step', () => {
    const { drag, key, els, store } = setup();
    key('r');
    drag([0, 0], [100, 100]);
    drag([50, 50], [150, 80]);
    expect(els()[0]).toMatchObject({ x: 100, y: 30 });
    store.undo();
    expect(els()[0]).toMatchObject({ x: 0, y: 0 });
  });

  it('resizes from a corner handle', () => {
    const { drag, key, els } = setup();
    key('r');
    drag([0, 0], [100, 100]);
    drag([100, 100], [200, 150]);
    expect(els()[0]).toMatchObject({ width: 200, height: 150 });
  });

  it('supports delete, duplicate, nudge, undo and redo from the keyboard', () => {
    const { drag, key, els } = setup();
    key('r');
    drag([0, 0], [100, 100]);
    key('d', { ctrlKey: true });
    expect(els()).toHaveLength(2);
    key('ArrowRight', { shiftKey: true });
    expect(els()[1]).toMatchObject({ x: 26 });
    key('Delete');
    expect(els()).toHaveLength(1);
    key('z', { ctrlKey: true });
    expect(els()).toHaveLength(2);
    key('z', { ctrlKey: true, shiftKey: true });
    expect(els()).toHaveLength(1);
  });

  it('writes text where you double-click, and drops it if left empty', async () => {
    const { canvas, els, store } = setup();
    fireEvent.doubleClick(canvas, { clientX: 200, clientY: 200 });
    await userEvent.keyboard('Hello{Escape}');
    expect(els()[0]).toMatchObject({ type: 'text', text: 'Hello', x: 200, y: 200 });

    fireEvent.doubleClick(canvas, { clientX: 400, clientY: 400 });
    await userEvent.keyboard('{Escape}');
    expect(els()).toHaveLength(1);
    // The empty text box left no undo step behind.
    store.undo();
    expect(els()).toHaveLength(0);
  });

  it('labels a shape with Enter', async () => {
    const { drag, key, els } = setup();
    key('r');
    drag([0, 0], [200, 100]);
    key('Enter');
    await userEvent.keyboard('Login{Escape}');
    expect(els()[0]).toMatchObject({ label: 'Login' });
  });

  it('restyles the selection from the style panel', async () => {
    const { drag, key, els } = setup();
    key('r');
    drag([0, 0], [100, 100]);
    const fills = screen.getByRole('group', { name: 'Fill' });
    await userEvent.click(fills.querySelector('[aria-label="Blue"]')!);
    await userEvent.click(screen.getByRole('button', { name: 'Dashed' }));
    expect(els()[0]).toMatchObject({ fill: '#82b1ff33', strokeStyle: 'dashed' });
  });
});

describe('two fingers on a touch screen', () => {
  const touch = (canvas: HTMLElement) => (type: 'pointerDown' | 'pointerMove' | 'pointerUp', id: number, x: number, y: number) =>
    fireEvent[type](canvas, { clientX: x, clientY: y, button: 0, pointerId: id, pointerType: 'touch', isPrimary: id === 1 });

  it('zooms and pans the view together', () => {
    const { store, canvas } = setup();
    const t = touch(canvas);
    t('pointerDown', 1, 100, 100);
    t('pointerDown', 2, 200, 100);
    t('pointerMove', 1, 100, 200);
    t('pointerMove', 2, 300, 200);
    // Twice the spread, and the point between the fingers (150, 100) follows them to (200, 200).
    expect(store.getState().viewport).toEqual({ zoom: 2, x: -100, y: 0 });
  });

  it('throws away what the first finger had started to draw', () => {
    const { store, canvas, key, els } = setup();
    const t = touch(canvas);
    key('p');
    t('pointerDown', 1, 100, 100);
    t('pointerMove', 1, 120, 120);
    t('pointerDown', 2, 200, 100);
    t('pointerUp', 2, 200, 100);
    t('pointerMove', 1, 300, 300);
    t('pointerUp', 1, 300, 300);
    expect(els()).toHaveLength(0);
    expect(store.canUndo).toBe(false);
    expect(store.getState().tool).toBe('pen');

    // One finger draws again afterwards.
    t('pointerDown', 1, 10, 10);
    t('pointerMove', 1, 50, 50);
    t('pointerUp', 1, 50, 50);
    expect(els()).toHaveLength(1);
  });

  it('does not leave a text box behind', () => {
    const { store, canvas, key, els } = setup();
    const t = touch(canvas);
    key('t');
    t('pointerDown', 1, 100, 100);
    t('pointerDown', 2, 200, 100);
    expect(els()).toHaveLength(0);
    expect(store.getState().editingId).toBeNull();
  });
});

describe('the first visit', () => {
  const settle = () => act(() => new Promise((r) => setTimeout(r, 400)));

  it('shows an example that is not saved until it changes, and clears it on request', async () => {
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'Clear and start drawing' }));
    expect(screen.getByRole('img', { name: 'Board with 0 elements' })).toBeInTheDocument();
    expect(screen.queryByText(/This is an example/)).not.toBeInTheDocument();
    await settle();
    expect(JSON.parse(localStorage.getItem('inkboard:board')!).elements).toEqual([]);
  });

  it('leaves storage alone while the example is untouched', async () => {
    render(<App />);
    await screen.findByText(/This is an example/);
    await settle();
    expect(localStorage.getItem('inkboard:board')).toBeNull();
  });

  it('keeps an emptied board empty on the next visit', async () => {
    localStorage.setItem('inkboard:board', JSON.stringify({ type: 'inkboard', version: 1, elements: [] }));
    render(<App />);
    await settle();
    expect(screen.getByRole('img', { name: 'Board with 0 elements' })).toBeInTheDocument();
    expect(screen.queryByText(/This is an example/)).not.toBeInTheDocument();
  });
});

describe('the rest of the interface', () => {
  it('shows which tool is active and switches with the keyboard', () => {
    const { key } = setup();
    expect(screen.getByRole('button', { name: 'Select (V)' })).toHaveAttribute('aria-pressed', 'true');
    key('p');
    expect(screen.getByRole('button', { name: 'Pen (P)' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('zooms with the buttons and resets to 100%', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Zoom in (+)' }));
    expect(screen.getByRole('button', { name: /Zoom 125%/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Zoom 125%/ }));
    expect(screen.getByRole('button', { name: /Zoom 100%/ })).toBeInTheDocument();
  });

  it('opens a board from a share link', async () => {
    const shared: BoardElement[] = [
      { id: 's1', type: 'rectangle', x: 0, y: 0, width: 50, height: 50, label: 'Shared', stroke: '#e3e5ea', fill: 'transparent', strokeWidth: 2, strokeStyle: 'solid', opacity: 1, fontSize: 20 },
    ];
    window.location.hash = await encodeShare(shared);
    const store = new BoardStore();
    render(<App store={store} />);
    await screen.findByText('Opened a shared board. Press Ctrl+Z to go back to your own.');
    expect(store.getState().elements[0]).toMatchObject({ id: 's1', label: 'Shared' });
    expect(window.location.hash).toBe('');
  });

  it('autosaves the board', async () => {
    const { drag, key } = setup();
    key('r');
    drag([0, 0], [100, 100]);
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(JSON.parse(localStorage.getItem('inkboard:board')!).elements).toHaveLength(1);
  });
});
