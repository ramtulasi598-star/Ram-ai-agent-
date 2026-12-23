import { useState } from 'react';
import { ArrowUpRight, Plus, Trash2, X } from 'lucide-react';
import type { ProjectItem, ProjectKind, ProjectStatus, RamMode } from '../types.ts';
import { ConfirmModal } from './ConfirmModal.tsx';

interface ProjectsViewProps {
  projects: ProjectItem[];
  onAdd: (item: Omit<ProjectItem, 'id' | 'updatedAt'>) => void;
  onUpdate: (id: string, patch: Partial<Omit<ProjectItem, 'id'>>) => void;
  onDelete: (id: string) => void;
  onContinueWithRam: (project: ProjectItem, mode: RamMode) => void;
}

const STATUSES: ProjectStatus[] = ['Exploring', 'Designing', 'Building', 'Paused', 'Completed'];

export function ProjectsView({
  projects,
  onAdd,
  onUpdate,
  onDelete,
  onContinueWithRam,
}: ProjectsViewProps) {
  const [tab, setTab] = useState<'all' | ProjectKind>('all');
  const [adding, setAdding] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProjectItem | null>(null);

  const [kind, setKind] = useState<ProjectKind>('startup');
  const [name, setName] = useState('');
  const [summary, setSummary] = useState('');
  const [nextStep, setNextStep] = useState('');
  const [notes, setNotes] = useState('');

  const filtered = projects.filter((p) => (tab === 'all' ? true : p.kind === tab));

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !summary.trim()) return;
    onAdd({
      kind,
      name: name.trim(),
      summary: summary.trim(),
      status: 'Exploring',
      focusAreas: [],
      nextStep: nextStep.trim() || 'Define the first concrete experiment or study step.',
      notes: notes.trim(),
    });
    setName('');
    setSummary('');
    setNextStep('');
    setNotes('');
    setAdding(false);
  };

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#141A23] dark:text-[#F0F4F8]">
              Projects &amp; Learning
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Track your startup concepts and engineering tracks, and resume directly with RAM.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#2B4C7E] hover:bg-[#223D66] text-white cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Project or Track</span>
          </button>
        </header>

        <div className="flex items-center gap-1 p-1 bg-slate-200/60 dark:bg-[#141D28] rounded-lg w-fit">
          {(['all', 'startup', 'learning'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer capitalize ${
                tab === k
                  ? 'bg-white dark:bg-[#223042] text-[#141A23] dark:text-[#F0F4F8] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {k === 'all' ? 'All' : k === 'startup' ? 'Startups' : 'Learning'}
            </button>
          ))}
        </div>

        {adding && (
          <form
            onSubmit={handleAdd}
            className="p-5 rounded-xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#141A23] dark:text-[#F0F4F8]">
                New Project or Learning Track
              </h2>
              <button
                type="button"
                onClick={() => setAdding(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close form"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as ProjectKind)}
                className="px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0D141C] border border-slate-200 dark:border-slate-700 text-[#141A23] dark:text-[#EDF2F7]"
              >
                <option value="startup">Startup Project</option>
                <option value="learning">Learning Track</option>
              </select>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Project or topic name"
                className="sm:col-span-2 px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0D141C] border border-slate-200 dark:border-slate-700 text-[#141A23] dark:text-[#EDF2F7]"
              />
            </div>
            <textarea
              rows={2}
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="What problem does this solve or what are you trying to understand?"
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0D141C] border border-slate-200 dark:border-slate-700 text-[#141A23] dark:text-[#EDF2F7]"
            />
            <input
              type="text"
              value={nextStep}
              onChange={(e) => setNextStep(e.target.value)}
              placeholder="Concrete next step"
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0D141C] border border-slate-200 dark:border-slate-700 text-[#141A23] dark:text-[#EDF2F7]"
            />
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional working notes"
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0D141C] border border-slate-200 dark:border-slate-700 text-[#141A23] dark:text-[#EDF2F7]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdding(false)}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium rounded-lg bg-[#2B4C7E] hover:bg-[#223D66] text-white cursor-pointer"
              >
                Save
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((proj) => (
            <div
              key={proj.id}
              className="p-5 rounded-xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{proj.kind === 'startup' ? 'Startup' : 'Learning'}</span>
                  <div className="flex items-center gap-2">
                    <select
                      value={proj.status}
                      onChange={(e) =>
                        onUpdate(proj.id, { status: e.target.value as ProjectStatus })
                      }
                      aria-label={`Status for ${proj.name}`}
                      className="text-xs bg-slate-100 dark:bg-[#192330] text-slate-700 dark:text-slate-200 px-2 py-1 rounded-md border-0 cursor-pointer"
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(proj)}
                      className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      aria-label={`Delete ${proj.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <h2 className="mt-2 font-display text-lg font-semibold text-[#141A23] dark:text-[#F0F4F8]">
                  {proj.name}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {proj.summary}
                </p>

                {proj.focusAreas.length > 0 && (
                  <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                    {proj.focusAreas.join(' · ')}
                  </p>
                )}

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Next step
                  </div>
                  <p className="mt-1 text-sm text-[#1E2633] dark:text-[#DCE3EC]">
                    {proj.nextStep}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    onContinueWithRam(proj, proj.kind === 'startup' ? 'startup' : 'engineering')
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2B4C7E] hover:bg-[#223D66] text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Continue with RAM</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs text-slate-400 tabular-nums">
                  {new Date(proj.updatedAt).toLocaleDateString()}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete project?"
        description={`Remove "${deleteTarget?.name ?? ''}" from Projects & Learning?`}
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
