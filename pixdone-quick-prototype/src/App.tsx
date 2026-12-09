import { useCallback, useEffect, useRef, useState } from 'react';
import { FakeBrowserShell } from './components/FakeBrowserShell';
import { QuickPanel } from './components/QuickPanel';
import { ContextMenu } from './components/ContextMenu';
import { useTasks } from './hooks/useTasks';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { DEFAULT_LIST_ID } from './data/lists';
import { MOCK_PAGES, type MockPage } from './data/mockPages';
import type { AddTaskDraft, Task } from './types';
import { makeSiteLink } from './utils/description';
import './App.css';

type AddTrigger = 'n-key' | 'ctx-plain' | 'ctx-selection';

const PANEL_W = 340;
const PANEL_H_MIN = 200;

function makeDraft(trigger: AddTrigger, ctx: { page: MockPage; selection?: string }): AddTaskDraft {
  const siteLink = makeSiteLink(ctx.page.siteName, ctx.page.url);
  const base: AddTaskDraft = {
    title: '',
    description: siteLink, // attach current tab by default
    dueDate: 'today',
    listId: DEFAULT_LIST_ID,
    focusTitle: true,
  };
  if (trigger === 'ctx-plain') {
    return { ...base, title: ctx.page.title };
  }
  if (trigger === 'ctx-selection') {
    return { ...base, title: (ctx.selection ?? '').trim() };
  }
  return base;
}

function draftFromTask(task: Task): AddTaskDraft {
  return {
    title: task.title,
    description: task.description,
    dueDate: task.dueDate,
    listId: task.listId,
    focusTitle: true,
  };
}

function playFighterPunch(el: HTMLElement) {
  const ce = window.taskAnimationEffects?.comicEffects;
  if (!ce) return;
  try {
    ce.playEffect('fighter', el, el.getBoundingClientRect());
  } catch (err) {
    console.error('fighter punch failed', err);
  }
}

function anchorAboveRight(mouseX: number, mouseY: number): { x: number; y: number } {
  const GAP = 12;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let x = mouseX + GAP;
  let y = mouseY - PANEL_H_MIN - GAP;
  if (x + PANEL_W > vw - 8) x = Math.max(8, vw - PANEL_W - 8);
  if (y < 8) y = mouseY + GAP;
  if (y + PANEL_H_MIN > vh - 8) y = Math.max(8, vh - PANEL_H_MIN - 8);
  return { x, y };
}

export function App() {
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelPos, setPanelPos] = useState<{ x: number; y: number }>({ x: 100, y: 100 });
  const [page, setPage] = useState<MockPage>(MOCK_PAGES[0]);
  const [addDraft, setAddDraft] = useState<AddTaskDraft | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; selection: string } | null>(null);
  const { activeTasks, addTask, updateTask, completeTask, removeTask } = useTasks();
  const mouseRef = useRef({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
  const panelElRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.TaskAnimationEffects && !window.taskAnimationEffects) {
      window.taskAnimationEffects = new window.TaskAnimationEffects();
    }
  }, []);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      mouseRef.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  const openPanelAt = useCallback((x: number, y: number) => {
    setPanelPos(anchorAboveRight(x, y));
    setPanelOpen(true);
  }, []);

  const openNewTask = useCallback(
    (trigger: AddTrigger, opts?: { selection?: string; at?: { x: number; y: number } }) => {
      const anchor = opts?.at ?? mouseRef.current;
      setPanelPos(anchorAboveRight(anchor.x, anchor.y));
      setPanelOpen(true);
      setEditingId(null);
      setAddDraft(makeDraft(trigger, { page, selection: opts?.selection }));
    },
    [page],
  );

  const openEditTask = useCallback((task: Task) => {
    setEditingId(task.id);
    setAddDraft(draftFromTask(task));
  }, []);

  const closeForm = useCallback(() => {
    setAddDraft(null);
    setEditingId(null);
  }, []);

  const submitTask = useCallback(
    (t: Omit<Task, 'id' | 'completed' | 'createdAt'>) => {
      if (editingId) {
        updateTask(editingId, t);
      } else {
        addTask(t);
      }
      setAddDraft(null);
      setEditingId(null);
    },
    [addTask, updateTask, editingId],
  );

  const handleComplete = useCallback(
    (taskId: string, el: HTMLElement) => {
      playFighterPunch(el);
      completeTask(taskId);
      window.setTimeout(() => removeTask(taskId), 1500);
    },
    [completeTask, removeTask],
  );

  const onRightClick = useCallback((x: number, y: number, selection: string) => {
    setCtxMenu({ x, y, selection });
  }, []);

  const handleCtxAdd = useCallback(() => {
    if (!ctxMenu) return;
    const selected = ctxMenu.selection.trim();
    openNewTask(selected ? 'ctx-selection' : 'ctx-plain', {
      selection: selected,
      at: { x: ctxMenu.x, y: ctxMenu.y },
    });
    setCtxMenu(null);
  }, [ctxMenu, openNewTask]);

  useEffect(() => {
    if (!panelOpen) return;
    const handler = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panelElRef.current?.contains(t)) return;
      const ctxEl = document.querySelector('.pq-ctx');
      if (ctxEl?.contains(t)) return;
      // don't close on popover clicks (they render outside the panel)
      const popEl = document.querySelector('.pq-popover');
      if (popEl?.contains(t)) return;
      setPanelOpen(false);
      setAddDraft(null);
      setEditingId(null);
    };
    const id = window.setTimeout(() => {
      document.addEventListener('mousedown', handler);
    }, 0);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('mousedown', handler);
    };
  }, [panelOpen]);

  useKeyboardShortcuts({
    onTogglePanel: () => {
      if (panelOpen) {
        setPanelOpen(false);
        setAddDraft(null);
        setEditingId(null);
      } else {
        openPanelAt(mouseRef.current.x, mouseRef.current.y);
      }
    },
    onOpenNewTask: () => openNewTask('n-key'),
    onSmashByIndex: (i) => {
      if (addDraft) return;
      const task = activeTasks[i];
      if (!task) return;
      const el = document.querySelector<HTMLLIElement>(`[data-task-id="${task.id}"]`);
      if (el) handleComplete(task.id, el);
    },
    onEscape: () => {
      if (addDraft) closeForm();
      else if (panelOpen) setPanelOpen(false);
    },
    isInputFocused: false,
  });

  return (
    <div className="pq-app">
      <FakeBrowserShell page={page} onChangePage={setPage} onRightClick={onRightClick}>
        <div />
      </FakeBrowserShell>

      <QuickPanel
        ref={panelElRef}
        open={panelOpen}
        position={panelPos}
        tasks={activeTasks}
        addDraft={addDraft}
        editingId={editingId}
        onCloseForm={closeForm}
        onUpdateDraft={setAddDraft}
        onSubmit={submitTask}
        onComplete={handleComplete}
        onOpenNew={() => openNewTask('n-key')}
        onEditTask={openEditTask}
        onDeleteTask={(taskId) => {
          removeTask(taskId);
          if (editingId === taskId) closeForm();
        }}
        onClosePanel={() => {
          setPanelOpen(false);
          setAddDraft(null);
          setEditingId(null);
        }}
        currentPage={page}
      />

      {ctxMenu ? (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          hasSelection={ctxMenu.selection.trim().length > 0}
          onAdd={handleCtxAdd}
          onClose={() => setCtxMenu(null)}
        />
      ) : null}
    </div>
  );
}
