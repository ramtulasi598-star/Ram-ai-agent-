import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  MessageSquare,
  Mic,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Conversation, ConversationSource } from '../types.ts';
import { ImportHistoryModal } from './ImportHistoryModal.tsx';

interface HistoryViewProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  onOpenConversation: (conv: Conversation) => void;
  onNewConversation: () => void;
  onRenameConversation: (id: string, title: string) => void;
  onRequestDeleteConversation: (conv: Conversation) => void;
  onImportConversations: (convs: Conversation[], sourceLabel: string) => void;
}

type HistoryFilter = 'all' | 'voice' | 'chat' | 'chatgpt' | 'gemini' | 'claude';
type DateGroup = 'Today' | 'Yesterday' | 'This Week' | 'Earlier';

const DATE_GROUP_ORDER: DateGroup[] = ['Today', 'Yesterday', 'This Week', 'Earlier'];

function getSourceMeta(conv: Conversation): { label: string; colorClass: string } {
  const source: ConversationSource = conv.source || 'ram';
  if (source === 'chatgpt') {
    return {
      label: 'ChatGPT',
      colorClass: 'text-emerald-600 dark:text-emerald-400',
    };
  }
  if (source === 'gemini') {
    return {
      label: 'Gemini',
      colorClass: 'text-violet-600 dark:text-[#A78BFA]',
    };
  }
  if (source === 'claude') {
    return {
      label: 'Claude',
      colorClass: 'text-amber-600 dark:text-amber-400',
    };
  }
  if (source === 'custom') {
    return {
      label: 'Imported',
      colorClass: 'text-slate-600 dark:text-slate-300',
    };
  }
  return {
    label: conv.kind === 'voice' ? 'Voice' : 'Chat',
    colorClass: 'text-[#2563EB] dark:text-[#4F9DFF]',
  };
}

function getModelFilterLabel(conv: Conversation): string {
  if (conv.aiModelLabel?.trim()) return conv.aiModelLabel.trim();
  if (conv.source === 'chatgpt') return 'ChatGPT';
  if (conv.source === 'gemini') return 'Gemini';
  if (conv.source === 'claude') return 'Claude';
  if (conv.source === 'custom') return 'Imported';
  return conv.kind === 'voice' ? 'Gemini Live' : 'RAM Chat';
}

function getDateGroup(iso: string): DateGroup {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Earlier';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const startOfWeek = startOfToday - 6 * 24 * 60 * 60 * 1000;
  const time = date.getTime();
  if (time >= startOfToday) return 'Today';
  if (time >= startOfYesterday) return 'Yesterday';
  if (time >= startOfWeek) return 'This Week';
  return 'Earlier';
}

