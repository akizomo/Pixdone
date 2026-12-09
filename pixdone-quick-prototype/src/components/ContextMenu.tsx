import { useEffect, useRef } from 'react';
import './ContextMenu.css';

interface ContextMenuProps {
  x: number;
  y: number;
  hasSelection: boolean;
  onAdd: () => void;
  onClose: () => void;
}

export function ContextMenu({ x, y, hasSelection, onAdd, onClose }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      onClose();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose]);

  const style: React.CSSProperties = {
    position: 'fixed',
    left: x,
    top: y,
    zIndex: 9500,
  };

  return (
    <div ref={ref} className="pq-ctx" style={style} role="menu">
      <div className="pq-ctx__item pq-ctx__item--disabled">Back</div>
      <div className="pq-ctx__item pq-ctx__item--disabled">Reload</div>
      <div className="pq-ctx__sep" />
      <button
        type="button"
        className="pq-ctx__item pq-ctx__item--pixdone"
        onClick={() => {
          console.log('sound:buttonClick');
          onAdd();
        }}
        role="menuitem"
      >
        <span className="pq-ctx__icon" aria-hidden>▸</span>
        Add to PixDone
        {hasSelection ? <span className="pq-ctx__hint">with selection</span> : null}
      </button>
      <div className="pq-ctx__sep" />
      <div className="pq-ctx__item pq-ctx__item--disabled">View page source</div>
    </div>
  );
}
