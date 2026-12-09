export interface MockPage {
  url: string;
  siteName: string;
  title: string;
  body: string[];
}

export const MOCK_PAGES: MockPage[] = [
  {
    url: 'https://news.example.com/ai-agents-2026',
    siteName: 'The Example Times',
    title: 'AI agents reshape how we manage small tasks',
    body: [
      'Researchers at several universities are showing that short-lived, scoped agents can assist users with administrative tasks without requiring full control over their desktops.',
      'Early user studies found that the most useful pattern was a keyboard-first side panel that collects tasks from multiple tabs — not unlike a lightweight inbox — while leaving completion to the user.',
      'Adoption has been strongest among knowledge workers who already rely on keyboard-driven tools and prefer not to switch apps for every small capture.',
    ],
  },
  {
    url: 'https://recipes.example.com/onepan-lemon-chicken',
    siteName: 'Example Kitchen',
    title: 'One-pan lemon chicken with herbs',
    body: [
      'A 25-minute sheet-pan dinner that uses a single lemon, a handful of thyme, and whatever chicken pieces you have on hand.',
      'Start by patting the chicken dry and seasoning generously with salt and pepper. Heat the oven to 220°C. Arrange the chicken skin-side up on a lined tray, scatter thinly sliced lemon and thyme around the pieces.',
      'Roast for 22 minutes or until the skin is deeply browned. Rest for 3 minutes before serving.',
    ],
  },
];

export const DEFAULT_PAGE_INDEX = 0;
