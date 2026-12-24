import type { FC } from 'react';

export type WorkspaceTab = 'translate' | 'compare' | 'interlinear' | 'history';

interface HeaderProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onReset: () => void;
  comparisonCount: number;
  interlinearCount: number;
  historyCount: number;
}

export const Header: FC<HeaderProps> = ({
  activeTab,
  onSelectTab,
  onReset,
  comparisonCount,
  interlinearCount,
  historyCount,
}) => {
  const navItems: Array<{ id: WorkspaceTab; label: string; count?: number }> = [
    { id: 'translate', label: 'Перевод' },
    { id: 'compare', label: 'Сравнение', count: comparisonCount > 0 ? comparisonCount : undefined },
    { id: 'interlinear', label: 'Подстрочник', count: interlinearCount > 0 ? interlinearCount : undefined },
    { id: 'history', label: 'История', count: historyCount > 0 ? historyCount : undefined },
  ];

  return (
    <header className="sticky top-0 z-30 bg-[#0D281F] border-b border-[#2D604D]">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-[70px] flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('translate')}
          className="text-2xl font-bold tracking-tight text-[#FFFFFF] hover:text-[#6EE7B7] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#6EE7B7]"
        >
          Skaidri
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav aria-label="Основные разделы" className="hidden md:flex items-center gap-7">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-2 text-[15px] font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#6EE7B7] ${
                  isActive ? 'text-[#FFFFFF]' : 'text-[#BBD4C9] hover:text-[#FFFFFF]'
                }`}
              >
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span className="ml-1.5 font-mono text-sm text-[#6EE7B7] tabular-nums">
                    {item.count}
                  </span>
                )}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 right-0 -bottom-[19px] h-[3px] bg-[#6EE7B7]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <button
          type="button"
          onClick={onReset}
          className="px-4 py-2.5 text-[15px] font-semibold text-[#FFFFFF] bg-[#1B8A5A] hover:bg-[#22A36B] rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6EE7B7]"
        >
          Новый перевод
        </button>
      </div>

      {/* Compact mobile tab row */}
      <nav
        aria-label="Мобильная навигация"
        className="md:hidden flex items-center gap-1.5 px-3 pb-2.5 overflow-x-auto border-t border-[#2D604D] pt-2"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`px-3 py-1.5 text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-[#184534] text-[#6EE7B7]'
                  : 'text-[#BBD4C9] hover:bg-[#184132] hover:text-[#FFFFFF]'
              }`}
            >
              {item.label}
              {item.count !== undefined ? ` (${item.count})` : ''}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
