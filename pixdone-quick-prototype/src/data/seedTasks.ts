import type { Task } from '../types';

export const SEED_TASKS: Task[] = [
  {
    id: 'seed-1',
    title: 'Review design spec',
    description: 'Check the latest Figma draft before the afternoon sync.',
    dueDate: 'today',
    listId: 'my-tasks',
    completed: false,
    createdAt: Date.now() - 5000,
  },
  {
    id: 'seed-2',
    title: 'Reply to Anna about the PR',
    description: '',
    dueDate: 'today',
    listId: 'my-tasks',
    completed: false,
    createdAt: Date.now() - 4000,
  },
  {
    id: 'seed-3',
    title: 'Buy milk',
    description: 'Whole milk, 1L.',
    dueDate: 'tomorrow',
    listId: 'shopping',
    completed: false,
    createdAt: Date.now() - 3000,
  },
];
