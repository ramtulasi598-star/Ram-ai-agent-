import { useMemo, useRef, useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import type { MemoryCategory, MemoryItem } from '../types.ts';
import { MEMORY_CATEGORY_LABELS } from '../lib/defaults.ts';
import { ConfirmModal } from './ConfirmModal.tsx';

interface MemoryViewProps {
  memories: MemoryItem[];
  onAdd: (item: Omit<MemoryItem, 'id' | 'updatedAt'>) => void;
  onUpdate: (id: string, patch: Partial<Omit<MemoryItem, 'id'>>) => void;
  onDelete: (id: string) => void;
  onExport: () => void;
  onImport: (file: File) => void;
}

const CATEGORIES: MemoryCategory[] = [
  'learning',
  'goals',
  'projects',
  'preferences',
  'decisions',
  'interests',
];

export function MemoryView({
  memories,
  onAdd,
  onUpdate,
  onDelete,
  onExport,
  onImport,
}: MemoryViewProps) {
  const [filterCat, setFilterCat] = useState<MemoryCategory | 'all'>('all');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MemoryItem | null>(null);

  const [formCategory, setFormCategory] = useState<MemoryCategory>('interests');
  const [formTitle, setFormTitle] = useState('');
  const [formContent, setFormContent] = useState('');
  const importRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return memories.filter((m) => {
      if (filterCat !== 'all' && m.category !== filterCat) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.content.toLowerCase().includes(q) ||
        MEMORY_CATEGORY_LABELS[m.category].toLowerCase().includes(q)
      );
    });
  }, [memories, filterCat, search]);

  const activeCount = memories.filter((m) => m.enabled).length;

  const startEdit = (item: MemoryItem) => {
    setAdding(false);
    setEditingId(item.id);
    setFormCategory(item.category);
    setFormTitle(item.title);
    setFormContent(item.content);
  };

  const resetForm = () => {
    setAdding(false);
    setEditingId(null);
    setFormTitle('');
    setFormContent('');
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const title = formTitle.trim();
    const content = formContent.trim();
    if (!title || !content) return;

    if (editingId) {
      onUpdate(editingId, { category: formCategory, title, content });
    } else {
      onAdd({ category: formCategory, title, content, enabled: true });
    }
    resetForm();
  };

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6 pb-24 lg:pb-10">
      <div className="max-w-4xl mx-auto space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-white/[0.08]">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#EEF2FF]">
              Memory
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Inspect, edit, pause, or delete what RAM remembers locally ·{' '}
              <span className="tabular-nums font-medium text-[#2563EB] dark:text-[#4F9DFF]">{activeCount}</span> active in context.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={importRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImport(f);
                if (importRef.current) importRef.current.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 text-xs font-medium rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-white/[0.1] text-[#0F172A] dark:text-[#EEF2FF] hover:border-[#3B82F6] cursor-pointer whitespace-nowrap transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import</span>
            </button>
            <button
              type="button"
              onClick={onExport}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 text-xs font-medium rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-white/[0.1] text-[#0F172A] dark:text-[#EEF2FF] hover:border-[#3B82F6] cursor-pointer whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setFormTitle('');
                setFormContent('');
                setAdding(true);
              }}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-4 text-xs font-semibold rounded-xl bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] hover:from-[#2563EB] hover:to-[#6D28D9] text-white cursor-pointer whitespace-nowrap shadow-sm transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Memory</span>
            </button>
          </div>
        </header>

        {/* Add / Edit panel */}
        {(adding || editingId) && (
          <form
            onSubmit={handleSaveForm}
            className="p-5 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-white/[0.08] space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#0F172A] dark:text-[#EEF2FF]">
                {editingId ? 'Edit Memory' : 'New Memory Item'}
              </h2>
              <button
                type="button"
                onClick={resetForm}
                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                aria-label="Close form"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as MemoryCategory)}
                className="min-h-[42px] px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#091022] border border-slate-200 dark:border-white/[0.1] text-[#0F172A] dark:text-[#EEF2FF] focus:outline-none focus:border-[#3B82F6]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {MEMORY_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                maxLength={100}
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="Short title"
                className="sm:col-span-2 min-h-[42px] px-3 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#091022] border border-slate-200 dark:border-white/[0.1] text-[#0F172A] dark:text-[#EEF2FF] focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
            <textarea
              rows={3}
              required
              maxLength={400}
              value={formContent}
              onChange={(e) => setFormContent(e.target.value)}
              placeholder="Write what RAM should keep in mind (avoid storing sensitive passwords or private IDs)."
              className="w-full px-3 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-[#091022] border border-slate-200 dark:border-white/[0.1] text-[#0F172A] dark:text-[#EEF2FF] focus:outline-none focus:border-[#3B82F6]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={resetForm}
                className="min-h-[40px] px-4 text-xs font-medium rounded-xl border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-4 text-xs font-semibold rounded-xl bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] hover:from-[#2563EB] hover:to-[#6D28D9] text-white cursor-pointer"
              >
                Save Memory
              </button>
            </div>
          </form>
        )}

        {/* Filter & Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-[#0D1528] border border-transparent dark:border-white/[0.06] rounded-xl overflow-x-auto">
            <button
              type="button"
              onClick={() => setFilterCat('all')}
              className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer transition-colors ${
                filterCat === 'all'
                  ? 'bg-white dark:bg-[#16223D] text-[#0F172A] dark:text-[#EEF2FF] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
              }`}
            >
              All
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCat(cat)}
                className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer transition-colors ${
                  filterCat === cat
                    ? 'bg-white dark:bg-[#16223D] text-[#0F172A] dark:text-[#EEF2FF] shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                {MEMORY_CATEGORY_LABELS[cat].split(' ')[0]}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search memory…"
              className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-white/[0.08] text-[#0F172A] dark:text-[#EEF2FF] focus:outline-none focus:border-[#3B82F6] dark:focus:border-[#4F9DFF]"
            />
          </div>
        </div>

        {/* Memory list */}
        {filtered.length === 0 ? (
          <div className="py-12 px-4 text-center rounded-2xl bg-white dark:bg-[#0D1528] border border-dashed border-slate-300 dark:border-white/[0.12]">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              No matching memories found.
            </p>
            <button
              type="button"
              onClick={() => {
                setFilterCat('all');
                setSearch('');
                setAdding(true);
              }}
              className="mt-3 min-h-[42px] px-4 py-2 text-xs font-semibold rounded-xl bg-gradient-to-r from-[#3B82F6] to-[#7C3AED] text-white cursor-pointer"
            >
              Add First Memory
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="p-4 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-start justify-between gap-4 transition-colors hover:border-[#3B82F6]/40 dark:hover:border-[#4F9DFF]/35"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-[#2563EB] dark:text-[#7EB5FF]">
                      {MEMORY_CATEGORY_LABELS[item.category]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={item.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}>
                      {item.enabled ? 'Active' : 'Paused'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      Updated {new Date(item.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                  <h3
                    className={`mt-1 font-display text-[15px] font-semibold ${
                      item.enabled
                        ? 'text-[#0F172A] dark:text-[#EEF2FF]'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {item.title}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300 max-w-2xl">
                    {item.content}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onUpdate(item.id, { enabled: !item.enabled })}
                    className="min-h-[40px] px-3 text-xs font-medium rounded-xl border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer whitespace-nowrap"
                  >
                    {item.enabled ? 'Pause' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(item)}
                    className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-[#0F172A] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                    aria-label={`Edit ${item.title}`}
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    aria-label={`Delete ${item.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete memory item?"
        description={`RAM will permanently forget "${deleteTarget?.title ?? ''}" from this browser.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDelete(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
