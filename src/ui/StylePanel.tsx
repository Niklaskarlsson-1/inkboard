import { useBoardState, useStore } from '../model/context.tsx';
import { isLinear, isShape, type StrokeStyle } from '../model/types.ts';
import { Icons } from './icons.tsx';

export const STROKES = [
  { value: '#e3e5ea', name: 'White' },
  { value: '#ff8a80', name: 'Red' },
  { value: '#ffd180', name: 'Amber' },
  { value: '#a5d6a7', name: 'Green' },
  { value: '#82b1ff', name: 'Blue' },
  { value: '#ce93d8', name: 'Purple' },
  { value: '#90a4ae', name: 'Grey' },
];

export const FILLS = [
  { value: 'transparent', name: 'None' },
  { value: '#ff8a8033', name: 'Red' },
  { value: '#ffd18033', name: 'Amber' },
  { value: '#a5d6a733', name: 'Green' },
  { value: '#82b1ff33', name: 'Blue' },
  { value: '#ce93d833', name: 'Purple' },
  { value: '#e3e5ea1f', name: 'White' },
];

const WIDTHS = [
  { value: 1, name: 'Thin' },
  { value: 2, name: 'Medium' },
  { value: 4, name: 'Bold' },
];
const STYLES: { value: StrokeStyle; name: string }[] = [
  { value: 'solid', name: 'Solid' },
  { value: 'dashed', name: 'Dashed' },
  { value: 'dotted', name: 'Dotted' },
];
const FONT_SIZES = [
  { value: 16, name: 'S' },
  { value: 20, name: 'M' },
  { value: 28, name: 'L' },
  { value: 40, name: 'XL' },
];

/**
 * Style of the selection, or of what you are about to draw. Only shows the
 * options that make sense: no fill for lines, no font size for pen strokes.
 */
export function StylePanel() {
  const store = useStore();
  const style = useBoardState((s) => s.style);
  const tool = useBoardState((s) => s.tool);
  const selectedIds = useBoardState((s) => s.selectedIds);
  const elements = useBoardState((s) => s.elements);
  const selected = elements.filter((e) => selectedIds.includes(e.id));

  const drawing = tool !== 'select' && tool !== 'hand';
  if (!drawing && selected.length === 0) return null;

  const types = drawing ? [tool] : selected.map((e) => e.type);
  const canFill = drawing ? ['rectangle', 'ellipse', 'diamond'].includes(tool) : selected.some(isShape);
  const hasText = drawing ? tool === 'text' || canFill : selected.some((e) => e.type === 'text' || isShape(e));
  const hasStrokeStyle = !types.every((t) => t === 'text' || t === 'pen');
  const hasWidth = !types.every((t) => t === 'text');

  return (
    <aside className="style-panel" aria-label="Style">
      <Group label="Stroke">
        {STROKES.map((c) => (
          <Swatch key={c.value} color={c.value} name={c.name} active={style.stroke === c.value} onPick={() => store.setStyle({ stroke: c.value })} />
        ))}
      </Group>

      {canFill && (
        <Group label="Fill">
          {FILLS.map((c) => (
            <Swatch key={c.value} color={c.value} name={c.name} active={style.fill === c.value} onPick={() => store.setStyle({ fill: c.value })} />
          ))}
        </Group>
      )}

      {hasWidth && (
        <Group label="Stroke width">
          {WIDTHS.map((w) => (
            <Choice key={w.value} active={style.strokeWidth === w.value} label={w.name} onPick={() => store.setStyle({ strokeWidth: w.value })}>
              <svg width="22" height="22" aria-hidden>
                <line x1="3" y1="11" x2="19" y2="11" stroke="currentColor" strokeWidth={w.value + 0.5} strokeLinecap="round" />
              </svg>
            </Choice>
          ))}
        </Group>
      )}

      {hasStrokeStyle && (
        <Group label="Stroke style">
          {STYLES.map((s) => (
            <Choice key={s.value} active={style.strokeStyle === s.value} label={s.name} onPick={() => store.setStyle({ strokeStyle: s.value })}>
              <svg width="22" height="22" aria-hidden>
                <line
                  x1="3"
                  y1="11"
                  x2="19"
                  y2="11"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeDasharray={s.value === 'dashed' ? '5 4' : s.value === 'dotted' ? '0 4' : undefined}
                />
              </svg>
            </Choice>
          ))}
        </Group>
      )}

      {hasText && (
        <Group label="Font size">
          {FONT_SIZES.map((f) => (
            <Choice key={f.value} active={style.fontSize === f.value} label={`Font size ${f.name}`} onPick={() => store.setStyle({ fontSize: f.value })}>
              <span className="choice-text">{f.name}</span>
            </Choice>
          ))}
        </Group>
      )}

      <div className="panel-group">
        <label className="panel-label" htmlFor="opacity">
          Opacity <span className="muted">{Math.round(style.opacity * 100)}%</span>
        </label>
        <input
          id="opacity"
          type="range"
          min={10}
          max={100}
          step={10}
          value={Math.round(style.opacity * 100)}
          onPointerDown={() => store.begin()}
          onPointerUp={() => store.end()}
          onChange={(e) => store.setStyle({ opacity: Number(e.target.value) / 100 })}
        />
      </div>

      {selected.length > 0 && (
        <div className="panel-group">
          <span className="panel-label">Actions</span>
          <div className="panel-row">
            <IconButton label="Send to back ( Ctrl+[ )" onClick={() => store.reorder('back')} icon={Icons.back} />
            <IconButton label="Bring to front ( Ctrl+] )" onClick={() => store.reorder('front')} icon={Icons.front} />
            <IconButton label="Duplicate ( Ctrl+D )" onClick={() => store.duplicateSelected()} icon={Icons.copy} />
            <IconButton label="Delete ( Del )" onClick={() => store.deleteSelected()} icon={Icons.trash} danger />
          </div>
          {selected.length === 1 && isLinear(selected[0]) && (
            <p className="panel-hint">Drag an end onto a shape to attach it. Attached arrows follow the shape.</p>
          )}
        </div>
      )}
    </aside>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="panel-group" role="group" aria-label={label}>
      <span className="panel-label">{label}</span>
      <div className="panel-row">{children}</div>
    </div>
  );
}

function Swatch({ color, name, active, onPick }: { color: string; name: string; active: boolean; onPick: () => void }) {
  return (
    <button className={`swatch${color === 'transparent' ? ' none' : ''}`} aria-pressed={active} aria-label={name} title={name} onClick={onPick}>
      <span style={{ background: color }} />
    </button>
  );
}

function Choice({ active, label, onPick, children }: { active: boolean; label: string; onPick: () => void; children: React.ReactNode }) {
  return (
    <button className="choice" aria-pressed={active} aria-label={label} title={label} onClick={onPick}>
      {children}
    </button>
  );
}

function IconButton({ label, onClick, icon, danger }: { label: string; onClick: () => void; icon: React.ReactNode; danger?: boolean }) {
  return (
    <button className={`choice${danger ? ' danger' : ''}`} aria-label={label} title={label} onClick={onClick}>
      {icon}
    </button>
  );
}
