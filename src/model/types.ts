export interface Point {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ShapeType = 'rectangle' | 'ellipse' | 'diamond';
export type LinearType = 'arrow' | 'line';
export type ElementType = ShapeType | LinearType | 'pen' | 'text';

export type Tool = 'select' | 'hand' | ElementType;

export type StrokeStyle = 'solid' | 'dashed' | 'dotted';

export interface Style {
  stroke: string;
  /** 'transparent' for no fill. */
  fill: string;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  opacity: number;
  fontSize: number;
}

interface Base extends Style {
  id: string;
}

/** Rectangles, ellipses and diamonds: a box with an optional centred label. */
export interface ShapeElement extends Base, Box {
  type: ShapeType;
  label: string;
}

/**
 * Arrows and lines. Points are absolute. An end can be bound to a shape, in which
 * case it is recomputed to meet that shape's edge whenever either moves.
 */
export interface LinearElement extends Base {
  type: LinearType;
  points: [Point, Point];
  startBinding: string | null;
  endBinding: string | null;
}

export interface PenElement extends Base {
  type: 'pen';
  points: Point[];
}

export interface TextElement extends Base {
  type: 'text';
  x: number;
  y: number;
  text: string;
}

export type BoardElement = ShapeElement | LinearElement | PenElement | TextElement;

export interface Viewport {
  /** Screen position of the board origin. */
  x: number;
  y: number;
  zoom: number;
}

export const isShape = (e: BoardElement): e is ShapeElement => e.type === 'rectangle' || e.type === 'ellipse' || e.type === 'diamond';
export const isLinear = (e: BoardElement): e is LinearElement => e.type === 'arrow' || e.type === 'line';
