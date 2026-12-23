import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createElement } from '../model/factory.ts';
import {
  boxContains,
  boxesOverlap,
  boxFromPoints,
  distance,
  elementAt,
  fitToBox,
  getBounds,
  handlePosition,
  HANDLES,
  resizeBox,
  resolveEndpoints,
  shapeAt,
  simplify,
  snap,

  unionBounds,
  type Handle,
} from '../model/geometry.ts';
import { useBoardState, useStore } from '../model/context.tsx';
import { GRID } from '../model/store.ts';
import { isLinear, isShape, type BoardElement, type Box, type LinearElement, type Point, type Viewport } from '../model/types.ts';
import { pinch, toBoard, visibleBox, zoomAt } from '../lib/viewport.ts';
import { ElementView } from './ElementView.tsx';
import { TextEditor } from './TextEditor.tsx';

/** What the current pointer drag is doing. */
type Interaction =
  | { kind: 'pan'; start: Point; origin: { x: number; y: number } }
  | { kind: 'create'; id: string; origin: Point }
  | { kind: 'pen'; id: string; points: Point[] }
  | { kind: 'move'; last: Point; moved: boolean }
  | { kind: 'resize'; handle: Handle; box: Box; originals: BoardElement[] }
  | { kind: 'endpoint'; id: string; end: 0 | 1 }
  | { kind: 'marquee'; origin: Point; current: Point; additive: boolean; base: string[] };

/** Clicks within this many screen pixels count as hitting a thin line. */
const HIT_TOLERANCE = 6;
const HANDLE_SIZE = 9;

