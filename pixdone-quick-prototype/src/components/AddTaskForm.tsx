import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LISTS, listName } from '../data/lists';
import { makeSiteLink } from '../utils/description';
import type { MockPage } from '../data/mockPages';
import type { AddTaskDraft, Task } from '../types';
import { Chip } from './Chip';
import { Popover, PopoverItem } from './Popover';
import './AddTaskForm.css';

interface AddTaskFormProps {
  mode: 'new' | 'edit';
  draft: AddTaskDraft;
  currentPage: MockPage;
  onChange: (draft: AddTaskDraft) => void;
  onSubmit: (task: Omit<Task, 'id' | 'completed' | 'createdAt'>) => void;
  onCancel: () => void;
  onDelete?: () => void;
}

function formatDue(due: AddTaskDraft['dueDate']): string {
  if (due === 'today') return 'Today';
  if (due === 'tomorrow') return 'Tomorrow';
  return 'No date';
}

export function AddTaskForm({
  mode,
  draft,
  currentPage,
  onChange,
  onSubmit,
  onCancel,
  onDelete,
}: AddTaskFormProps) {
  const titleRef = useRef<HTMLInputElement>(null);
  const dueAnchor = useRef<HTMLButtonElement>(null);
  const listAnchor = useRef<HTMLButtonElement>(null);
  const [dueOpen, setDueOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);

  useEffect(() => {
    if (draft.focusTitle) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            titleRef.current?.focus();
          });
        });
      });
    }
  }, [draft.focusTitle]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim() && !draft.description.trim()) return;
    onSubmit({
      title: draft.title.trim(),
      description: draft.description.trim(),
      dueDate: draft.dueDate,
      listId: draft.listId,
    });
  };

  const siteLink = makeSiteLink(currentPage.siteName, currentPage.url);
  const captureOn = draft.description.includes(siteLink);

  const toggleCapture = () => {
    if (captureOn) {
      console.log('sound:taskDelete');
      const next = draft.description.replace(siteLink, '').replace(/\n{3,}/g, '\n\n').trim();
      onChange({ ...draft, description: next, focusTitle: false });
    } else {
      console.log('sound:taskAdd');
      const next = draft.description ? `${draft.description}\n\n${siteLink}` : siteLink;
      onChange({ ...draft, description: next, focusTitle: false });
    }
  };

  return (
    <form className="pq-add-task" onSubmit={handleSubmit}>
      <input
        ref={titleRef}
        className="pq-add-task__title"
        placeholder={mode === 'edit' ? 'Task title' : 'New task…'}
        value={draft.title}
        onChange={(e) => onChange({ ...draft, title: e.target.value, focusTitle: false })}
      />
      <textarea
        className="pq-add-task__desc"
        placeholder="Description (optional) — supports [label](url)"
        rows={2}
        value={draft.description}
        onChange={(e) => onChange({ ...draft, description: e.target.value, focusTitle: false })}
      />

      <div className="pq-add-task__chips">
        <Chip
          icon={<span aria-hidden>▸</span>}
          selected={draft.dueDate !== null}
          onClick={(e) => {
            console.log('sound:buttonClick');
            dueAnchor.current = e.currentTarget;
            setDueOpen((v) => !v);
            setListOpen(false);
          }}
        >
          {formatDue(draft.dueDate)}
        </Chip>
        <Chip
          icon={<span aria-hidden>▤</span>}
          selected
          onClick={(e) => {
            console.log('sound:buttonClick');
            listAnchor.current = e.currentTarget;
            setListOpen((v) => !v);
            setDueOpen(false);
          }}
        >
          {listName(draft.listId)}
        </Chip>
        <button
          type="button"
          className={`pq-add-task__capture${captureOn ? ' pq-add-task__capture--on' : ''}`}
          onClick={toggleCapture}
          aria-pressed={captureOn}
          title={
            captureOn
              ? `Remove link to ${currentPage.siteName}`
              : `Attach link to ${currentPage.siteName}`
          }
        >
          <span className="pq-add-task__capture-mark" aria-hidden>
            {captureOn ? '✓' : '+'}
          </span>
          {captureOn ? 'Tab attached' : 'Capture this tab'}
        </button>
      </div>

      <div className="pq-add-task__actions">
        {mode === 'edit' && onDelete ? (
          <button
            type="button"
            className="pq-add-task__delete"
            onClick={() => {
              console.log('sound:taskDelete');
              onDelete();
            }}
          >
            Delete
          </button>
        ) : null}
        <button
          type="button"
          className="pq-add-task__cancel"
          onClick={() => {
            console.log('sound:taskCancel');
            onCancel();
          }}
        >
          Cancel
        </button>
        <button type="submit" className="pq-add-task__submit">
          {mode === 'edit' ? 'Save' : 'Add task'}
        </button>
      </div>

      <Popover anchorRef={dueAnchor} open={dueOpen} onClose={() => setDueOpen(false)}>
        <PopoverItem
          active={draft.dueDate === 'today'}
          onSelect={() => {
            onChange({ ...draft, dueDate: 'today', focusTitle: false });
            setDueOpen(false);
          }}
          icon={<span aria-hidden>●</span>}
        >
          Today
        </PopoverItem>
        <PopoverItem
          active={draft.dueDate === 'tomorrow'}
          onSelect={() => {
            onChange({ ...draft, dueDate: 'tomorrow', focusTitle: false });
            setDueOpen(false);
          }}
          icon={<span aria-hidden>○</span>}
        >
          Tomorrow
        </PopoverItem>
        <PopoverItem
          active={draft.dueDate === null}
          onSelect={() => {
            onChange({ ...draft, dueDate: null, focusTitle: false });
            setDueOpen(false);
          }}
          icon={<span aria-hidden>×</span>}
        >
          No date
        </PopoverItem>
      </Popover>

      <Popover anchorRef={listAnchor} open={listOpen} onClose={() => setListOpen(false)}>
        {LISTS.map((list) => (
          <PopoverItem
            key={list.id}
            active={draft.listId === list.id}
            onSelect={() => {
              onChange({ ...draft, listId: list.id, focusTitle: false });
              setListOpen(false);
            }}
            icon={<span aria-hidden>▤</span>}
          >
            {list.name}
          </PopoverItem>
        ))}
      </Popover>
    </form>
  );
}
