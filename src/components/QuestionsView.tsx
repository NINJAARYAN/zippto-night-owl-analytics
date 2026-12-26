import { useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, Download, Search } from 'lucide-react';
import type { AnalyticsData } from '../types';

interface Props {
  data: AnalyticsData;
}

export function QuestionsView({ data }: Props) {
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(6);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const filtered = data.questions_12.filter(
    (q) =>
      q.question.toLowerCase().includes(query.toLowerCase()) ||
      q.answer.toLowerCase().includes(query.toLowerCase()) ||
      q.detail.toLowerCase().includes(query.toLowerCase()) ||
      `q${q.id}`.includes(query.toLowerCase())
  );

  const copySql = (id: number, sql: string) => {
    navigator.clipboard.writeText(sql);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink">The 12 Business Questions — Answer Table & SQL</h2>
          <p className="text-xs text-ink-subtle mt-0.5">
            Definitions: Night = 00:00–04:00 IST · Since launch = ≥ 28 Sep 2026 00:00 IST · Cleaned, delivered orders only (316,981 total across 16 weeks)
          </p>
        </div>
        <a
          href="/api/sql"
          download="zippto_night_owl_queries.sql"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-accent text-white rounded-lg hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Download Full .sql File
        </a>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search questions, answers, or Q#..."
          className="w-full h-9 pl-9 pr-3 text-sm bg-surface border border-border rounded-lg text-ink placeholder:text-ink-subtle focus:outline-none focus:ring-2 focus:ring-accent/20"
        />
      </div>

      {/* Answer Table */}
      <div className="bg-surface border border-border rounded-xl overflow-hidden divide-y divide-border">
        <div className="hidden md:grid md:grid-cols-12 px-5 py-3 bg-surface-subtle/60 text-xs font-medium text-ink-subtle">
          <div className="col-span-1">#</div>
          <div className="col-span-5">Business Question</div>
          <div className="col-span-5">Verified Answer</div>
          <div className="col-span-1 text-right">SQL</div>
        </div>

        {filtered.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-ink-subtle">
            No matching questions found for "{query}".
          </div>
        ) : (
          filtered.map((q) => {
            const isOpen = expandedId === q.id;
            return (
              <div key={q.id}>
                <button
                  onClick={() => setExpandedId(isOpen ? null : q.id)}
                  className="w-full text-left px-5 py-4 hover:bg-surface-subtle/40 transition-colors cursor-pointer"
                >
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 items-start">
                    <div className="md:col-span-1 font-mono text-xs font-semibold text-accent tabular-nums">
                      Q{q.id}
                    </div>
                    <div className="md:col-span-5 text-sm font-medium text-ink">
                      {q.question}
                    </div>
                    <div className="md:col-span-5 space-y-1">
                      <p className="text-sm font-mono font-semibold text-ink tabular-nums">
                        {q.answer}
                      </p>
                      <p className="text-xs text-ink-muted leading-relaxed">
                        {q.detail}
                      </p>
                    </div>
                    <div className="md:col-span-1 flex md:justify-end items-center gap-1 text-xs text-ink-subtle">
                      <span className="md:hidden">{isOpen ? 'Hide SQL' : 'Show SQL'}</span>
                      {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </div>
                  </div>
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 bg-surface-subtle/30 border-t border-border/60">
                    <div className="pt-3 flex items-center justify-between mb-2">
                      <span className="text-xs font-medium text-ink-subtle">PostgreSQL / DuckDB query</span>
                      <button
                        onClick={() => copySql(q.id, q.sql)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-surface border border-border rounded-md text-ink-muted hover:text-ink cursor-pointer"
                      >
                        {copiedId === q.id ? <Check className="w-3.5 h-3.5 text-positive" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedId === q.id ? 'Copied' : 'Copy SQL'}
                      </button>
                    </div>
                    <pre className="p-4 rounded-lg bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
                      <code>{q.sql}</code>
                    </pre>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
