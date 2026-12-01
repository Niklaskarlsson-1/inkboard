import { memo } from 'react';
import { LINE_HEIGHT, resolveEndpoints } from '../model/geometry.ts';
import type { BoardElement, Point, StrokeStyle } from '../model/types.ts';

export const FONT_FAMILY = "'Segoe Print', 'Comic Sans MS', 'Chalkboard SE', system-ui, sans-serif";

export function dashArray(style: StrokeStyle, width: number): string | undefined {
  if (style === 'dashed') return `${width * 4} ${width * 3}`;
  if (style === 'dotted') return `0 ${width * 2.5}`;
  return undefined;
}

/** A smooth path through the points of a freehand stroke (quadratic curves between midpoints). */
export function smoothPath(points: Point[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M${points[0].x} ${points[0].y}l0.01 0`;
  let d = `M${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const mid = { x: (points[i].x + points[i + 1].x) / 2, y: (points[i].y + points[i + 1].y) / 2 };
    d += `Q${points[i].x} ${points[i].y} ${mid.x} ${mid.y}`;
  }
  const last = points[points.length - 1];
  return `${d}L${last.x} ${last.y}`;
}

/** Two short strokes forming an arrowhead at `tip`, pointing away from `from`. */
export function arrowHead(from: Point, tip: Point, size: number): string {
  const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
  const spread = Math.PI / 7;
  const a = { x: tip.x - size * Math.cos(angle - spread), y: tip.y - size * Math.sin(angle - spread) };
  const b = { x: tip.x - size * Math.cos(angle + spread), y: tip.y - size * Math.sin(angle + spread) };
  return `M${a.x} ${a.y}L${tip.x} ${tip.y}L${b.x} ${b.y}`;
}

function MultilineText({ text, x, y, fontSize, color, anchor }: { text: string; x: number; y: number; fontSize: number; color: string; anchor: 'start' | 'middle' }) {
  const lines = text.split('\n');
  return (
    <text x={x} y={y} fill={color} fontSize={fontSize} fontFamily={FONT_FAMILY} textAnchor={anchor} dominantBaseline="hanging" style={{ whiteSpace: 'pre' }}>
      {lines.map((line, i) => (
        <tspan key={i} x={x} dy={i === 0 ? 0 : fontSize * LINE_HEIGHT}>
          {line || ' '}
        </tspan>
      ))}
    </text>
  );
}

interface Props {
  element: BoardElement;
  all: Map<string, BoardElement>;
  /** Hide the label/text while it is being edited in the text box overlay. */
  hideText?: boolean;
}

/** Draws one element as SVG. Shared by the canvas and the SVG/PNG export. */
export const ElementView = memo(function ElementView({ element: el, all, hideText }: Props) {
  const common = {
    stroke: el.stroke,
    strokeWidth: el.strokeWidth,
    strokeDasharray: dashArray(el.strokeStyle, el.strokeWidth),
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  let body: React.ReactNode;
  switch (el.type) {
    case 'rectangle':
    case 'ellipse':
    case 'diamond': {
      const { x, y, width: w, height: h } = el;
      const shape =
        el.type === 'rectangle' ? (
          <rect x={x} y={y} width={w} height={h} rx={Math.min(8, w / 4, h / 4)} fill={el.fill} {...common} />
        ) : el.type === 'ellipse' ? (
          <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} fill={el.fill} {...common} />
        ) : (
          <polygon points={`${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}`} fill={el.fill} {...common} />
        );
      const lines = el.label.split('\n').length;
      body = (
        <>
          {shape}
          {el.label && !hideText && (
            <MultilineText
              text={el.label}
              x={x + w / 2}
              y={y + h / 2 - (lines * el.fontSize * LINE_HEIGHT) / 2}
              fontSize={el.fontSize}
              color={el.stroke}
              anchor="middle"
            />
          )}
        </>
      );
      break;
    }
    case 'arrow':
    case 'line': {
      const [a, b] = resolveEndpoints(el, all);
      body = (
        <>
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} fill="none" {...common} />
          {el.type === 'arrow' && (
            <path d={arrowHead(a, b, 10 + el.strokeWidth * 2)} fill="none" {...common} strokeDasharray={undefined} />
          )}
        </>
      );
      break;
    }
    case 'pen':
      body = <path d={smoothPath(el.points)} fill="none" {...common} strokeDasharray={undefined} />;
      break;
    case 'text':
      body = hideText ? null : <MultilineText text={el.text} x={el.x} y={el.y} fontSize={el.fontSize} color={el.stroke} anchor="start" />;
      break;
  }

  return (
    <g data-id={el.id} opacity={el.opacity}>
      {body}
    </g>
  );
});
