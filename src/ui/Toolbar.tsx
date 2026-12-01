import { useBoardState, useStore } from '../model/context.tsx';
import type { Tool } from '../model/types.ts';
import { Icons } from './icons.tsx';

export const TOOLS: { tool: Tool; label: string; key: string }[] = [
  { tool: 'select', label: 'Select', key: 'V' },
  { tool: 'hand', label: 'Pan', key: 'H' },
  { tool: 'rectangle', label: 'Rectangle', key: 'R' },
  { tool: 'ellipse', label: 'Ellipse', key: 'O' },
  { tool: 'diamond', label: 'Diamond', key: 'D' },
  { tool: 'arrow', label: 'Arrow', key: 'A' },
  { tool: 'line', label: 'Line', key: 'L' },
  { tool: 'pen', label: 'Pen', key: 'P' },
  { tool: 'text', label: 'Text', key: 'T' },
];

export function Toolbar() {
  const store = useStore();
  const tool = useBoardState((s) => s.tool);
  const locked = useBoardState((s) => s.toolLocked);

  return (
    <div className="toolbar" role="toolbar" aria-label="Tools">
      <button
        className="tool-btn"
        aria-pressed={locked}
        onClick={() => store.set({ toolLocked: !locked })}
        title={locked ? 'Tool locked: stays active after drawing' : 'Lock tool: keep drawing with it'}
        aria-label="Keep the tool active after drawing"
      >
        {locked ? Icons.lock : Icons.unlock}
      </button>
      <span className="toolbar-sep" aria-hidden />
      {TOOLS.map((t) => (
        <button
          key={t.tool}
          className="tool-btn"
          aria-pressed={tool === t.tool}
          aria-label={`${t.label} (${t.key})`}
          title={`${t.label} — ${t.key}`}
          onClick={() => store.set({ tool: t.tool, editingId: null })}
        >
          {Icons[t.tool as keyof typeof Icons]}
          <span className="tool-key" aria-hidden>
            {t.key}
          </span>
        </button>
      ))}
    </div>
  );
}
