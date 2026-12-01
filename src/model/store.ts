import { useSyncExternalStore } from 'react';
import { getBounds, resolveEndpoints, translate } from './geometry.ts';
import { isLinear, isShape, type BoardElement, type Style, type Tool, type Viewport } from './types.ts';

export interface BoardState {
  elements: BoardElement[];
  selectedIds: string[];
  tool: Tool;
  /** Style used for new elements; also mirrors the selection when one is picked. */
  style: Style;
  viewport: Viewport;
  /** Text or shape label currently being edited. */
  editingId: string | null;
  snapToGrid: boolean;
  /** Keep the current tool after drawing instead of going back to select. */
  toolLocked: boolean;
}

export const DEFAULT_STYLE: Style = {
  stroke: '#e3e5ea',
  fill: 'transparent',
  strokeWidth: 2,
  strokeStyle: 'solid',
  opacity: 1,
  fontSize: 20,
};

export const HISTORY_LIMIT = 100;
export const GRID = 20;

let counter = 0;
export const newId = () => `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function initialState(): BoardState {
  return {
    elements: [],
    selectedIds: [],
    tool: 'select',
    style: DEFAULT_STYLE,
    viewport: { x: 0, y: 0, zoom: 1 },
    editingId: null,
    snapToGrid: false,
    toolLocked: false,
  };
}

type Listener = () => void;

/**
 * The single source of truth for the board, with undo/redo.
 *
 * Every change to the elements is recorded as one history step. Continuous
 * gestures (dragging, resizing, drawing) call begin() first and end() last, so
 * the hundreds of intermediate updates collapse into a single undoable step.
 */
export class BoardStore {
  private state: BoardState;
  private past: BoardElement[][] = [];
  private future: BoardElement[][] = [];
  private listeners = new Set<Listener>();
  private gestureStart: BoardElement[] | null = null;

  constructor(state: BoardState = initialState()) {
    this.state = state;
  }

  getState = () => this.state;

  subscribe = (listener: Listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit() {
    for (const l of this.listeners) l();
  }

  /** Changes view state (tool, viewport, selection…) without touching history. */
  set(patch: Partial<BoardState>) {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }

  // --- History ---------------------------------------------------------------

  /** Replaces the elements as one undoable step (or as part of the current gesture). */
  private commit(elements: BoardElement[], patch: Partial<BoardState> = {}) {
    if (!this.gestureStart && elements !== this.state.elements) {
      this.past.push(this.state.elements);
      if (this.past.length > HISTORY_LIMIT) this.past.shift();
      this.future = [];
    }
    this.state = { ...this.state, ...patch, elements };
    this.emit();
  }

  /** Whether a gesture is in progress (between begin() and end()). */
  get inGesture() {
    return this.gestureStart !== null;
  }

  /** Starts a gesture: following changes become one history step when end() is called. */
  begin() {
    if (!this.gestureStart) this.gestureStart = this.state.elements;
  }

  end() {
    const start = this.gestureStart;
    this.gestureStart = null;
    if (start && start !== this.state.elements) {
      this.past.push(start);
      if (this.past.length > HISTORY_LIMIT) this.past.shift();
      this.future = [];
      this.emit();
    }
  }

  /** Cancels a gesture and restores the board to how it was before it started. */
  cancel() {
    if (!this.gestureStart) return;
    const start = this.gestureStart;
    this.gestureStart = null;
    this.state = { ...this.state, elements: start };
    this.emit();
  }

  private keepValidSelection(elements: BoardElement[]) {
    const ids = new Set(elements.map((e) => e.id));
    return this.state.selectedIds.filter((id) => ids.has(id));
  }

  undo() {
    const previous = this.past.pop();
    if (!previous) return;
    this.future.push(this.state.elements);
    this.state = { ...this.state, elements: previous, editingId: null };
    this.state.selectedIds = this.keepValidSelection(previous);
    this.emit();
  }

  redo() {
    const next = this.future.pop();
    if (!next) return;
    this.past.push(this.state.elements);
    this.state = { ...this.state, elements: next, editingId: null };
    this.state.selectedIds = this.keepValidSelection(next);
    this.emit();
  }

  // --- Element actions ---------------------------------------------------------

  add(el: BoardElement, select = true) {
    this.commit([...this.state.elements, el], select ? { selectedIds: [el.id] } : {});
  }

  /** Updates the given elements in place. Part of a gesture or one history step. */
  update(ids: Iterable<string>, fn: (el: BoardElement) => BoardElement) {
    const set = new Set(ids);
    let changed = false;
    const elements = this.state.elements.map((el) => {
      if (!set.has(el.id)) return el;
      const next = fn(el);
      if (next !== el) changed = true;
      return next;
    });
    if (changed) this.commit(elements);
  }

  select(ids: string[]) {
    const selected = this.state.elements.filter((e) => ids.includes(e.id));
    // Show the style of a single selected element in the style panel.
    const style = selected.length === 1 ? pickStyle(selected[0]) : this.state.style;
    this.set({ selectedIds: ids, style });
  }

  selectAll() {
    this.select(this.state.elements.map((e) => e.id));
  }

  /**
   * Deletes the selection. Arrows that were attached to a deleted shape keep
   * their current position as a free end instead of jumping or disappearing.
   */
  deleteSelected() {
    const removed = new Set(this.state.selectedIds);
    if (removed.size === 0) return;
    const all = new Map(this.state.elements.map((e) => [e.id, e]));
    const elements = this.state.elements
      .filter((e) => !removed.has(e.id))
      .map((e) => {
        if (!isLinear(e)) return e;
        const startGone = e.startBinding !== null && removed.has(e.startBinding);
        const endGone = e.endBinding !== null && removed.has(e.endBinding);
        if (!startGone && !endGone) return e;
        const [a, b] = resolveEndpoints(e, all);
        return {
          ...e,
          points: [startGone ? a : e.points[0], endGone ? b : e.points[1]] as [typeof a, typeof b],
          startBinding: startGone ? null : e.startBinding,
          endBinding: endGone ? null : e.endBinding,
        };
      });
    this.commit(elements, { selectedIds: [], editingId: null });
  }

  /** Copies of the given elements, offset a little, with arrows re-bound to copied shapes. */
  cloneElements(source: BoardElement[], offset: number): BoardElement[] {
    const idMap = new Map(source.map((e) => [e.id, newId()]));
    return source.map((e) => {
      const copy = translate({ ...e, id: idMap.get(e.id)! }, offset, offset);
      if (!isLinear(copy)) return copy;
      // Keep links between copied elements; drop links to shapes that weren't copied.
      return {
        ...copy,
        startBinding: copy.startBinding && idMap.get(copy.startBinding) ? idMap.get(copy.startBinding)! : null,
        endBinding: copy.endBinding && idMap.get(copy.endBinding) ? idMap.get(copy.endBinding)! : null,
      };
    });
  }

  /** Adds copies of elements (paste/duplicate) and selects them. */
  insert(copies: BoardElement[]) {
    if (copies.length === 0) return;
    this.commit([...this.state.elements, ...copies], { selectedIds: copies.map((e) => e.id), editingId: null });
  }

  duplicateSelected() {
    this.insert(this.cloneElements(this.selected(), 16));
  }

  selected(): BoardElement[] {
    const ids = new Set(this.state.selectedIds);
    return this.state.elements.filter((e) => ids.has(e.id));
  }

  moveSelected(dx: number, dy: number) {
    this.update(this.state.selectedIds, (e) => translate(e, dx, dy));
  }

  /** Applies a style change to the selection, and to new elements. */
  setStyle(patch: Partial<Style>) {
    this.set({ style: { ...this.state.style, ...patch } });
    this.update(this.state.selectedIds, (e) => ({ ...e, ...patch }));
  }

  /** Changes drawing order: forward/backward by one step, or to the front/back. */
  reorder(direction: 'forward' | 'backward' | 'front' | 'back') {
    const ids = new Set(this.state.selectedIds);
    if (ids.size === 0) return;
    const list = [...this.state.elements];
    if (direction === 'front' || direction === 'back') {
      const picked = list.filter((e) => ids.has(e.id));
      const rest = list.filter((e) => !ids.has(e.id));
      this.commit(direction === 'front' ? [...rest, ...picked] : [...picked, ...rest]);
      return;
    }
    const step = direction === 'forward' ? 1 : -1;
    const order = step === 1 ? [...list.keys()].reverse() : [...list.keys()];
    for (const i of order) {
      const j = i + step;
      if (ids.has(list[i].id) && j >= 0 && j < list.length && !ids.has(list[j].id)) [list[i], list[j]] = [list[j], list[i]];
    }
    this.commit(list);
  }

  /** Replaces the whole board (open file, shared link, new board). Undoable. */
  load(elements: BoardElement[]) {
    this.commit(elements, { selectedIds: [], editingId: null });
  }

  /** Bounds of the given elements, with arrows at their attached positions. */
  boundsOf(elements: BoardElement[]) {
    const all = new Map(this.state.elements.map((e) => [e.id, e]));
    return elements.map((e) => getBounds(e, all));
  }
}

export function pickStyle(e: BoardElement): Style {
  return { stroke: e.stroke, fill: e.fill, strokeWidth: e.strokeWidth, strokeStyle: e.strokeStyle, opacity: e.opacity, fontSize: e.fontSize };
}

/** Elements that a shape is connected to through arrows, used for highlighting while dragging. */
export function connectedArrows(elements: BoardElement[], shapeId: string) {
  return elements.filter((e) => isLinear(e) && (e.startBinding === shapeId || e.endBinding === shapeId));
}

export const hasLabel = (e: BoardElement) => isShape(e) && e.label.trim().length > 0;

/** React hook: re-renders only when the selected slice changes. */
export function useBoard<T>(store: BoardStore, selector: (s: BoardState) => T): T {
  return useSyncExternalStore(store.subscribe, () => selector(store.getState()));
}
