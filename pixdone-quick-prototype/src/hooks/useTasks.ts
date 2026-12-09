import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Task } from '../types';
import { SEED_TASKS } from '../data/seedTasks';

const STORAGE_KEY = 'pixdone-quick-prototype.tasks.v1';

function load(): Task[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return SEED_TASKS;
    const parsed = JSON.parse(raw) as Task[];
    if (!Array.isArray(parsed)) return SEED_TASKS;
    return parsed;
  } catch {
    return SEED_TASKS;
  }
}

function save(tasks: Task[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  } catch {
    // ignore
  }
}

export function useTasks() {
  const [tasks, setTasks] = useState<Task[]>(() => load());

  useEffect(() => {
    save(tasks);
  }, [tasks]);

  const addTask = useCallback((input: Omit<Task, 'id' | 'completed' | 'createdAt'>) => {
    const task: Task = {
      ...input,
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      completed: false,
      createdAt: Date.now(),
    };
    setTasks((prev) => [...prev, task]);
    console.log('sound:taskAdd');
    return task;
  }, []);

  const completeTask = useCallback((taskId: string) => {
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, completed: true } : t)));
    console.log('sound:taskComplete');
  }, []);

  const removeTask = useCallback((taskId: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
  }, []);

  const updateTask = useCallback(
    (taskId: string, fields: Partial<Omit<Task, 'id' | 'createdAt'>>) => {
      setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, ...fields } : t)));
      console.log('sound:taskEdit');
    },
    [],
  );

  const activeTasks = useMemo(() => tasks.filter((t) => !t.completed), [tasks]);

  const resetToSeeds = useCallback(() => {
    setTasks(SEED_TASKS);
  }, []);

  return { tasks, activeTasks, addTask, updateTask, completeTask, removeTask, resetToSeeds };
}
