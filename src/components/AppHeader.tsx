import type { ReactNode } from 'react';

interface AppHeaderProps {
  onHome?: () => void;
  navLinks?: Array<{ href: string; label: string }>;
  rightSlot?: ReactNode;
}

export function AppHeader({ onHome, navLinks, rightSlot }: AppHeaderProps) {
  return (
    <header className="app-header">
      <div className="app-header-inner">
        <button
          type="button"
          className="brand-link"
          onClick={onHome}
          aria-label="ChalkTalk Home"
        >
          <span className="brand-mark" aria-hidden="true">CT</span>
          <span>ChalkTalk</span>
        </button>

        {navLinks && navLinks.length > 0 && (
          <nav className="header-nav" aria-label="Primary navigation">
            {navLinks.map((item) => (
              <a key={item.href} href={item.href}>
                {item.label}
              </a>
            ))}
          </nav>
        )}

        {rightSlot && <div className="header-actions">{rightSlot}</div>}
      </div>
    </header>
  );
}
