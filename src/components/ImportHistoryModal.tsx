import { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  FileArchive,
  Upload,
  X,
} from 'lucide-react';
import type { Conversation } from '../types.ts';
import {
  parseHistoryFile,
  parsePlainTranscript,
  type ImportParseResult,
  type ImportSourceHint,
} from '../lib/historyImporter.ts';

interface ImportHistoryModalProps {
  open: boolean;
  onClose: () => void;
  onImportConversations: (convs: Conversation[], sourceLabel: string) => void;
}

const SOURCE_OPTIONS: Array<{ id: ImportSourceHint; label: string }> = [
  { id: 'auto', label: 'Auto-detect' },
  { id: 'chatgpt', label: 'ChatGPT' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'claude', label: 'Claude' },
  { id: 'custom', label: 'Other' },
];

export function ImportHistoryModal({
  open,
  onClose,
  onImportConversations,
}: ImportHistoryModalProps) {
  const [tab, setTab] = useState<'file' | 'paste'>('file');
  const [sourceHint, setSourceHint] = useState<ImportSourceHint>('auto');
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [preview, setPreview] = useState<ImportParseResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const resetAndClose = () => {
    setPreview(null);
    setError(null);
    setPasteText('');
    setPasteTitle('');
    onClose();
  };

  const handleFile = async (file: File) => {
    setParsing(true);
    setError(null);
    setPreview(null);
    try {
      const result = await parseHistoryFile(file, sourceHint);
      if (result.conversations.length === 0) {
        setError(result.warnings[0] || 'No conversations found in that file.');
      } else {
        setPreview(result);
      }
    } catch {
      setError('Could not read that file. Please upload a valid .zip, .json, .html, .txt, or .md export.');
    } finally {
      setParsing(false);
    }
  };

  const handlePreviewPaste = () => {
    setError(null);
    const result = parsePlainTranscript(pasteText, sourceHint === 'auto' ? 'custom' : sourceHint, pasteTitle);
    if (result.conversations.length === 0) {
      setError(result.warnings[0] || 'Paste some conversation text first.');
    } else {
      setPreview(result);
    }
  };

  const handleConfirmImport = () => {
    if (!preview || preview.conversations.length === 0) return;
    const labelMap: Record<string, string> = {
      chatgpt: 'ChatGPT',
      gemini: 'Gemini',
      claude: 'Claude',
      custom: 'Imported',
      ram: 'RAM',
    };
    onImportConversations(
      preview.conversations,
      labelMap[preview.detectedSource] || 'Imported'
    );
    resetAndClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-history-title"
    >
      <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2
              id="import-history-title"
              className="font-display text-lg font-bold text-[#141A23] dark:text-[#F0F4F8]"
            >
              Import AI Conversation History
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Bring your ChatGPT, Gemini, and Claude chats into RAM locally so it can read and remember them.
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-[#141A23] dark:hover:text-white cursor-pointer"
            aria-label="Close import modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {/* Source picker */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Source platform
            </label>
            <div className="flex flex-wrap gap-1.5">
              {SOURCE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setSourceHint(opt.id);
                    setPreview(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    sourceHint === opt.id
                      ? 'bg-[#2B4C7E] text-white'
                      : 'bg-slate-100 dark:bg-[#192330] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Mode tabs */}
          <div className="flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#141D28]">
            <button
              type="button"
              onClick={() => {
                setTab('file');
                setPreview(null);
                setError(null);
              }}
              className={`flex-1 py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === 'file'
                  ? 'bg-white dark:bg-[#223042] text-[#141A23] dark:text-[#F0F4F8] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Export File</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('paste');
                setPreview(null);
                setError(null);
              }}
              className={`flex-1 py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === 'paste'
                  ? 'bg-white dark:bg-[#223042] text-[#141A23] dark:text-[#F0F4F8] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Paste Chat Text</span>
            </button>
          </div>

          {tab === 'file' ? (
            <div className="space-y-4">
              <div
                onClick={() => fileRef.current?.click()}
                className="p-6 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-[#2B4C7E] dark:hover:border-[#6B92D0] text-center cursor-pointer transition-colors space-y-2"
              >
                <FileArchive className="w-8 h-8 mx-auto text-[#2B4C7E] dark:text-[#7FA4DF]" />
                <div className="text-sm font-medium text-[#141A23] dark:text-[#F0F4F8]">
                  {parsing ? 'Reading export file…' : 'Choose .zip, .json, .html, .txt, or .md file'}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Files are parsed privately right inside your browser. Duplicate chats are skipped automatically.
                </p>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".zip,.json,.html,.htm,.txt,.md,application/json,application/zip,text/html,text/plain"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFile(file);
                    e.target.value = '';
                  }}
                />
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0D141C] border border-slate-200/70 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                <div className="font-semibold text-[#141A23] dark:text-[#F0F4F8]">
                  Where to get your export (since these apps don&apos;t allow live account access):
                </div>
                <p><strong>ChatGPT:</strong> Settings → Data controls → Export data (upload the .zip or conversations.json)</p>
                <p><strong>Claude:</strong> Settings → Privacy / Account → Export data (upload the .zip or conversations.json)</p>
                <p><strong>Gemini:</strong> Google Takeout → My Activity / Gemini Apps → upload the .zip, MyActivity.json, or .html</p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <input
                type="text"
                value={pasteTitle}
                onChange={(e) => setPasteTitle(e.target.value)}
                placeholder="Conversation title (optional)"
                className="w-full px-3.5 py-2 text-sm rounded-xl bg-slate-50 dark:bg-[#0D141C] border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-[#2B4C7E]"
              />
              <textarea
                value={pasteText}
                onChange={(e) => {
                  setPasteText(e.target.value);
                  setPreview(null);
                }}
                rows={7}
                placeholder={'Paste any conversation here, for example:\nYou: What is dark energy?\nChatGPT: Dark energy is the mysterious force...'}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-[#0D141C] border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-[#2B4C7E] resize-y"
              />
              <button
                type="button"
                onClick={handlePreviewPaste}
                disabled={!pasteText.trim()}
                className="min-h-[38px] px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium disabled:opacity-40 cursor-pointer"
              >
                Preview Conversation
              </button>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {preview && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900/60 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  Found {preview.conversations.length}{' '}
                  {preview.conversations.length === 1 ? 'conversation' : 'conversations'} from{' '}
                  {preview.detectedSource === 'chatgpt'
                    ? 'ChatGPT'
                    : preview.detectedSource === 'gemini'
                    ? 'Gemini'
                    : preview.detectedSource === 'claude'
                    ? 'Claude'
                    : 'Transcript'}
                </span>
              </div>
              <div className="text-xs text-emerald-700 dark:text-emerald-300/90 space-y-0.5">
                {preview.conversations.slice(0, 4).map((c) => (
                  <div key={c.id} className="truncate">
                    • {c.title} ({c.messages.length} messages)
                  </div>
                ))}
                {preview.conversations.length > 4 && (
                  <div className="opacity-80">
                    + {preview.conversations.length - 4} more…
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 bg-slate-50/70 dark:bg-[#0D141C]">
          <button
            type="button"
            onClick={resetAndClose}
            className="min-h-[38px] px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!preview || preview.conversations.length === 0}
            onClick={handleConfirmImport}
            className="min-h-[38px] px-4 rounded-lg bg-[#2B4C7E] hover:bg-[#223D66] disabled:opacity-40 text-white text-xs font-medium cursor-pointer"
          >
            Import {preview ? `(${preview.conversations.length})` : ''}
          </button>
        </div>
      </div>
    </div>
  );
}
