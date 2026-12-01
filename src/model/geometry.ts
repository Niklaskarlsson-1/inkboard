/**
 * Pure geometry for the board: bounds, hit-testing, resizing and arrow routing.
 * No DOM and no state, so everything here is unit tested directly.
 */
import { isLinear, isShape, type BoardElement, type Box, type LinearElement, type Point, type ShapeElement, type TextElement } from './types.ts';

export const LINE_HEIGHT = 1.25;
/** Gap between an arrow tip and the shape it points at. */
export const BINDING_GAP = 6;

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Box from two corners, in any order. */
export function boxFromPoints(a: Point, b: Point): Box {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) };
}

export const center = (b: Box): Point => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/** Approximate text size. Good enough for hit-testing and selection boxes; the DOM draws the real glyphs. */
export function textSize(text: string, fontSize: number) {
  const lines = text.split('\n');
  const longest = Math.max(1, ...lines.map((l) => l.length));
  return { width: longest * fontSize * 0.58, height: lines.length * fontSize * LINE_HEIGHT };
}

export function textBox(el: TextElement): Box {
  const { width, height } = textSize(el.text || ' ', el.fontSize);
  return { x: el.x, y: el.y, width, height };
}

export function pointsBox(points: Point[]): Box {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Axis-aligned bounds of an element. Arrows use their resolved (bound) endpoints. */
export function getBounds(el: BoardElement, all?: Map<string, BoardElement>): Box {
  if (isShape(el)) return { x: el.x, y: el.y, width: el.width, height: el.height };
  if (el.type === 'text') return textBox(el);
  if (isLinear(el)) return pointsBox(all ? resolveEndpoints(el, all) : el.points);
  return pointsBox(el.points);
}

export function unionBounds(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.width));
  const bottom = Math.max(...boxes.map((b) => b.y + b.height));
  return { x, y, width: right - x, height: bottom - y };
}

export const boxContains = (outer: Box, inner: Box) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;

export const boxesOverlap = (a: Box, b: Box) => a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;

/** Shortest distance from a point to a line segment. */
export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return distance(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq));
  return distance(p, { x: a.x + t * dx, y: a.y + t * dy });
}

/** Whether a point lies inside a shape (or near its outline, by `tolerance`). */
export function pointInShape(el: ShapeElement, p: Point, tolerance = 0): boolean {
  const c = center(el);
  const hw = el.width / 2 + tolerance;
  const hh = el.height / 2 + tolerance;
  if (hw <= 0 || hh <= 0) return false;
  const dx = Math.abs(p.x - c.x);
  const dy = Math.abs(p.y - c.y);
  if (el.type === 'rectangle') return dx <= hw && dy <= hh;
  if (el.type === 'ellipse') return (dx * dx) / (hw * hw) + (dy * dy) / (hh * hh) <= 1;
  return dx / hw + dy / hh <= 1;
}

/** Whether a click at `p` (board coordinates) hits the element. */
export function hitTest(el: BoardElement, p: Point, tolerance: number, all?: Map<string, BoardElement>): boolean {
  const slack = tolerance + el.strokeWidth / 2;
  if (isShape(el)) return pointInShape(el, p, slack);
  if (el.type === 'text') {
    const b = textBox(el);
    return p.x >= b.x - slack && p.x <= b.x + b.width + slack && p.y >= b.y - slack && p.y <= b.y + b.height + slack;
  }
  const pts = isLinear(el) && all ? resolveEndpoints(el, all) : el.points;
  if (pts.length === 1) return distance(p, pts[0]) <= slack;
  for (let i = 1; i < pts.length; i++) if (distanceToSegment(p, pts[i - 1], pts[i]) <= slack) return true;
  return false;
}

/** The topmost element under a point, if any. Later elements are drawn on top. */
export function elementAt(elements: BoardElement[], p: Point, tolerance: number): BoardElement | null {
  const all = new Map(elements.map((e) => [e.id, e]));
  for (let i = elements.length - 1; i >= 0; i--) if (hitTest(elements[i], p, tolerance, all)) return elements[i];
  return null;
}

/** The topmost shape under a point, used to find what an arrow end should attach to. */
export function shapeAt(elements: BoardElement[], p: Point, exclude?: string): ShapeElement | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (isShape(el) && el.id !== exclude && pointInShape(el, p, 4)) return el;
  }
  return null;
}

/**
 * Where a line from the shape's centre towards `toward` leaves the shape's outline,
 * pushed out by `gap`. Used so arrows stop at the edge instead of the centre.
 */
