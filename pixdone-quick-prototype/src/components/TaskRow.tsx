import { forwardRef } from 'react';
import type { Task } from '../types';
import { listName } from '../data/lists';
import { formatDescription } from '../utils/description';
import './TaskRow.css';

interface TaskRowProps {
  index: number;
  task: Task;
  onComplete: (taskId: string) => void;
  onEdit: (task: Task) => void;
}

export const TaskRow = forwardRef<HTMLLIElement, TaskRowProps>(function TaskRow(
  { index, task, onComplete, onEdit },
  ref,
) {
  const showShortcut = index < 5;
  const shortcutNumber = index + 1;

  return (
    <li className="pq-task" ref={ref} data-task-id={task.id}>
      <span className="pq-task__check-zone" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="pq-task__check"
          aria-label={`Complete task ${task.title}`}
          onClick={() => onComplete(task.id)}
        />
      </span>
      <button
        type="button"
        className="pq-task__body"
        onClick={() => {
          console.log('sound:taskEdit');
          onEdit(task);
        }}
      >
        <span className="pq-task__title">{task.title || <em>Untitled</em>}</span>
        {task.description ? (
          <span className="pq-task__desc">{formatDescription(task.description)}</span>
        ) : null}
        <span className="pq-task__meta">
          {task.dueDate ? (
            <span className="pq-task__badge">
              <span className="pq-task__badge-icon">▸</span>
              {task.dueDate === 'today' ? 'Today' : 'Tomorrow'}
            </span>
          ) : null}
          <span className="pq-task__list-tag">
            <span className="pq-task__list-icon">▤</span>
            {listName(task.listId)}
          </span>
        </span>
      </button>
      {showShortcut ? (
        <kbd className="pq-task__shortcut" aria-label={`Shortcut ${shortcutNumber}`}>
          {shortcutNumber}
        </kbd>
      ) : null}
    </li>
  );
});
