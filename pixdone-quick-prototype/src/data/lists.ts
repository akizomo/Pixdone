import type { TaskList } from '../types';

export const LISTS: TaskList[] = [
  { id: 'my-tasks', name: 'My Tasks' },
  { id: 'shopping', name: 'Shopping' },
  { id: 'ideas', name: 'Ideas' },
];

export const DEFAULT_LIST_ID = LISTS[0].id;

export function listName(id: string): string {
  return LISTS.find((l) => l.id === id)?.name ?? 'My Tasks';
}
