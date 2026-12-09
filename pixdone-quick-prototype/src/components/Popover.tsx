import { useEffect, useRef, type ReactNode } from 'react';
import './Popover.css';

interface PopoverProps {
  anchorRef: React.RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}

export function Popover({ anchorRef, open, onClose, children }: PopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      const t = e.target as Node;
      if (popoverRef.current?.contains(t)) return;
      if (anchorRef.current?.contains(t)) return;
      onClose();
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open, onClose, anchorRef]);

  if (!open || !anchorRef.current) return null;

  const rect = anchorRef.current.getBoundingClientRect();
  const style: React.CSSProperties = {
    position: 'fixed',
    top: rect.bottom + 6,
    left: rect.left,
    zIndex: 10001,
  };

  return (
    <div ref={popoverRef} className="pq-popover" style={style} role="menu">
      {children}
    </div>
  );
}

interface PopoverItemProps {
  children: ReactNode;
  onSelect: () => void;
  active?: boolean;
  icon?: ReactNode;
}

export function PopoverItem({ children, onSelect, active, icon }: PopoverItemProps) {
  return (
    <button
      type="button"
      className={`pq-popover__item${active ? ' pq-popover__item--active' : ''}`}
      onClick={() => {
        console.log('sound:buttonClick');
        onSelect();
      }}
      role="menuitem"
    >
      {icon ? <span className="pq-popover__icon">{icon}</span> : null}
      <span>{children}</span>
    </button>
  );
}
