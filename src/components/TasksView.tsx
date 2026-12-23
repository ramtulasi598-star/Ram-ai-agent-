import { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { TaskCategory, TaskItem, TaskPriority } from '../types.ts';
import { ConfirmModal } from './ConfirmModal.tsx';

interface TasksViewProps {
  tasks: TaskItem[];
  onAdd: (item: Omit<TaskItem, 'id' | 'createdAt' | 'completed'>) => void;
  onUpdate: (id: string, patch: Partial<Omit<TaskItem, 'id'>>) => void;
  onDelete: (id: string) => void;
}

const CATEGORIES: TaskCategory[] = ['Learning', 'Startup', 'Research', 'Personal'];
const PRIORITIES: TaskPriority[] = ['Low', 'Medium', 'High'];

export function TasksView({ tasks, onAdd, onUpdate, onDelete }: TasksViewProps) {
  const [statusFilter, setStatusFilter] = useState<'open' | 'completed' | 'all'>('open');
  const [categoryFilter, setCategoryFilter] = useState<TaskCategory | 'all'>('all');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskItem | null>(null);

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState<TaskCategory>('Startup');
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [dueDate, setDueDate] = useState('');

  const filtered = useMemo(() => {
    return [...tasks]
      .filter((t) => {
        if (statusFilter === 'open' && t.completed) return false;
        if (statusFilter === 'completed' && !t.completed) return false;
        if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        if (a.dueDate) return -1;
        if (b.dueDate) return 1;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [tasks, statusFilter, categoryFilter]);

  const openCount = tasks.filter((t) => !t.completed).length;
  const doneCount = tasks.filter((t) => t.completed).length;
  const todayStr = new Date().toISOString().slice(0, 10);

  // Build next 7 days strip for schedule view
  const upcomingDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(Date.now() + i * 86400000);
      const iso = d.toISOString().slice(0, 10);
      const count = tasks.filter((t) => !t.completed && t.dueDate === iso).length;
      return {
        iso,
        day: d.toLocaleDateString(undefined, { weekday: 'short' }),
        date: d.getDate(),
        count,
      };
    });
  }, [tasks]);

  const resetForm = () => {
    setShowForm(false);
    setEditingId(null);
    setTitle('');
    setNotes('');
    setDueDate('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (editingId) {
      onUpdate(editingId, {
        title: title.trim(),
        notes: notes.trim(),
        category,
        priority,
        dueDate,
      });
    } else {
      onAdd({
        title: title.trim(),
        notes: notes.trim(),
        category,
        priority,
        dueDate,
      });
    }
    resetForm();
  };

  const startEdit = (t: TaskItem) => {
    setEditingId(t.id);
    setShowForm(true);
    setTitle(t.title);
    setNotes(t.notes);
    setCategory(t.category);
    setPriority(t.priority);
    setDueDate(t.dueDate);
  };

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#141A23] dark:text-[#F0F4F8]">
              Tasks &amp; Schedule
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 tabular-nums">
              {openCount} open · {doneCount} completed · Saved locally in this browser.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowForm(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#2B4C7E] hover:bg-[#223D66] text-white cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Task</span>
          </button>
        </header>

        {/* Next 7 days schedule overview */}
        <section aria-label="Upcoming 7 days">
          <div className="grid grid-cols-7 gap-2">
            {upcomingDays.map((d) => {
              const isToday = d.iso === todayStr;
              return (
                <div
                  key={d.iso}
                  className={`p-2.5 rounded-lg border text-center ${
                    isToday
                      ? 'bg-[#2B4C7E]/8 dark:bg-[#6B92D0]/15 border-[#2B4C7E]/40 dark:border-[#6B92D0]/40'
                      : 'bg-white dark:bg-[#111923] border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{d.day}</div>
                  <div className="mt-0.5 font-display text-base font-semibold tabular-nums text-[#141A23] dark:text-[#F0F4F8]">
                    {d.date}
                  </div>
                  <div className="mt-1 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    {d.count > 0 ? `${d.count} due` : '—'}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Form */}
        {showForm && (
          <form
            onSubmit={handleSubmit}
            className="p-5 rounded-xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#141A23] dark:text-[#F0F4F8]">
                {editingId ? 'Edit Task' : 'New Task'}
              </h2>
              <button
                type="button"
                onClick={resetForm}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close task form"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What needs to be done?"
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0D141C] border border-slate-200 dark:border-slate-700 text-[#141A23] dark:text-[#EDF2F7]"
            />
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes or completion criteria"
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0D141C] border border-slate-200 dark:border-slate-700 text-[#141A23] dark:text-[#EDF2F7]"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as TaskCategory)}
                className="px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0D141C] border border-slate-200 dark:border-slate-700 text-[#141A23] dark:text-[#EDF2F7]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0D141C] border border-slate-200 dark:border-slate-700 text-[#141A23] dark:text-[#EDF2F7]"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p} priority
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0D141C] border border-slate-200 dark:border-slate-700 text-[#141A23] dark:text-[#EDF2F7] tabular-nums"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={resetForm}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium rounded-lg bg-[#2B4C7E] hover:bg-[#223D66] text-white cursor-pointer"
              >
                Save Task
              </button>
            </div>
          </form>
        )}

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/60 dark:bg-[#141D28] rounded-lg">
            {(['open', 'completed', 'all'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                  statusFilter === s
                    ? 'bg-white dark:bg-[#223042] text-[#141A23] dark:text-[#F0F4F8] shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as TaskCategory | 'all')}
            aria-label="Filter by category"
            className="px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 text-[#141A23] dark:text-[#EDF2F7]"
          >
            <option value="all">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {/* Task List */}
        {filtered.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              No tasks in this view.
            </p>
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="mt-3 px-4 py-2 text-xs font-medium rounded-lg bg-[#2B4C7E] text-white cursor-pointer"
            >
              Create Task
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
            {filtered.map((task) => {
              const overdue = !task.completed && task.dueDate && task.dueDate < todayStr;
              return (
                <div key={task.id} className="py-4 flex items-start gap-3.5">
                  <button
                    type="button"
                    onClick={() => onUpdate(task.id, { completed: !task.completed })}
                    aria-label={task.completed ? 'Mark task open' : 'Mark task completed'}
                    className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      task.completed
                        ? 'bg-[#2B4C7E] border-[#2B4C7E] text-white'
                        : 'border-slate-300 dark:border-slate-600 hover:border-[#2B4C7E]'
                    }`}
                  >
                    {task.completed && <Check className="w-3.5 h-3.5" />}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{task.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{task.priority} priority</span>
                      {task.dueDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`tabular-nums ${
                              overdue ? 'text-red-600 dark:text-red-400 font-medium' : ''
                            }`}
                          >
                            {overdue ? `Overdue (${task.dueDate})` : `Due ${task.dueDate}`}
                          </span>
                        </>
                      )}
                    </div>
                    <h3
                      className={`mt-1 text-[15px] font-medium ${
                        task.completed
                          ? 'line-through text-slate-400 dark:text-slate-500'
                          : 'text-[#141A23] dark:text-[#F0F4F8]'
                      }`}
                    >
                      {task.title}
                    </h3>
                    {task.notes && (
                      <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                        {task.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(task)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-[#141A23] dark:hover:text-white cursor-pointer"
                      aria-label={`Edit ${task.title}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(task)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      aria-label={`Delete ${task.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete task?"
        description={`Remove "${deleteTarget?.title ?? ''}" from your task list?`}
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
