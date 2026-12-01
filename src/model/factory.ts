import { newId } from './store.ts';
import type { BoardElement, ElementType, LinearElement, PenElement, Point, ShapeElement, Style, TextElement } from './types.ts';

/** Creates a new element of the given type at a point, with the current style. */
export function createElement(type: ElementType, at: Point, style: Style): BoardElement {
  const base = { id: newId(), ...style };
  switch (type) {
    case 'rectangle':
    case 'ellipse':
    case 'diamond':
      return { ...base, type, x: at.x, y: at.y, width: 0, height: 0, label: '' } satisfies ShapeElement;
    case 'arrow':
    case 'line':
      return { ...base, type, points: [at, at], startBinding: null, endBinding: null } satisfies LinearElement;
    case 'pen':
      return { ...base, type, points: [at] } satisfies PenElement;
    case 'text':
      return { ...base, type, x: at.x, y: at.y, text: '' } satisfies TextElement;
  }
}
