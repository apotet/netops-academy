import { Menu, Moon, Sun, X } from 'lucide-react';
import { useState } from 'react';

export type AcademySurface = 'overview' | 'map' | 'textbook' | 'practice' | 'progress';

const NAV_ITEMS: ReadonlyArray<{ id: AcademySurface; label: string }> = [
  { id: 'overview', label: 'Обзор' },
  { id: 'map', label: 'Карта' },
  { id: 'textbook', label: 'Учебник' },
  { id: 'practice', label: 'Практика' },
  { id: 'progress', label: 'Прогресс' },
];

export interface TopBarProps {
  surface: AcademySurface;
  dark: boolean;
  onNavigate: (surface: AcademySurface) => void;
  onToggleTheme: () => void;
}

export function TopBar({ surface, dark, onNavigate, onToggleTheme }: TopBarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const selectSurface = (next: AcademySurface) => {
    onNavigate(next);
    setMobileMenuOpen(false);
  };

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <a
          href="#overview"
          className="topbar-brand"
          onClick={(event) => {
            event.preventDefault();
            selectSurface('overview');
          }}
        >
          NetOps Academy
        </a>

        <nav className="topbar-nav" aria-label="Основные разделы Академии">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="topbar-link"
              aria-current={surface === item.id ? 'page' : undefined}
              onClick={() => selectSurface(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="topbar-actions">
          <button
            type="button"
            className="topbar-theme"
            onClick={onToggleTheme}
            aria-label={dark ? 'Переключить на светлую тему' : 'Переключить на тёмную тему'}
          >
            {dark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
            <span>{dark ? 'Светлая' : 'Тёмная'}</span>
          </button>

          <button
            type="button"
            className="topbar-menu-btn"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileMenuOpen ? 'Закрыть меню разделов' : 'Открыть меню разделов'}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
          >
            {mobileMenuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav id="mobile-nav-drawer" className="topbar-drawer" aria-label="Мобильная навигация">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="topbar-drawer-link"
              aria-current={surface === item.id ? 'page' : undefined}
              onClick={() => selectSurface(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      )}
    </header>
  );
}
