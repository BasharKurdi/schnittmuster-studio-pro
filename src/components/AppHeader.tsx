import React from 'react';

export type AppArea = 'studio' | 'assembler' | 'workspace';

export interface AppHeaderProps {
  activeArea: AppArea;
  onNavigate: (area: AppArea) => void;
  rightSlot?: React.ReactNode;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  activeArea,
  onNavigate,
  rightSlot,
}) => {
  const navBtnClass = (isActive: boolean) =>
    `h-8 px-2 sm:px-3 rounded-lg text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
      isActive
        ? 'bg-[var(--primary)] text-[var(--primary-foreground)] shadow-sm'
        : 'text-[var(--foreground)]/80 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
    }`;

  return (
    <header
      className="h-14 px-2.5 sm:px-4 border-b border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] flex items-center justify-between gap-1.5 sm:gap-2 shrink-0 overflow-x-hidden"
      dir="rtl"
    >
      {/* Brand */}
      <div className="flex items-center gap-2 min-w-0 shrink-0">
        <img
          src="/icons/logo.jpg"
          alt="الكردي للخياطة"
          className="w-8 h-8 rounded-md object-cover border border-[var(--border)] bg-white shrink-0"
        />
        <span className="hidden sm:inline text-sm font-semibold tracking-tight whitespace-nowrap">
          الكردي للخياطة
        </span>
      </div>

      {/* Unified Area Switcher (Direct 1-click transitions between all areas) */}
      <nav className="flex items-center gap-1 min-w-0 overflow-x-auto no-scrollbar" aria-label="التنقل الرئيسي">
        <button
          type="button"
          onClick={() => onNavigate('studio')}
          className={navBtnClass(activeArea === 'studio')}
        >
          الاستوديو
        </button>
        <button
          type="button"
          onClick={() => onNavigate('assembler')}
          className={navBtnClass(activeArea === 'assembler')}
        >
          مُجمّع الباترون
        </button>
        <button
          type="button"
          onClick={() => onNavigate('workspace')}
          className={navBtnClass(activeArea === 'workspace')}
        >
          الأرشيف والمواعيد
        </button>
        <span className="h-4 w-px bg-[var(--border)] mx-0.5 shrink-0" aria-hidden="true" />
        <a
          href="/trainer"
          className="h-8 px-2 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-medium text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] inline-flex items-center whitespace-nowrap shrink-0"
        >
          ورشة الأجزاء<span className="hidden sm:inline">&nbsp;(/trainer)</span>
        </a>
      </nav>

      {/* Optional compact action slot */}
      <div className="flex items-center gap-1.5 shrink-0">
        {rightSlot}
      </div>
    </header>
  );
};

export default AppHeader;