export function boundaryPoint(el: ShapeElement, toward: Point, gap = 0): Point {
  const c = center(el);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const hw = el.width / 2;
  const hh = el.height / 2;
  let t: number;
  if (el.type === 'rectangle') t = 1 / Math.max(Math.abs(dx) / hw, Math.abs(dy) / hh);
  else if (el.type === 'ellipse') t = 1 / Math.sqrt((dx * dx) / (hw * hw) + (dy * dy) / (hh * hh));
  else t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  const len = Math.hypot(dx, dy);
  const extra = gap / len;
  return { x: c.x + dx * (t + extra), y: c.y + dy * (t + extra) };
}

/**
 * The actual endpoints of an arrow or line. A bound end aims from its shape's
 * centre towards the other end and stops just outside the shape's edge.
 */
export function resolveEndpoints(el: LinearElement, all: Map<string, BoardElement>): [Point, Point] {
  const start = el.startBinding ? all.get(el.startBinding) : undefined;
  const end = el.endBinding ? all.get(el.endBinding) : undefined;
  const startShape = start && isShape(start) ? start : null;
  const endShape = end && isShape(end) ? end : null;
  // Aim at the other shape's centre when both ends are bound, otherwise at the free point.
  const startTarget = endShape ? center(endShape) : el.points[1];
  const endTarget = startShape ? center(startShape) : el.points[0];
  return [
    startShape ? boundaryPoint(startShape, startTarget, BINDING_GAP) : el.points[0],
    endShape ? boundaryPoint(endShape, endTarget, BINDING_GAP) : el.points[1],
  ];
}

export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export function handlePosition(b: Box, h: Handle): Point {
  const x = h.includes('w') ? b.x : h.includes('e') ? b.x + b.width : b.x + b.width / 2;
  const y = h.includes('n') ? b.y : h.includes('s') ? b.y + b.height : b.y + b.height / 2;
  return { x, y };
}

/**
 * New box after dragging a resize handle to `p`. Edges can cross over (the box
 * flips), and `keepAspect` (Shift) locks the original proportions.
 */
export function resizeBox(original: Box, handle: Handle, p: Point, keepAspect = false): Box {
  let left = original.x;
  let top = original.y;
  let right = original.x + original.width;
  let bottom = original.y + original.height;
  if (handle.includes('w')) left = p.x;
  if (handle.includes('e')) right = p.x;
  if (handle.includes('n')) top = p.y;
  if (handle.includes('s')) bottom = p.y;
  let box = boxFromPoints({ x: left, y: top }, { x: right, y: bottom });

  if (keepAspect && original.width > 0 && original.height > 0 && handle.length === 2) {
    const ratio = original.width / original.height;
    const width = Math.max(box.width, box.height * ratio);
    const height = width / ratio;
    // Grow away from the corner opposite the handle.
    const anchorX = handle.includes('w') ? original.x + original.width : original.x;
    const anchorY = handle.includes('n') ? original.y + original.height : original.y;
    box = {
      x: p.x < anchorX ? anchorX - width : anchorX,
      y: p.y < anchorY ? anchorY - height : anchorY,
      width,
      height,
    };
  }
  return box;
}

/** Scales a point from one box into another, used to resize pen strokes and lines. */
export function mapPoint(p: Point, from: Box, to: Box): Point {
  const sx = from.width ? (p.x - from.x) / from.width : 0;
  const sy = from.height ? (p.y - from.y) / from.height : 0;
  return { x: to.x + sx * to.width, y: to.y + sy * to.height };
}

export const snap = (value: number, grid: number) => Math.round(value / grid) * grid;

/** Moves an element. Bound arrow ends stay attached (they are recomputed from their shapes). */
export function translate<T extends BoardElement>(el: T, dx: number, dy: number): T {
  if (isShape(el) || el.type === 'text') return { ...el, x: el.x + dx, y: el.y + dy };
  return { ...el, points: el.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) } as T;
}

/** Fits an element into a new box (resizing). */
export function fitToBox<T extends BoardElement>(el: T, from: Box, to: Box): T {
  if (isShape(el)) return { ...el, ...to };
  if (el.type === 'text') {
    const scale = from.height ? to.height / from.height : 1;
    return { ...el, x: to.x, y: to.y, fontSize: Math.max(8, Math.round(el.fontSize * scale)) };
  }
  return { ...el, points: el.points.map((p) => mapPoint(p, from, to)) } as T;
}

/**
 * Simplifies a freehand stroke by dropping points that add almost nothing
 * (Ramer–Douglas–Peucker), so long drawings stay light to render and store.
 */
export function simplify(points: Point[], tolerance = 1): Point[] {
  if (points.length <= 2) return points;
  let maxDist = 0;
  let index = 0;
  const first = points[0];
  const last = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i++) {
    const d = distanceToSegment(points[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }
  if (maxDist <= tolerance) return [first, last];
  return [...simplify(points.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(points.slice(index), tolerance)];
}
