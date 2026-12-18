import React, { useState } from 'react';
import { Maximize2, Minus, X } from 'lucide-react';
import { wfClient } from '../ipc/client';
import { useAppStore } from '../stores/useAppStore';

export const WindowControls: React.FC = () => {
  const [hovered, setHovered] = useState(false);
  const focused = useAppStore((s) => s.focused);
  const activeTheme = useAppStore((s) => s.activeTheme);
  const setMaximized = useAppStore((s) => s.setMaximized);

  const styleVariant = activeTheme.layout.controlsStyle ?? 'standard-glyphs';
  const showGlyphs = styleVariant !== 'traffic-lights' || hovered;

  const btnStyle = (activeColor: string): React.CSSProperties => ({
    width: 'var(--wf-control-size)',
    height: 'var(--wf-control-size)',
    backgroundColor: focused ? activeColor : 'var(--wf-control-inactive)',
    color: 'var(--wf-control-glyph)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: 'none',
    padding: 0,
    cursor: 'pointer',
    flexShrink: 0,
  });

  const handleClose = () => void wfClient.window.close();
  const handleMin = () => void wfClient.window.minimize();
  const handleMax = async () => {
    const next = await wfClient.window.toggleMaximize();
    setMaximized(next);
  };

  return (
    <div
      data-testid="window-controls"
      data-controls-position={activeTheme.layout.controlsPosition}
      className="flex items-center shrink-0"
      style={{ gap: 'var(--wf-control-gap)' }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {styleVariant === 'traffic-lights' ? (
        <>
          <button
            type="button"
            aria-label="Close window"
            className="wf-control-dot wf-focusable"
            style={btnStyle('var(--wf-control-close)')}
            onClick={handleClose}
          >
            {showGlyphs && <X size={8} strokeWidth={2.6} />}
          </button>
          <button
            type="button"
            aria-label="Minimize window"
            className="wf-control-dot wf-focusable"
            style={btnStyle('var(--wf-control-minimize)')}
            onClick={handleMin}
          >
            {showGlyphs && <Minus size={8} strokeWidth={2.6} />}
          </button>
          <button
            type="button"
            aria-label="Maximize window"
            className="wf-control-dot wf-focusable"
            style={btnStyle('var(--wf-control-maximize)')}
            onClick={handleMax}
          >
            {showGlyphs && <Maximize2 size={7} strokeWidth={2.6} />}
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            aria-label="Minimize window"
            className="wf-control-dot wf-focusable"
            style={btnStyle('var(--wf-control-minimize)')}
            onClick={handleMin}
          >
            <Minus size={10} strokeWidth={2.2} />
          </button>
          <button
            type="button"
            aria-label="Maximize window"
            className="wf-control-dot wf-focusable"
            style={btnStyle('var(--wf-control-maximize)')}
            onClick={handleMax}
          >
            <Maximize2 size={9} strokeWidth={2.2} />
          </button>
          <button
            type="button"
            aria-label="Close window"
            className="wf-control-dot wf-focusable"
            style={btnStyle('var(--wf-control-close)')}
            onClick={handleClose}
          >
            <X size={10} strokeWidth={2.2} />
          </button>
        </>
      )}
    </div>
  );
};
