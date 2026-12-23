import { useRef, useState } from 'react';
import { create, all } from 'mathjs';
import { ArrowUpRight, Check, Copy, ExternalLink, Mic, Trash2 } from 'lucide-react';
import type { CalcHistoryItem } from '../types.ts';

const math = create(all, {});
const PHYSICS_CONSTANTS: Array<{ symbol: string; label: string; value: number }> = [
  { symbol: 'c', label: 'Speed of light (m/s)', value: 299792458 },
  { symbol: 'h', label: 'Planck constant (J·s)', value: 6.62607015e-34 },
  { symbol: 'hbar', label: 'Reduced Planck (J·s)', value: 1.054571817e-34 },
  { symbol: 'G', label: 'Gravitational const.', value: 6.6743e-11 },
  { symbol: 'kB', label: 'Boltzmann const. (J/K)', value: 1.380649e-23 },
  { symbol: 'Msun', label: 'Solar mass (kg)', value: 1.98847e30 },
  { symbol: 'ly', label: 'Light-year (m)', value: 9.4607304725808e15 },
];

const PHYSICS_SCOPE: Record<string, number> = {
  ...Object.fromEntries(PHYSICS_CONSTANTS.map((p) => [p.symbol, p.value])),
  qe: 1.602176634e-19,
  me: 9.1093837015e-31,
  mp: 1.67262192369e-27,
  NA: 6.02214076e23,
};

interface ToolsViewProps {
  history: CalcHistoryItem[];
  onAddCalc: (expression: string, result: string) => void;
  onClearHistory: () => void;
  onExplainWithRam: (prompt: string) => void;
}