export function Canvas({ spaceHeld }: { spaceHeld: boolean }) {
  const store = useStore();
  const elements = useBoardState((s) => s.elements);
  const selectedIds = useBoardState((s) => s.selectedIds);
  const tool = useBoardState((s) => s.tool);
  const viewport = useBoardState((s) => s.viewport);
  const editingId = useBoardState((s) => s.editingId);

  const ref = useRef<HTMLDivElement>(null);
  const interaction = useRef<Interaction | null>(null);
  // Fingers on the canvas, by pointer id, and the two-finger gesture they are part of.
  const touches = useRef(new Map<number, Point>());
  const pinching = useRef<{ ids: [number, number]; from: [Point, Point]; viewport: Viewport } | null>(null);
  // Text box opened by the finger that is still down. A second finger means it was a pinch, not a tap.
  const tappedText = useRef<string | null>(null);
  const [marquee, setMarquee] = useState<Box | null>(null);
  const [bindTarget, setBindTarget] = useState<string | null>(null);
  const [size, setSize] = useState({ width: 1200, height: 800 });

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const all = useMemo(() => new Map(elements.map((e) => [e.id, e])), [elements]);
  const selected = useMemo(() => elements.filter((e) => selectedIds.includes(e.id)), [elements, selectedIds]);
  const selectionBox = useMemo(() => unionBounds(selected.map((e) => getBounds(e, all))), [selected, all]);
  const singleLinear = selected.length === 1 && isLinear(selected[0]) ? selected[0] : null;

  // Only draw what is on screen, so huge boards stay fast.
  const visible = useMemo(() => {
    const view = visibleBox(viewport, size.width, size.height);
    return elements.filter((e) => boxesOverlap(getBounds(e, all), { x: view.x - 50, y: view.y - 50, width: view.width + 100, height: view.height + 100 }));
  }, [elements, all, viewport, size]);

  // Wheel: pan, or zoom with Ctrl/⌘ (also what trackpad pinch sends). Needs a non-passive listener.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = store.getState().viewport;
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect();
        // About 25% per mouse-wheel notch (deltaY ≈ 100); trackpad pinches send small deltas and stay smooth.
        const factor = Math.exp(-Math.max(-100, Math.min(100, e.deltaY)) * 0.0025);
        store.set({ viewport: zoomAt(v, { x: e.clientX - rect.left, y: e.clientY - rect.top }, v.zoom * factor) });
      } else {
        store.set({ viewport: { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY } });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [store]);

  function boardPoint(e: { clientX: number; clientY: number }, snapped = true): Point {
    const rect = ref.current!.getBoundingClientRect();
    const p = toBoard({ x: e.clientX - rect.left, y: e.clientY - rect.top }, store.getState().viewport);
    return snapped && store.getState().snapToGrid ? { x: snap(p.x, GRID), y: snap(p.y, GRID) } : p;
  }

  const tolerance = () => HIT_TOLERANCE / store.getState().viewport.zoom;

  function handleAt(p: Point): Handle | null {
    if (!selectionBox || singleLinear) return null;
    const r = HANDLE_SIZE / viewport.zoom;
    return HANDLES.find((h) => distance(handlePosition(selectionBox, h), p) <= r) ?? null;
  }

  function endpointAt(p: Point): 0 | 1 | null {
    if (!singleLinear) return null;
    const [a, b] = resolveEndpoints(singleLinear, all);
    const r = HANDLE_SIZE / viewport.zoom;
    if (distance(a, p) <= r) return 0;
    if (distance(b, p) <= r) return 1;
    return null;
  }

  function finishTool() {
    if (!store.getState().toolLocked) store.set({ tool: 'select' });
  }

  function screenPoint(e: { clientX: number; clientY: number }): Point {
    const rect = ref.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  /** The second finger turns whatever the first one had started into a pinch, leaving no trace on the board. */
  function startPinch() {
    if (interaction.current || tappedText.current) {
      if (tappedText.current) store.set({ editingId: null });
      store.cancel();
      const ids = new Set(store.getState().elements.map((x) => x.id));
      store.set({ selectedIds: store.getState().selectedIds.filter((id) => ids.has(id)) });
    }
    interaction.current = null;
    tappedText.current = null;
    setMarquee(null);
    setBindTarget(null);
    const [[a, from], [b, to]] = [...touches.current];
    pinching.current = { ids: [a, b], from: [from, to], viewport: store.getState().viewport };
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'touch') {
      // The first finger of a new touch: forget any that never reported being lifted.
      if (e.isPrimary) {
        touches.current.clear();
        pinching.current = null;
      }
      touches.current.set(e.pointerId, screenPoint(e));
      if (touches.current.size > 1) {
        ref.current?.setPointerCapture?.(e.pointerId);
        if (!pinching.current) startPinch();
        return;
      }
    }
    if (e.button !== 0 && e.button !== 1) return;
    // While editing text, let the click blur the text box so it saves and closes.
    if (store.getState().editingId) return;
    // Otherwise stop the browser from moving focus on click, which would instantly close a new text box.
    e.preventDefault();
    ref.current?.setPointerCapture?.(e.pointerId);
    const state = store.getState();
    const raw = boardPoint(e, false);
    const p = boardPoint(e);

    // Pan with the hand tool, the middle button or while holding space.
    if (state.tool === 'hand' || e.button === 1 || spaceHeld) {
      interaction.current = { kind: 'pan', start: { x: e.clientX, y: e.clientY }, origin: { x: state.viewport.x, y: state.viewport.y } };
      return;
    }

    if (state.tool === 'select') {
      const end = endpointAt(raw);
      if (end !== null && singleLinear) {
        store.begin();
        interaction.current = { kind: 'endpoint', id: singleLinear.id, end };
        return;
      }
      const handle = handleAt(raw);
      if (handle && selectionBox) {
        store.begin();
        interaction.current = { kind: 'resize', handle, box: selectionBox, originals: store.selected() };
        return;
      }
      const hit = elementAt(state.elements, raw, tolerance());
      if (hit) {
        if (e.shiftKey) {
          store.select(state.selectedIds.includes(hit.id) ? state.selectedIds.filter((id) => id !== hit.id) : [...state.selectedIds, hit.id]);
          return;
        }
        if (!state.selectedIds.includes(hit.id)) store.select([hit.id]);
        store.begin();
        detachMovedArrows();
        interaction.current = { kind: 'move', last: p, moved: false };
        return;
      }
      interaction.current = { kind: 'marquee', origin: raw, current: raw, additive: e.shiftKey, base: e.shiftKey ? state.selectedIds : [] };
      if (!e.shiftKey) store.select([]);
      return;
    }

    // Drawing tools.
    store.begin();
    const el = createElement(state.tool, p, state.style);
    if (el.type === 'text') {
      store.add(el);
      store.set({ editingId: el.id });
      if (e.pointerType === 'touch') tappedText.current = el.id;
      interaction.current = null;
      return;
    }
    if (el.type === 'arrow' || el.type === 'line') {
      const target = shapeAt(state.elements, raw);
      el.startBinding = target?.id ?? null;
    }
    store.add(el);
    interaction.current = el.type === 'pen' ? { kind: 'pen', id: el.id, points: [raw] } : { kind: 'create', id: el.id, origin: p };
  }

  /**
   * Arrows moved without the shapes they are attached to let go of those shapes,
   * otherwise their bound ends would stay put while the rest moves.
   */
  function detachMovedArrows() {
    const ids = new Set(store.getState().selectedIds);
    const current = new Map(store.getState().elements.map((e) => [e.id, e]));
    store.update(ids, (el) => {
      if (!isLinear(el)) return el;
      const keepStart = el.startBinding !== null && ids.has(el.startBinding);
      const keepEnd = el.endBinding !== null && ids.has(el.endBinding);
      if ((el.startBinding === null || keepStart) && (el.endBinding === null || keepEnd)) return el;
      const [a, b] = resolveEndpoints(el, current);
      return {
        ...el,
        points: [keepStart ? el.points[0] : a, keepEnd ? el.points[1] : b],
        startBinding: keepStart ? el.startBinding : null,
        endBinding: keepEnd ? el.endBinding : null,
      } as LinearElement;
    });
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, screenPoint(e));
    if (pinching.current) {
      const { ids, from, viewport: start } = pinching.current;
      const a = touches.current.get(ids[0]);
      const b = touches.current.get(ids[1]);
      // With one finger lifted the view stays put until the other is lifted too.
      if (a && b) store.set({ viewport: pinch(start, from, [a, b]) });
      return;
    }
    const it = interaction.current;
    if (!it) return;
    const p = boardPoint(e);
    const raw = boardPoint(e, false);

    switch (it.kind) {
      case 'pan':
        store.set({ viewport: { ...store.getState().viewport, x: it.origin.x + e.clientX - it.start.x, y: it.origin.y + e.clientY - it.start.y } });
        break;
      case 'move': {
        const dx = p.x - it.last.x;
        const dy = p.y - it.last.y;
        if (dx || dy) {
          store.moveSelected(dx, dy);
          interaction.current = { ...it, last: p, moved: true };
        }
        break;
      }
      case 'create': {
        store.update([it.id], (el) => {
          if (isShape(el)) {
            let end = p;
            // Shift draws a perfect square or circle.
            if (e.shiftKey) {
              const s = Math.max(Math.abs(p.x - it.origin.x), Math.abs(p.y - it.origin.y));
              end = { x: it.origin.x + Math.sign(p.x - it.origin.x || 1) * s, y: it.origin.y + Math.sign(p.y - it.origin.y || 1) * s };
            }
            return { ...el, ...boxFromPoints(it.origin, end) };
          }
          if (isLinear(el)) {
            const target = shapeAt(store.getState().elements, raw, el.id);
            const endBinding = target && target.id !== el.startBinding ? target.id : null;
            setBindTarget(endBinding);
            return { ...el, points: [el.points[0], p], endBinding };
          }
          return el;
        });
        break;
      }
      case 'pen':
        it.points.push(raw);
        store.update([it.id], (el) => (el.type === 'pen' ? { ...el, points: [...it.points] } : el));
        break;
      case 'resize': {
        const box = resizeBox(it.box, it.handle, p, e.shiftKey);
        const originals = new Map(it.originals.map((o) => [o.id, o]));
        const allNow = new Map(store.getState().elements.map((x) => [x.id, x]));
        store.update(originals.keys(), (el) => {
          const o = originals.get(el.id)!;
          const from = getBounds(o, allNow);
          // Each element keeps its place relative to the selection box.
          const rel = {
            x: box.x + ((from.x - it.box.x) / (it.box.width || 1)) * box.width,
            y: box.y + ((from.y - it.box.y) / (it.box.height || 1)) * box.height,
            width: (from.width / (it.box.width || 1)) * box.width,
            height: (from.height / (it.box.height || 1)) * box.height,
          };
          return fitToBox(o, from, rel);
        });
        break;
      }
      case 'endpoint': {
        store.update([it.id], (el) => {
          if (!isLinear(el)) return el;
          const other = it.end === 0 ? el.endBinding : el.startBinding;
          const target = shapeAt(store.getState().elements, raw, el.id);
          const binding = target && target.id !== other ? target.id : null;
          setBindTarget(binding);
          const points: [Point, Point] = it.end === 0 ? [p, el.points[1]] : [el.points[0], p];
          return it.end === 0 ? { ...el, points, startBinding: binding } : { ...el, points, endBinding: binding };
        });
        break;
      }
      case 'marquee': {
        const box = boxFromPoints(it.origin, raw);
        setMarquee(box);
        const allNow = new Map(store.getState().elements.map((x) => [x.id, x]));
        const inside = store.getState().elements.filter((x) => boxContains(box, getBounds(x, allNow))).map((x) => x.id);
        store.select([...new Set([...it.base, ...inside])]);
        break;
      }
    }
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    touches.current.delete(e.pointerId);
    tappedText.current = null;
    if (pinching.current) {
      if (touches.current.size === 0) pinching.current = null;
      return;
    }
    const it = interaction.current;
    interaction.current = null;
    setMarquee(null);
    setBindTarget(null);
    if (!it) return;

    if (it.kind === 'create') {
      const el = store.getState().elements.find((x) => x.id === it.id);
      if (el && isShape(el) && el.width < 4 && el.height < 4) {
        // A click instead of a drag: drop a shape of a sensible default size.
        store.update([el.id], (x) => ({ ...x, x: it.origin.x - 60, y: it.origin.y - 40, width: 120, height: 80 }));
      }
      if (el && isLinear(el) && distance(el.points[0], el.points[1]) < 4) {
        store.cancel();
        return;
      }
      store.end();
      finishTool();
      return;
    }
    if (it.kind === 'pen') {
      store.update([it.id], (el) => (el.type === 'pen' ? { ...el, points: simplify(it.points, 0.6 / store.getState().viewport.zoom) } : el));
      store.end();
      finishTool();
      return;
    }
    if (it.kind === 'move' && !it.moved) {
      store.cancel();
      return;
    }
    if (it.kind === 'move' || it.kind === 'resize' || it.kind === 'endpoint') store.end();
  }

  function onDoubleClick(e: React.MouseEvent) {
    const state = store.getState();
    if (state.tool !== 'select') return;
    const p = boardPoint(e, false);
    const hit = elementAt(state.elements, p, tolerance());
    if (hit && (isShape(hit) || hit.type === 'text')) {
      store.select([hit.id]);
      store.set({ editingId: hit.id });
      return;
    }
    if (!hit) {
      // Double-click on empty space writes text there.
      store.begin();
      const el = createElement('text', boardPoint(e), state.style);
      store.add(el);
      store.set({ editingId: el.id });
    }
  }

  const cursor =
    tool === 'hand' || spaceHeld ? 'grab' : tool === 'select' ? 'default' : tool === 'text' ? 'text' : 'crosshair';
  const z = viewport.zoom;

  return (
    <div
      ref={ref}
      className="canvas"
      style={{
        cursor,
        backgroundSize: `${GRID * z}px ${GRID * z}px`,
        backgroundPosition: `${viewport.x}px ${viewport.y}px`,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
      data-testid="canvas"
    >
      <svg className="board" width="100%" height="100%" role="img" aria-label={`Board with ${elements.length} elements`}>
        <g transform={`translate(${viewport.x} ${viewport.y}) scale(${z})`}>
          {visible.map((el) => (
            <ElementView key={el.id} element={el} all={all} hideText={el.id === editingId} />
          ))}

          {bindTarget && all.get(bindTarget) && <BindHighlight box={getBounds(all.get(bindTarget)!)} zoom={z} />}

          {selectionBox && !editingId && (
            <g className="selection" pointerEvents="none">
              {selected.length > 1 &&
                selected.map((el) => {
                  const b = getBounds(el, all);
                  return <rect key={el.id} x={b.x} y={b.y} width={b.width} height={b.height} className="selection-item" strokeWidth={1 / z} />;
                })}
              {singleLinear ? (
                resolveEndpoints(singleLinear, all).map((pt, i) => (
                  <circle key={i} cx={pt.x} cy={pt.y} r={HANDLE_SIZE / 2 / z} className="handle" strokeWidth={1.5 / z} />
                ))
              ) : (
                <>
                  <rect
                    x={selectionBox.x - 4 / z}
                    y={selectionBox.y - 4 / z}
                    width={selectionBox.width + 8 / z}
                    height={selectionBox.height + 8 / z}
                    className="selection-box"
                    strokeWidth={1.5 / z}
                  />
                  {HANDLES.map((h) => {
                    const pt = handlePosition(selectionBox, h);
                    const s = HANDLE_SIZE / z;
                    return <rect key={h} x={pt.x - s / 2} y={pt.y - s / 2} width={s} height={s} rx={2 / z} className="handle" strokeWidth={1.5 / z} />;
                  })}
                </>
              )}
            </g>
          )}

          {marquee && <rect x={marquee.x} y={marquee.y} width={marquee.width} height={marquee.height} className="marquee" strokeWidth={1 / z} />}
        </g>
      </svg>
      {editingId && all.get(editingId) && <TextEditor element={all.get(editingId)!} viewport={viewport} />}
    </div>
  );
}

function BindHighlight({ box, zoom }: { box: Box; zoom: number }) {
  const pad = 6 / zoom;
  return (
    <rect
      x={box.x - pad}
      y={box.y - pad}
      width={box.width + pad * 2}
      height={box.height + pad * 2}
      rx={6 / zoom}
      className="bind-highlight"
      strokeWidth={2 / zoom}
      pointerEvents="none"
    />
  );
}

