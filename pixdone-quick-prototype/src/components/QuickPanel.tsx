import { forwardRef, useRef, useState } from 'react';
import type { Task, AddTaskDraft } from '../types';
import type { MockPage } from '../data/mockPages';
import { TaskRow } from './TaskRow';
import { AddTaskForm } from './AddTaskForm';
import { EmptyState } from './EmptyState';
import './QuickPanel.css';

interface QuickPanelProps {
  open: boolean;
  position: { x: number; y: number };
  tasks: Task[];
  addDraft: AddTaskDraft | null;
  editingId: string | null;
  onCloseForm: () => void;
  onUpdateDraft: (draft: AddTaskDraft) => void;
  onSubmit: (task: Omit<Task, 'id' | 'completed' | 'createdAt'>) => void;
  onComplete: (taskId: string, el: HTMLElement) => void;
  onOpenNew: () => void;
  onEditTask: (task: Task) => void;
  onDeleteTask: (taskId: string) => void;
  onClosePanel: () => void;
  currentPage: MockPage;
}

export const QuickPanel = forwardRef<HTMLDivElement, QuickPanelProps>(function QuickPanel(
  {
    open,
    position,
    tasks,
    addDraft,
    editingId,
    onCloseForm,
    onUpdateDraft,
    onSubmit,
    onComplete,
    onOpenNew,
    onEditTask,
    onDeleteTask,
    onClosePanel,
    currentPage,
  },
  ref,
) {
  const rowRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const [helpOpen, setHelpOpen] = useState(false);

  const setRowRef = (id: string) => (el: HTMLLIElement | null) => {
    if (el) rowRefs.current.set(id, el);
    else rowRefs.current.delete(id);
  };

  const handleComplete = (taskId: string) => {
    const el = rowRefs.current.get(taskId);
    if (el) onComplete(taskId, el);
  };

  if (!open) return null;

  const isEditing = editingId !== null;
  const formMode = isEditing ? 'edit' : 'new';

  return (
    <div
      ref={ref}
      className="pq-panel"
      style={{ left: position.x, top: position.y }}
      role="dialog"
      aria-label="PixDone Quick"
    >
      <header className="pq-panel__header">
        <span className="pq-panel__brand">
          <span className="pq-panel__brand-mark" aria-hidden>▶</span>
          PixDone Quick
        </span>
        <button
          type="button"
          className="pq-panel__icon-btn"
          onClick={() => {
            console.log('sound:buttonClick');
            setHelpOpen((v) => !v);
          }}
          aria-label="Keyboard shortcuts"
          aria-expanded={helpOpen}
        >
          ?
        </button>
        <button
          type="button"
          className="pq-panel__icon-btn"
          onClick={() => {
            console.log('sound:taskCancel');
            onClosePanel();
          }}
          aria-label="Close"
        >
          ✕
        </button>
      </header>

      {helpOpen ? (
        <div className="pq-panel__help" role="region" aria-label="Keyboard shortcuts">
          <div className="pq-help__row">
            <kbd>⌘</kbd><kbd>⇧</kbd><kbd>D</kbd>
            <span>toggle panel</span>
          </div>
          <div className="pq-help__row">
            <kbd>n</kbd>
            <span>new task</span>
          </div>
          <div className="pq-help__row">
            <kbd>1</kbd>–<kbd>5</kbd>
            <span>smash task</span>
          </div>
          <div className="pq-help__row">
            <kbd>esc</kbd>
            <span>close</span>
          </div>
        </div>
      ) : null}

      <div className="pq-panel__body">
        {addDraft ? (
          <AddTaskForm
            mode={formMode}
            draft={addDraft}
            currentPage={currentPage}
            onChange={onUpdateDraft}
            onSubmit={onSubmit}
            onCancel={onCloseForm}
            onDelete={isEditing ? () => editingId && onDeleteTask(editingId) : undefined}
          />
        ) : tasks.length === 0 ? (
          <EmptyState onAdd={onOpenNew} />
        ) : (
          <>
            <ul className="pq-panel__list">
              {tasks.map((task, index) => (
                <TaskRow
                  key={task.id}
                  index={index}
                  task={task}
                  onComplete={handleComplete}
                  onEdit={onEditTask}
                  ref={setRowRef(task.id)}
                />
              ))}
            </ul>
            <button
              type="button"
              className="pq-panel__new"
              onClick={() => {
                console.log('sound:taskAdd');
                onOpenNew();
              }}
            >
              <span>+ Add a new task</span>
              <span className="pq-panel__kbd">n</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
});
