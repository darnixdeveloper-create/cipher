import React from 'react';
import {MessageSquare, Search, ShieldAlert, User} from 'lucide-react';
import type {AppTab} from '../types';

interface BottomNavProps {
  activeTab: AppTab;
  isAdmin: boolean;
  unreadTotal: number;
  onSelectTab: (tab: AppTab) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  isAdmin,
  unreadTotal,
  onSelectTab,
}) => {
  const tabs: Array<{
    id: AppTab;
    label: string;
    icon: React.ComponentType<{className?: string}>;
    badge?: number;
  }> = [
    {id: 'chats', label: 'Chats', icon: MessageSquare, badge: unreadTotal},
    {id: 'new-chat', label: 'Search', icon: Search},
    {id: 'profile', label: 'Profile', icon: User},
  ];

  if (isAdmin) {
    tabs.push({id: 'admin', label: 'Admin', icon: ShieldAlert});
  }

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200/80 dark:border-white/[0.08] bg-white/90 dark:bg-[#0B101E]/90 backdrop-blur-xl pb-safe"
    >
      <div
        className={`grid h-16 items-center ${isAdmin ? 'grid-cols-4' : 'grid-cols-3'}`}
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          const badgeCount = tab.badge ?? 0;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center min-h-[48px] gap-1 transition ${
                active
                  ? 'text-violet-600 dark:text-violet-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <div className="relative">
                <Icon className="h-5 w-5" aria-hidden="true" />
                {badgeCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-r from-violet-500 to-pink-500 text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-medium tracking-tight">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
