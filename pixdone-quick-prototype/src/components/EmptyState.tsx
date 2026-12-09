import './EmptyState.css';

interface EmptyStateProps {
  onAdd: () => void;
}

export function EmptyState({ onAdd }: EmptyStateProps) {
  return (
    <div className="pq-empty">
      <div className="pq-empty__char" aria-hidden>
        <div className="pq-empty__body" />
        <div className="pq-empty__z">z</div>
        <div className="pq-empty__z pq-empty__z--sm">z</div>
      </div>
      <div className="pq-empty__title pd-pixel">No quick tasks</div>
      <div className="pq-empty__sub">Press <kbd>n</kbd> or click below to capture one.</div>
      <button
        type="button"
        className="pq-empty__cta"
        onClick={() => {
          console.log('sound:taskAdd');
          onAdd();
        }}
      >
        + Add your first task
      </button>
    </div>
  );
}
