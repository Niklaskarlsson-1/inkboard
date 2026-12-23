import { distance } from '../model/geometry.ts';
import type { Box, Point, Viewport } from '../model/types.ts';

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8;

export const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** Screen point (relative to the canvas) to board coordinates. */
export const toBoard = (p: Point, v: Viewport): Point => ({ x: (p.x - v.x) / v.zoom, y: (p.y - v.y) / v.zoom });

/** Board point to screen coordinates. */
export const toScreen = (p: Point, v: Viewport): Point => ({ x: p.x * v.zoom + v.x, y: p.y * v.zoom + v.y });

/** Zooms around a screen point, so whatever is under the cursor stays under it. */
export function zoomAt(v: Viewport, screen: Point, zoom: number): Viewport {
  const z = clampZoom(zoom);
  const board = toBoard(screen, v);
  return { zoom: z, x: screen.x - board.x * z, y: screen.y - board.y * z };
}

const midpoint = ([a, b]: [Point, Point]): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Two-finger gesture: the board point that was between the fingers when it started stays
 * between them, so moving both fingers pans and spreading them zooms, at the same time.
 */
export function pinch(start: Viewport, from: [Point, Point], to: [Point, Point]): Viewport {
  const spread = distance(...from);
  const zoom = clampZoom(spread > 0 ? (start.zoom * distance(...to)) / spread : start.zoom);
  const board = toBoard(midpoint(from), start);
  const mid = midpoint(to);
  return { zoom, x: mid.x - board.x * zoom, y: mid.y - board.y * zoom };
}

/** A viewport that shows the whole box inside a screen of the given size, with padding. */
export function fitBox(box: Box, screenWidth: number, screenHeight: number, padding = Math.min(80, screenWidth * 0.06, screenHeight * 0.08)): Viewport {
  const zoom = clampZoom(Math.min((screenWidth - padding * 2) / Math.max(box.width, 1), (screenHeight - padding * 2) / Math.max(box.height, 1), 2));
  return {
    zoom,
    x: screenWidth / 2 - (box.x + box.width / 2) * zoom,
    y: screenHeight / 2 - (box.y + box.height / 2) * zoom,
  };
}

/** The part of the board currently visible on screen. */
export function visibleBox(v: Viewport, screenWidth: number, screenHeight: number): Box {
  const topLeft = toBoard({ x: 0, y: 0 }, v);
  return { x: topLeft.x, y: topLeft.y, width: screenWidth / v.zoom, height: screenHeight / v.zoom };
}
