export type ListId = string;

export interface TaskList {
  id: ListId;
  name: string;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  dueDate: 'today' | 'tomorrow' | null;
  listId: ListId;
  completed: boolean;
  createdAt: number;
}

export interface AddTaskDraft {
  title: string;
  description: string;
  dueDate: Task['dueDate'];
  listId: ListId;
  focusTitle: boolean;
}

declare global {
  interface Window {
    TaskAnimationEffects?: new () => {
      comicEffects: {
        playEffect: (
          effectType: string,
          taskElement: HTMLElement,
          rect: DOMRect | { left: number; top: number; width: number; height: number },
        ) => void;
      };
    };
    taskAnimationEffects?: {
      comicEffects: {
        playEffect: (
          effectType: string,
          taskElement: HTMLElement,
          rect: DOMRect | { left: number; top: number; width: number; height: number },
        ) => void;
      };
    };
  }
}
