import type { ReactNode } from 'react';
import './Chip.css';

interface ChipProps {
  children: ReactNode;
  selected?: boolean;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  icon?: ReactNode;
}

export function Chip({ children, selected = false, onClick, icon }: ChipProps) {
  return (
    <button
      type="button"
      className={`pq-chip${selected ? ' pq-chip--selected' : ''}`}
      onClick={onClick}
    >
      {icon ? <span className="pq-chip__icon">{icon}</span> : null}
      <span className="pq-chip__label">{children}</span>
    </button>
  );
}
