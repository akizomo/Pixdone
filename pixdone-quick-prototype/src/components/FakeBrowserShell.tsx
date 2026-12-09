import { useState, type ReactNode } from 'react';
import type { MockPage } from '../data/mockPages';
import { MOCK_PAGES } from '../data/mockPages';
import './FakeBrowserShell.css';

interface FakeBrowserShellProps {
  page: MockPage;
  onChangePage: (page: MockPage) => void;
  onRightClick: (x: number, y: number, selectedText: string) => void;
  children: ReactNode;
}

export function FakeBrowserShell({
  page,
  onChangePage,
  onRightClick,
  children,
}: FakeBrowserShellProps) {
  const [showTabs, setShowTabs] = useState(false);

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const selection = window.getSelection()?.toString() ?? '';
    onRightClick(e.clientX, e.clientY, selection);
  };

  return (
    <div className="pq-browser" onContextMenu={handleContextMenu}>
      <div className="pq-browser__chrome">
        <div className="pq-browser__tabs">
          <div className="pq-browser__tab pq-browser__tab--active">
            <span className="pq-browser__tab-favicon" aria-hidden>◆</span>
            {page.siteName}
          </div>
          <button
            type="button"
            className="pq-browser__tab pq-browser__tab--new"
            onClick={() => setShowTabs((v) => !v)}
            title="Switch mock page"
          >
            + mock pages
          </button>
          {showTabs ? (
            <div className="pq-browser__tab-picker">
              {MOCK_PAGES.map((p) => (
                <button
                  key={p.url}
                  type="button"
                  className="pq-browser__tab-option"
                  onClick={() => {
                    onChangePage(p);
                    setShowTabs(false);
                  }}
                >
                  {p.siteName} — {p.title}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <div className="pq-browser__bar">
          <span className="pq-browser__nav">⟵</span>
          <span className="pq-browser__nav">⟶</span>
          <span className="pq-browser__nav">↻</span>
          <div className="pq-browser__url">
            <span className="pq-browser__lock" aria-hidden>🔒</span>
            {page.url}
          </div>
        </div>
      </div>

      <div className="pq-browser__viewport">
        <article className="pq-browser__article">
          <header className="pq-browser__site">{page.siteName}</header>
          <h1 className="pq-browser__title">{page.title}</h1>
          <div className="pq-browser__hint">
            Try: select any paragraph below → right-click → <em>Add to PixDone</em> (pattern D).
            Or right-click without a selection (pattern C).
          </div>
          {page.body.map((p, i) => (
            <p key={i} className="pq-browser__p">
              {p}
            </p>
          ))}
        </article>
        {children}
      </div>
    </div>
  );
}
