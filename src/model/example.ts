import { DEFAULT_STYLE, newId } from './store.ts';
import type { BoardElement, LinearElement, Point, ShapeElement } from './types.ts';

const BLUE = '#82b1ff';
const GREEN = '#a5d6a7';
const AMBER = '#ffd180';

const shape = (type: ShapeElement['type'], label: string, stroke: string, x: number, y: number, width: number, height: number): ShapeElement => ({
  ...DEFAULT_STYLE,
  id: newId(),
  type,
  label,
  stroke,
  x,
  y,
  width,
  height,
});

const centre = (s: ShapeElement): Point => ({ x: s.x + s.width / 2, y: s.y + s.height / 2 });

const arrow = (from: ShapeElement, to: ShapeElement): LinearElement => ({
  ...DEFAULT_STYLE,
  id: newId(),
  type: 'arrow',
  points: [centre(from), centre(to)],
  startBinding: from.id,
  endBinding: to.id,
});

/** The board a first-time visitor sees, so there is something to drag instead of an empty page. */
export function exampleBoard(narrow: boolean): BoardElement[] {
  if (narrow) {
    const draw = shape('rectangle', 'You draw', BLUE, 0, 0, 180, 70);
    const share = shape('diamond', 'Share it?', BLUE, 0, 130, 180, 110);
    return [draw, share, arrow(draw, share)];
  }
  const draw = shape('rectangle', 'You draw', BLUE, 0, 80, 170, 80);
  const share = shape('diamond', 'Share it?', BLUE, 250, 55, 200, 130);
  const link = shape('rectangle', 'Copy a link', GREEN, 540, 0, 180, 70);
  const saved = shape('rectangle', 'Autosaved here', GREEN, 540, 170, 180, 70);
  const wave = Array.from({ length: 31 }, (_, i) => ({ x: i * 6, y: 215 + Math.sin(i / 2.4) * 8 }));
  return [
    draw,
    share,
    link,
    saved,
    arrow(draw, share),
    arrow(share, link),
    arrow(share, saved),
    { ...DEFAULT_STYLE, id: newId(), type: 'pen', stroke: AMBER, strokeWidth: 4, points: wave },
    { ...DEFAULT_STYLE, id: newId(), type: 'text', stroke: AMBER, x: 0, y: 240, text: 'Drag any shape, the arrows follow' },
  ];
}