function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) {
    return `Yesterday · ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  }
  return date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

export function HistoryView({
  conversations,
  activeConversationId,
  onOpenConversation,
  onNewConversation,
  onRenameConversation,
  onRequestDeleteConversation,
  onImportConversations,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [modelFilter, setModelFilter] = useState<string>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [importOpen, setImportOpen] = useState(false);

  const counts = useMemo(() => {
    let voice = 0;
    let chat = 0;
    let chatgpt = 0;
    let gemini = 0;
    let claude = 0;
    for (const c of conversations) {
      if (c.source === 'chatgpt') chatgpt++;
      else if (c.source === 'gemini') gemini++;
      else if (c.source === 'claude') claude++;
      else if (c.kind === 'voice') voice++;
      else chat++;
    }
    return { voice, chat, chatgpt, gemini, claude };
  }, [conversations]);

  const modelOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of conversations) {
      set.add(getModelFilterLabel(c));
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [conversations]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...conversations]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .filter((c) => {
        if (filter === 'voice' && c.kind !== 'voice') return false;
        if (filter === 'chat' && (c.kind === 'voice' || (c.source && c.source !== 'ram'))) return false;
        if (filter === 'chatgpt' && c.source !== 'chatgpt') return false;
        if (filter === 'gemini' && c.source !== 'gemini') return false;
        if (filter === 'claude' && c.source !== 'claude') return false;
        if (modelFilter !== 'all' && getModelFilterLabel(c) !== modelFilter) return false;
        if (!q) return true;
        if (c.title.toLowerCase().includes(q)) return true;
        if ((c.source || '').toLowerCase().includes(q)) return true;
        if (getModelFilterLabel(c).toLowerCase().includes(q)) return true;
        return c.messages.some((m) => m.content.toLowerCase().includes(q));
      });
  }, [conversations, filter, modelFilter, query]);

  const grouped = useMemo(() => {
    const buckets: Record<DateGroup, Conversation[]> = {
      Today: [],
      Yesterday: [],
      'This Week': [],
      Earlier: [],
    };
    for (const conv of filtered) {
      buckets[getDateGroup(conv.updatedAt)].push(conv);
    }
    return DATE_GROUP_ORDER.filter((g) => buckets[g].length > 0).map((label) => ({
      label,
      items: buckets[label],
    }));
  }, [filtered]);

  const commitRename = () => {
    if (editingId && editTitle.trim()) {
      onRenameConversation(editingId, editTitle.trim().slice(0, 80));
    }
    setEditingId(null);
    setEditTitle('');
  };

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6 pb-24 lg:pb-10">
      <div className="max-w-4xl mx-auto space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-white/[0.08]">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#EEF2FF]">
              History
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Search, filter, and continue your RAM, ChatGPT, Gemini, and Claude conversations organized by date.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0D1528] hover:border-[#3B82F6] dark:hover:border-[#4F9DFF]/60 text-[#0F172A] dark:text-[#EEF2FF] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import History</span>
            </button>
            <button
              type="button"
              onClick={onNewConversation}
              className="min-h-[42px] px-4 rounded-xl bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] hover:from-[#2563EB] hover:to-[#6D28D9] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-sm transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>New Chat</span>
            </button>
          </div>
        </header>

        {/* Search & Filters */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search titles, models, or spoken and typed words…"
                className="w-full min-h-[44px] pl-10 pr-4 py-2.5 text-sm rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-white/[0.08] text-[#0F172A] dark:text-[#EEF2FF] placeholder:text-slate-400 focus:outline-none focus:border-[#3B82F6] dark:focus:border-[#4F9DFF]"
              />
            </div>
            {modelOptions.length > 1 && (
              <select
                value={modelFilter}
                onChange={(e) => setModelFilter(e.target.value)}
                aria-label="Filter by AI model"
                className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-white/[0.08] text-xs font-medium text-[#0F172A] dark:text-[#EEF2FF] focus:outline-none focus:border-[#3B82F6] dark:focus:border-[#4F9DFF] cursor-pointer sm:w-48"
              >
                <option value="all">All AI Models</option>
                {modelOptions.map((label) => (
                  <option key={label} value={label}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#0D1528] border border-transparent dark:border-white/[0.06] overflow-x-auto self-start max-w-full">
            {(
              [
                { id: 'all', label: `All (${conversations.length})` },
                { id: 'voice', label: `Voice (${counts.voice})` },
                { id: 'chat', label: `Chat (${counts.chat})` },
                { id: 'chatgpt', label: `ChatGPT (${counts.chatgpt})` },
                { id: 'gemini', label: `Gemini (${counts.gemini})` },
                { id: 'claude', label: `Claude (${counts.claude})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  filter === tab.id
                    ? 'bg-white dark:bg-[#16223D] text-[#0F172A] dark:text-[#EEF2FF] shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Date-grouped conversations list */}
        {grouped.length === 0 ? (
          <div className="p-10 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-white/[0.08] text-center space-y-3">
            <p className="text-sm font-medium text-[#0F172A] dark:text-[#EEF2FF]">
              {query.trim() || modelFilter !== 'all'
                ? 'No matching conversations found.'
                : filter === 'chatgpt' || filter === 'gemini' || filter === 'claude'
                ? `No ${filter === 'chatgpt' ? 'ChatGPT' : filter === 'gemini' ? 'Gemini' : 'Claude'} history imported yet.`
                : 'No saved conversations yet.'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Start chatting or talking with RAM, or import your exported ChatGPT, Gemini, or Claude history so RAM can search and remember it.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {(query.trim() || modelFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setModelFilter('all');
                    setFilter('all');
                  }}
                  className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-[#0F172A] dark:text-[#EEF2FF] cursor-pointer"
                >
                  Clear filters
                </button>
              )}
              {(filter === 'chatgpt' || filter === 'gemini' || filter === 'claude' || conversations.length === 0) && (
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="min-h-[40px] px-4 rounded-xl bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import Chat History</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {grouped.map((group) => (
              <section key={group.label} className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <h2 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {group.label}
                  </h2>
                  <span className="text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                    {group.items.length}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {group.items.map((conv) => {
                    const isVoice = conv.kind === 'voice';
                    const isActive = activeConversationId === conv.id;
                    const meta = getSourceMeta(conv);
                    const modelLabel = conv.aiModelLabel?.trim();
                    const assistantLabel =
                      conv.source === 'chatgpt'
                        ? 'ChatGPT'
                        : conv.source === 'gemini'
                        ? 'Gemini'
                        : conv.source === 'claude'
                        ? 'Claude'
                        : conv.source === 'custom'
                        ? 'AI'
                        : 'RAM';
                    const previewMsg =
                      conv.messages.find((m) => m.role === 'user')?.content ||
                      conv.messages[0]?.content ||
                      '';
                    const replyPreview =
                      conv.messages.find((m) => m.role === 'assistant')?.content || '';

                    return (
                      <div
                        key={conv.id}
                        className={`p-4 rounded-2xl bg-white dark:bg-[#0D1528] border transition-colors ${
                          isActive
                            ? 'border-[#3B82F6] dark:border-[#4F9DFF]/70 shadow-[0_0_0_1px_rgba(79,157,255,0.2)]'
                            : 'border-slate-200 dark:border-white/[0.08] hover:border-[#3B82F6]/50 dark:hover:border-[#4F9DFF]/40'
                        }`}
                      >
                        {editingId === conv.id ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={editTitle}
                              autoFocus
                              onChange={(e) => setEditTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitRename();
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              className="flex-1 min-h-[40px] px-3 py-1.5 text-sm rounded-xl bg-slate-50 dark:bg-[#091022] border border-slate-300 dark:border-white/[0.12] text-[#0F172A] dark:text-[#EEF2FF]"
                            />
                            <button
                              type="button"
                              onClick={commitRename}
                              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] text-white cursor-pointer"
                              aria-label="Save title"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/[0.1] text-slate-500 cursor-pointer"
                              aria-label="Cancel rename"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-col gap-3">
                            <div className="flex items-start justify-between gap-3">
                              <button
                                type="button"
                                onClick={() => onOpenConversation(conv)}
                                className="flex-1 min-w-0 text-left cursor-pointer space-y-1.5"
                              >
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                                  <span className={`inline-flex items-center gap-1 font-medium ${meta.colorClass}`}>
                                    {isVoice && (!conv.source || conv.source === 'ram') ? (
                                      <Mic className="w-3.5 h-3.5" />
                                    ) : (
                                      <MessageSquare className="w-3.5 h-3.5" />
                                    )}
                                    <span>{meta.label}</span>
                                  </span>
                                  {modelLabel && modelLabel !== meta.label && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="text-slate-600 dark:text-slate-300">{modelLabel}</span>
                                    </>
                                  )}
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">{formatRelativeDate(conv.updatedAt)}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">
                                    {conv.messages.length} {conv.messages.length === 1 ? 'msg' : 'msgs'}
                                  </span>
                                </div>
                                <h3 className="font-display text-[15px] font-semibold text-[#0F172A] dark:text-[#EEF2FF] truncate">
                                  {conv.title}
                                </h3>
                                {previewMsg && (
                                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                                    <span className="font-medium text-slate-500 dark:text-slate-400">You: </span>
                                    {previewMsg}
                                  </p>
                                )}
                                {replyPreview && (
                                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                                    <span className="font-medium">{assistantLabel}: </span>
                                    {replyPreview}
                                  </p>
                                )}
                              </button>

                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(conv.id);
                                    setEditTitle(conv.title);
                                  }}
                                  className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-[#0F172A] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                                  title="Rename conversation"
                                  aria-label={`Rename ${conv.title}`}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRequestDeleteConversation(conv)}
                                  className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                                  title="Delete conversation"
                                  aria-label={`Delete ${conv.title}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="flex items-center justify-end pt-2 border-t border-slate-100 dark:border-white/[0.05]">
                              <button
                                type="button"
                                onClick={() => onOpenConversation(conv)}
                                className="min-h-[36px] px-3.5 rounded-xl bg-slate-100 dark:bg-[#131E38] hover:bg-[#3B82F6] dark:hover:bg-[#3B82F6] text-[#2563EB] dark:text-[#7EB5FF] hover:text-white dark:hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <span>Continue</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      <ImportHistoryModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImportConversations={onImportConversations}
      />
    </div>
  );
}
