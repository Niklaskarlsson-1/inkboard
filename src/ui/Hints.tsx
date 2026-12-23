import { useState } from 'react';

const TIP_KEY = 'inkboard:touch-tip';

const isTouch = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

function tipSeen() {
  try {
    return localStorage.getItem(TIP_KEY) !== null;
  } catch {
    return true;
  }
}

/** Short messages for first-time visitors: what the example is, and how to move around by touch. */
export function Hints({ example, onClear }: { example: boolean; onClear: () => void }) {
  const [tip, setTip] = useState(() => isTouch() && !tipSeen());
  if (!example && !tip) return null;

  const dismissTip = () => {
    setTip(false);
    try {
      localStorage.setItem(TIP_KEY, 'seen');
    } catch {
      // Storage blocked: the tip simply comes back next time.
    }
  };

  return (
    <div className="hints">
      {tip && (
        <p className="hint">
          Drag with two fingers to move, pinch to zoom. <button onClick={dismissTip}>Got it</button>
        </p>
      )}
      {example && (
        <p className="hint">
          This is an example. <button onClick={onClear}>Clear and start drawing</button>
        </p>
      )}
    </div>
  );
}
