import { useState } from 'react';
import {
  Brain,
  Calculator,
  CalendarCheck,
  Compass,
  Download,
  FileSpreadsheet,
  History,
  LogOut,
  MessageSquare,
  Mic,
  Moon,
  Plus,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { Conversation } from '../types.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

export type WorkspaceTab =
  | 'voice'
  | 'chat'
  | 'history'
  | 'memory'
  | 'tasks'
  | 'projects'
  | 'data'
  | 'tools'
  | 'device'
  | 'settings';

interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onDeleteConversation: (id: string) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onExportBackup: () => void;
  openTasksCount: number;
  memoryCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  userEmail?: string | null;
  onSignOut?: () => void;
}

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: typeof MessageSquare;
}> = [
  { id: 'voice', label: 'Voice', icon: Mic },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'history', label: 'History', icon: History },
  { id: 'memory', label: 'Memory', icon: Brain },
  { id: 'device', label: 'Phone Actions', icon: ShieldCheck },
  { id: 'tasks', label: 'Tasks & Reminders', icon: CalendarCheck },
  { id: 'projects', label: 'Projects & Learning', icon: Compass },
  { id: 'data', label: 'Data & File Lab', icon: FileSpreadsheet },
  { id: 'tools', label: 'Math & Drafts', icon: Calculator },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewChat,
  onDeleteConversation,
  theme,
  onToggleTheme,
  onExportBackup,
  openTasksCount,
  memoryCount,
  mobileOpen,
  onCloseMobile,
  userEmail,
  onSignOut,
}: SidebarProps) {
  const [logoError, setLogoError] = useState(false);

  const sidebarContent = (
    <aside className="flex flex-col h-full w-[268px] shrink-0 bg-[#EEF2F9] dark:bg-[#091022] border-r border-slate-200/90 dark:border-[#94A3D6]/12">
      {/* Brand header */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-slate-200/80 dark:border-[#94A3D6]/10">
        <button
          type="button"
          onClick={() => {
            onSelectTab('chat');
            onCloseMobile();
          }}
          className="flex items-center gap-3 text-left cursor-pointer"
        >
          {!logoError ? (
            <img
              src="/src/assets/images/ram_mark_1797964921654.jpg"
              alt="RAM emblem"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="w-9 h-9 rounded-xl object-cover border border-slate-300/60 dark:border-[#4F9DFF]/30 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#2563EB] to-[#7C3AED] text-white flex items-center justify-center font-display font-bold text-sm shrink-0">
              R
            </div>
          )}
          <div className="min-w-0">
            <div className="font-display font-bold text-[15px] tracking-tight text-[#0F172A] dark:text-[#EEF2FF] leading-tight">
              RAM
            </div>
            <div className="text-[11px] text-[#52607A] dark:text-[#8FA4CF] truncate">
              Your Personal AI Agent
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary New Chat action */}
      <div className="px-3 pt-3.5 pb-2">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="w-full min-h-[42px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#7C3AED] hover:from-[#1D4ED8] hover:to-[#6D28D9] text-white text-sm font-medium shadow-md shadow-blue-600/20 transition-all cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>New Conversation</span>
        </button>
      </div>

      {/* Workspace Navigation */}
      <nav className="px-2.5 py-2 space-y-0.5" aria-label="Workspace sections">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const count =
            item.id === 'history' && conversations.length > 0
              ? conversations.length
              : item.id === 'tasks' && openTasksCount > 0
              ? openTasksCount
              : item.id === 'memory' && memoryCount > 0
              ? memoryCount
              : null;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`w-full min-h-[40px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm transition-colors cursor-pointer ${
                active
                  ? 'bg-white dark:bg-[#131E38] text-[#1D4ED8] dark:text-[#EEF2FF] font-semibold shadow-xs border border-slate-200/80 dark:border-[#4F9DFF]/25'
                  : 'text-[#475569] dark:text-[#93A4C7] hover:bg-white/70 dark:hover:bg-[#111B33] hover:text-[#0F172A] dark:hover:text-[#EEF2FF] border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#2563EB] dark:text-[#60A5FA]' : 'opacity-80'}`} />
                <span className="truncate whitespace-nowrap">{item.label}</span>
              </span>
              {count !== null && (
                <span className="text-xs tabular-nums text-slate-400 dark:text-[#7B8EB5] shrink-0">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Recent Conversations */}
      <div className="flex-1 min-h-0 flex flex-col mt-3 border-t border-slate-200/80 dark:border-slate-800/80">
        <div className="px-4 pt-3 pb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
          Recent threads
        </div>
        <div className="flex-1 overflow-y-auto px-2.5 pb-3 space-y-0.5">
          {conversations.length === 0 ? (
            <p className="px-2 py-3 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Your saved conversations stay locally in this browser.
            </p>
          ) : (
            conversations.map((conv) => {
              const selected = activeTab === 'chat' && activeConversationId === conv.id;
              return (
                <div
                  key={conv.id}
                  className={`group flex items-center gap-1 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                    selected
                      ? 'bg-white dark:bg-[#17212E] text-[#141A23] dark:text-[#F0F4F8] font-medium shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectConversation(conv.id);
                      onSelectTab('chat');
                      onCloseMobile();
                    }}
                    className="flex-1 min-w-0 text-left truncate cursor-pointer"
                    title={conv.title}
                  >
                    {conv.title}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteConversation(conv.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-opacity cursor-pointer shrink-0"
                    aria-label={`Delete conversation ${conv.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Footer actions */}
      <div className="px-3 py-3 border-t border-slate-200/80 dark:border-[#94A3D6]/10 space-y-2">
        {userEmail && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/80 dark:bg-[#0F1830] border border-slate-200/80 dark:border-[#94A3D6]/12">
            <span className="text-[11px] font-medium text-slate-600 dark:text-[#A5B4D4] truncate" title={userEmail}>
              {userEmail}
            </span>
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
        <div className="flex justify-stretch [&>button]:w-full">
          <PWAInstallButton compact />
        </div>
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onExportBackup}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            title="Export memory, tasks, projects, and chats as JSON"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Backup</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop rail */}
      <div className="hidden lg:flex h-full shrink-0">{sidebarContent}</div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden bg-slate-950/45 backdrop-blur-[1px]"
          onClick={onCloseMobile}
        >
          <div className="h-full" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
}
