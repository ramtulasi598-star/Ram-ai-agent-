import { useMemo, useRef, useState } from 'react';
import Papa from 'papaparse';
import { ArrowUpRight, FileSpreadsheet, Search, Upload } from 'lucide-react';

interface DataLabViewProps {
  onAnalyzeWithRam: (prompt: string) => void;
}

interface ParsedTable {
  fileName: string;
  headers: string[];
  rows: Array<Record<string, string>>;
  rawText: string;
}

interface NumericStat {
  column: string;
  count: number;
  min: number;
  max: number;
  avg: number;
  sum: number;
}

export function DataLabView({ onAnalyzeWithRam }: DataLabViewProps) {
  const [table, setTable] = useState<ParsedTable | null>(null);
  const [textDoc, setTextDoc] = useState<{ fileName: string; content: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [question, setQuestion] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    setError(null);
    setTable(null);
    setTextDoc(null);
    setSearch('');

    if (file.size > 6 * 1024 * 1024) {
      setError('Please choose a file under 6 MB.');
      return;
    }

    const name = file.name.toLowerCase();
    const content = await file.text();

    if (name.endsWith('.csv') || name.endsWith('.tsv')) {
      const parsed = Papa.parse<Record<string, string>>(content, {
        header: true,
        skipEmptyLines: true,
        preview: 500,
      });
      if (parsed.errors.length > 0 && parsed.data.length === 0) {
        setError('Could not parse this spreadsheet file. Check that it uses valid CSV/TSV headers.');
        return;
      }
      const headers = parsed.meta.fields ?? Object.keys(parsed.data[0] ?? {});
      setTable({
        fileName: file.name,
        headers,
        rows: parsed.data,
        rawText: content.slice(0, 12000),
      });
    } else if (name.endsWith('.json')) {
      try {
        const json = JSON.parse(content) as unknown;
        if (Array.isArray(json) && json.length > 0 && typeof json[0] === 'object' && json[0] !== null) {
          const headers = Array.from(
            new Set(json.slice(0, 50).flatMap((r) => Object.keys(r as Record<string, unknown>)))
          );
          const rows = json.slice(0, 500).map((r) => {
            const obj = r as Record<string, unknown>;
            const row: Record<string, string> = {};
            for (const h of headers) {
              const v = obj[h];
              row[h] = v === undefined || v === null ? '' : String(v);
            }
            return row;
          });
          setTable({ fileName: file.name, headers, rows, rawText: content.slice(0, 12000) });
        } else {
          setTextDoc({ fileName: file.name, content: content.slice(0, 20000) });
        }
      } catch {
        setError('Invalid JSON format.');
      }
    } else {
      setTextDoc({ fileName: file.name, content: content.slice(0, 25000) });
    }
  };

  const numericStats = useMemo<NumericStat[]>(() => {
    if (!table) return [];
    const stats: NumericStat[] = [];
    for (const col of table.headers) {
      const nums: number[] = [];
      for (const row of table.rows) {
        const cleaned = (row[col] ?? '').replace(/[$,%\s,]/g, '');
        if (!cleaned) continue;
        const n = Number(cleaned);
        if (Number.isFinite(n)) nums.push(n);
      }
      if (nums.length >= Math.max(2, Math.floor(table.rows.length * 0.3))) {
        const sum = nums.reduce((a, b) => a + b, 0);
        stats.push({
          column: col,
          count: nums.length,
          min: Math.min(...nums),
          max: Math.max(...nums),
          avg: sum / nums.length,
          sum,
        });
      }
    }
    return stats;
  }, [table]);

  const filteredRows = useMemo(() => {
    if (!table) return [];
    const q = search.trim().toLowerCase();
    if (!q) return table.rows.slice(0, 80);
    return table.rows
      .filter((row) => Object.values(row).some((val) => val.toLowerCase().includes(q)))
      .slice(0, 80);
  }, [table, search]);

  const handleAnalyze = () => {
    const focus = question.trim() || 'Identify key patterns, anomalies, calculations, and practical next steps.';
    if (table) {
      const summaryLines = numericStats
        .map(
          (s) =>
            `- ${s.column}: count=${s.count}, min=${s.min.toFixed(2)}, max=${s.max.toFixed(2)}, avg=${s.avg.toFixed(2)}, sum=${s.sum.toFixed(2)}`
        )
        .join('\n');
      const sample = table.rows.slice(0, 25);
      onAnalyzeWithRam(
        `Please analyze this dataset (${table.fileName}, ${table.rows.length} rows previewed, columns: ${table.headers.join(', ')}).\n\nComputed numeric summary:\n${summaryLines || 'No numeric columns detected.'}\n\nFirst 25 rows (JSON):\n\`\`\`json\n${JSON.stringify(sample, null, 2).slice(0, 7000)}\n\`\`\`\n\nQuestion: ${focus}`
      );
    } else if (textDoc) {
      onAnalyzeWithRam(
        `Please read, summarize, and logically analyze this document (${textDoc.fileName}):\n\n\`\`\`\n${textDoc.content.slice(0, 12000)}\n\`\`\`\n\nQuestion: ${focus}`
      );
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#141A23] dark:text-[#F0F4F8]">
              Data &amp; File Lab
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Preview CSV, TSV, JSON spreadsheets or text/code documents locally, compute exact summaries, and send insights to RAM.
            </p>
          </div>
          <div>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.tsv,.json,.txt,.md,.py,.java,.js,.ts"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFile(f);
                if (fileRef.current) fileRef.current.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#2B4C7E] hover:bg-[#223D66] text-white cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Open File</span>
            </button>
          </div>
        </header>

        {error && (
          <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {!table && !textDoc && (
          <div
            onClick={() => fileRef.current?.click()}
            className="py-16 px-6 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-xl bg-white/60 dark:bg-[#111923]/60 hover:border-[#2B4C7E] transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-8 h-8 mx-auto text-slate-400" />
            <h2 className="mt-3 font-display text-base font-semibold text-[#141A23] dark:text-[#F0F4F8]">
              Drop in a spreadsheet or document
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Supports CSV, TSV, JSON tables, Markdown, TXT, Python, Java, JS/TS (parsed privately in your browser).
            </p>
          </div>
        )}

        {(table || textDoc) && (
          <div className="p-4 rounded-xl bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Optional: what should RAM look for in this file?"
              className="flex-1 px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0D141C] border border-slate-200 dark:border-slate-700 text-[#141A23] dark:text-[#EDF2F7]"
            />
            <button
              type="button"
              onClick={handleAnalyze}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#2B4C7E] hover:bg-[#223D66] text-white text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Analyze with RAM</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {table && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
              <span>
                <strong className="font-semibold text-[#141A23] dark:text-[#F0F4F8]">
                  {table.fileName}
                </strong>{' '}
                · <span className="tabular-nums">{table.rows.length}</span> rows ·{' '}
                <span className="tabular-nums">{table.headers.length}</span> columns
              </span>
              <div className="relative w-60">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter rows…"
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800"
                />
              </div>
            </div>

            {numericStats.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923]">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0E151E] text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="text-left px-3.5 py-2.5 font-medium">Numeric column</th>
                      <th className="text-right px-3.5 py-2.5 font-medium">Count</th>
                      <th className="text-right px-3.5 py-2.5 font-medium">Min</th>
                      <th className="text-right px-3.5 py-2.5 font-medium">Max</th>
                      <th className="text-right px-3.5 py-2.5 font-medium">Average</th>
                      <th className="text-right px-3.5 py-2.5 font-medium">Sum</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                    {numericStats.map((s) => (
                      <tr key={s.column}>
                        <td className="px-3.5 py-2 font-sans font-medium text-[#141A23] dark:text-[#F0F4F8]">
                          {s.column}
                        </td>
                        <td className="px-3.5 py-2 text-right">{s.count}</td>
                        <td className="px-3.5 py-2 text-right">{s.min.toFixed(2)}</td>
                        <td className="px-3.5 py-2 text-right">{s.max.toFixed(2)}</td>
                        <td className="px-3.5 py-2 text-right">{s.avg.toFixed(2)}</td>
                        <td className="px-3.5 py-2 text-right">{s.sum.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923]">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-[#0E151E] text-slate-500 dark:text-slate-400">
                  <tr>
                    {table.headers.map((h) => (
                      <th key={h} className="text-left px-3.5 py-2.5 font-medium whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredRows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      {table.headers.map((h) => (
                        <td
                          key={h}
                          className="px-3.5 py-2 whitespace-nowrap text-slate-700 dark:text-slate-300 tabular-nums"
                        >
                          {row[h]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {textDoc && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300">
              {textDoc.fileName} · <span className="tabular-nums">{textDoc.content.length}</span> characters previewed
            </div>
            <pre className="p-4 text-xs font-mono leading-relaxed overflow-x-auto text-slate-800 dark:text-slate-200 max-h-[420px]">
              {textDoc.content}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