export function ToolsView({
  history,
  onAddCalc,
  onClearHistory,
  onExplainWithRam,
}: ToolsViewProps) {
  const [expression, setExpression] = useState('2 * G * Msun / c^2');
  const [calcResult, setCalcResult] = useState<string | null>(null);
  const [calcError, setCalcError] = useState<string | null>(null);

  const [waRecipient, setWaRecipient] = useState('');
  const [waPhone, setWaPhone] = useState('');
  const [waMessage, setWaMessage] = useState('');
  const [waCopied, setWaCopied] = useState(false);

  const [transcribing, setTranscribing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [transcribeError, setTranscribeError] = useState<string | null>(null);
  const audioFileRef = useRef<HTMLInputElement>(null);

  const evaluate = (exprToRun = expression) => {
    setCalcError(null);
    try {
      const val = math.evaluate(exprToRun.trim(), { ...PHYSICS_SCOPE });
      const formatted = math.format(val, { precision: 12 });
      setCalcResult(formatted);
      onAddCalc(exprToRun.trim(), formatted);
    } catch (err) {
      setCalcResult(null);
      setCalcError(err instanceof Error ? err.message : 'Invalid expression');
    }
  };

  const handleTranscribe = async (file: File) => {
    setTranscribeError(null);
    setTranscript('');
    if (file.size > 10 * 1024 * 1024) {
      setTranscribeError('Please upload an audio clip under 10 MB.');
      return;
    }
    setTranscribing(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const resp = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: base64, mimeType: file.type || 'audio/mp3' }),
      });
      const json = (await resp.json()) as { text?: string; error?: string };
      if (!resp.ok) throw new Error(json.error || 'Transcription failed.');
      setTranscript(json.text ?? '');
    } catch (err) {
      setTranscribeError(err instanceof Error ? err.message : 'Transcription failed.');
    } finally {
      setTranscribing(false);
    }
  };

  const openWhatsApp = () => {
    if (!waMessage.trim()) return;
    const digits = waPhone.replace(/\D/g, '');
    const url = digits
      ? `https://wa.me/${digits}?text=${encodeURIComponent(waMessage)}`
      : `https://wa.me/?text=${encodeURIComponent(waMessage)}`;
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6">
      <div className="max-w-4xl mx-auto space-y-8">
        <header className="pb-5 border-b border-slate-200 dark:border-slate-800">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#141A23] dark:text-[#F0F4F8]">
            Math &amp; Drafts
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Exact scientific calculation, audio note transcription, and manual WhatsApp message drafts.
          </p>
        </header>

        {/* Scientific Calculator */}
        <section className="p-5 rounded-xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[#141A23] dark:text-[#F0F4F8]">
              Scientific &amp; Physics Calculator
            </h2>
            {history.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear history</span>
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={expression}
              onChange={(e) => setExpression(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') evaluate();
              }}
              placeholder="e.g. h * c / (500e-9 * qe)"
              className="flex-1 px-3.5 py-2.5 font-mono text-sm rounded-lg bg-slate-50 dark:bg-[#0D141C] border border-slate-200 dark:border-slate-700 text-[#141A23] dark:text-[#EDF2F7]"
            />
            <button
              type="button"
              onClick={() => evaluate()}
              className="px-5 py-2.5 text-sm font-medium rounded-lg bg-[#2B4C7E] hover:bg-[#223D66] text-white cursor-pointer whitespace-nowrap"
            >
              Calculate
            </button>
          </div>

          {/* Constant quick-inserts */}
          <div className="flex flex-wrap gap-1.5 text-xs">
            {PHYSICS_CONSTANTS.map((c) => (
              <button
                key={c.symbol}
                type="button"
                onClick={() => setExpression((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${c.symbol}`)}
                className="px-2 py-1 rounded-md bg-slate-100 dark:bg-[#192330] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 font-mono cursor-pointer"
                title={`${c.label}: ${c.value}`}
              >
                {c.symbol}
              </button>
            ))}
          </div>

          {calcError && (
            <p className="text-sm text-red-600 dark:text-red-400">{calcError}</p>
          )}

          {calcResult && (
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0D141C] flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Result</div>
                <div className="font-mono text-xl font-medium tabular-nums text-[#141A23] dark:text-[#F0F4F8]">
                  {calcResult}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onExplainWithRam(
                    `Explain the physical meaning and step-by-step derivation of \`${expression}\` = \`${calcResult}\`.`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-[#2B4C7E] dark:text-[#7FA4DF] hover:bg-white dark:hover:bg-[#192330] cursor-pointer"
              >
                <span>Explain with RAM</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {history.length > 0 && (
            <div className="pt-2 divide-y divide-slate-100 dark:divide-slate-800/80 max-h-48 overflow-y-auto">
              {history.slice(0, 8).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setExpression(item.expression);
                    setCalcResult(item.result);
                  }}
                  className="w-full py-2 flex items-center justify-between gap-3 text-left text-xs font-mono tabular-nums hover:text-[#2B4C7E] dark:hover:text-[#7FA4DF] cursor-pointer"
                >
                  <span className="truncate text-slate-600 dark:text-slate-300">
                    {item.expression}
                  </span>
                  <span className="shrink-0 font-medium text-[#141A23] dark:text-[#F0F4F8]">
                    = {item.result}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Audio Note Transcription */}
        <section className="p-5 rounded-xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#141A23] dark:text-[#F0F4F8]">
                Audio Note Transcription
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Upload a recorded voice memo (MP3, WAV, WebM, M4A) to transcribe and discuss with RAM.
              </p>
            </div>
            <div>
              <input
                ref={audioFileRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleTranscribe(f);
                  if (audioFileRef.current) audioFileRef.current.value = '';
                }}
              />
              <button
                type="button"
                disabled={transcribing}
                onClick={() => audioFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>{transcribing ? 'Transcribing…' : 'Upload Audio'}</span>
              </button>
            </div>
          </div>

          {transcribeError && (
            <p className="text-sm text-red-600 dark:text-red-400">{transcribeError}</p>
          )}

          {transcript && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0D141C] text-sm text-[#1E2633] dark:text-[#DCE3EC] whitespace-pre-wrap">
                {transcript}
              </div>
              <button
                type="button"
                onClick={() => onExplainWithRam(`Here is a transcribed voice note. Please analyze and help me expand it:\n\n"${transcript}"`)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#2B4C7E] text-white cursor-pointer"
              >
                <span>Discuss with RAM</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </section>

        {/* Manual WhatsApp Draft Studio */}
        <section className="p-5 rounded-xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#141A23] dark:text-[#F0F4F8]">
              WhatsApp Message Drafts
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              External messaging is never sent automatically. Prepare and review your message here, then open WhatsApp manually when you are ready.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={waRecipient}
              onChange={(e) => setWaRecipient(e.target.value)}
              placeholder="Recipient name (for reference)"
              className="px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0D141C] border border-slate-200 dark:border-slate-700"
            />
            <input
              type="text"
              value={waPhone}
              onChange={(e) => setWaPhone(e.target.value)}
              placeholder="Optional phone with country code (e.g. 9198...)"
              className="px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0D141C] border border-slate-200 dark:border-slate-700 tabular-nums"
            />
          </div>
          <textarea
            rows={3}
            value={waMessage}
            onChange={(e) => setWaMessage(e.target.value)}
            placeholder="Write or refine your message…"
            className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0D141C] border border-slate-200 dark:border-slate-700"
          />
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={!waMessage.trim()}
              onClick={() => {
                void navigator.clipboard.writeText(waMessage);
                setWaCopied(true);
                setTimeout(() => setWaCopied(false), 1600);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-40"
            >
              {waCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{waCopied ? 'Copied' : 'Copy Draft'}</span>
            </button>
            <button
              type="button"
              disabled={!waMessage.trim()}
              onClick={openWhatsApp}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#2B4C7E] hover:bg-[#223D66] text-white cursor-pointer disabled:opacity-40"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Review &amp; Open WhatsApp</span>
            </button>
            <button
              type="button"
              disabled={!waMessage.trim()}
              onClick={() =>
                onExplainWithRam(
                  `Help me polish this WhatsApp message${waRecipient ? ` to ${waRecipient}` : ''} so it is clear, polite, and concise:\n\n"${waMessage}"`
                )
              }
              className="text-xs font-medium text-[#2B4C7E] dark:text-[#7FA4DF] hover:underline cursor-pointer disabled:opacity-40 px-2"
            >
              Refine with RAM
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
