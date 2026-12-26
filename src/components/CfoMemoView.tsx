import { useState } from 'react';
import { Check, Copy, Printer } from 'lucide-react';
import type { AnalyticsData } from '../types';
import { fmtInrCompact } from '../lib/format';

interface Props {
  data: AnalyticsData;
}

const THREE_LINE_SUMMARY = `Zippto Night Owl settles the CFO vs Growth debate across 316,981 cleaned delivered orders: midnight-to-4 AM delivery loses ₹21.52/order overall (-₹6.31L in 8 weeks), driven by fixed night-store overhead (₹2,300/store-night) and the free-delivery promo whose lift decayed from +36.6% in Week 9 to -0.03% by Week 16 (p = 0.994). Built an interactive React/TypeScript OLAP dashboard with a full PostgreSQL/DuckDB cleaning pipeline, A/B experiment readout, 4-week demand forecast, CFO memo, and a Gemini-powered Ask the Data chat. Next, end free delivery, pause Gurugram/Hyderabad nights, pilot a ₹35 night fee in Bengaluru and Mumbai (+₹1.17L/yr projected), and A/B test a ₹299 minimum order value.`;

export function CfoMemoView({ data }: Props) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(THREE_LINE_SUMMARY);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink">1-Page CFO Decision Memo</h2>
          <p className="text-xs text-ink-subtle mt-0.5">Formatted for executive review and clean single-page PDF export</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-surface border border-border rounded-lg text-ink hover:bg-surface-subtle transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-positive" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied 3-line summary' : 'Copy 3-line summary'}
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-accent text-white rounded-lg hover:bg-accent-hover transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save PDF
          </button>
        </div>
      </div>

      {/* Print-ready 1-page Memo Sheet */}
      <article className="print-sheet bg-surface border border-border rounded-xl p-8 md:p-10 max-w-4xl mx-auto space-y-6">
        {/* Memo Header */}
        <header className="border-b border-ink/15 pb-5 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-accent tracking-wide">Internal Decision Memorandum · Finance & Growth</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-ink">
              Zippto Night Owl: Keep, Fix, or Exit?
            </h1>
          </div>
          <div className="text-xs text-ink-muted space-y-0.5 sm:text-right">
            <p><span className="text-ink-subtle">To:</span> Chief Financial Officer, VP Growth</p>
            <p><span className="text-ink-subtle">Date:</span> 26 December 2026</p>
            <p><span className="text-ink-subtle">Window:</span> 28 Sep – 22 Nov 2026 (W9–W16)</p>
          </div>
        </header>

        {/* Decision Box */}
        <section className="bg-surface-subtle rounded-lg p-5">
          <p className="text-xs font-semibold text-ink-subtle">Decision</p>
          <p className="mt-1.5 text-lg font-semibold text-ink leading-snug">
            Do not shut down Night Owl globally, and do not subsidize it with free delivery. Immediately end the free-delivery waiver, pause night operations in Gurugram and Hyderabad, and retain Bengaluru and Mumbai at a ₹25 delivery fee (with a 4-week test of ₹35 / ₹299 MOV).
          </p>
          <p className="mt-2 text-xs text-ink-muted">
            Projected financial swing: from <span className="font-mono font-semibold text-negative tabular-nums">-₹48.8L/year</span> status quo to <span className="font-mono font-semibold text-positive tabular-nums">+₹1.2L/year</span> at ₹35 fee (or <span className="font-mono font-semibold text-ink tabular-nums">-₹1.8L/year</span> conservative at ₹25 fee with trend decay) — saving <span className="font-mono font-semibold tabular-nums">~₹47L–₹50L annually</span> while preserving 65% of high-intent night customers.
          </p>
        </section>

        {/* 3 Core Pieces of Evidence */}
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-ink border-b border-border pb-2">
            Three Pieces of Evidence
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="space-y-1.5">
              <p className="text-xs font-mono font-semibold text-accent">01 · Fixed Cost Concentration</p>
              <h3 className="text-sm font-semibold text-ink">Loss is a city-utilization problem, not unit demand.</h3>
              <p className="text-xs text-ink-muted leading-relaxed">
                Every night order earns <span className="font-mono tabular-nums">+₹48.71</span> in variable CM before fixed store cost. At ₹25 fee (control), breakeven is <span className="font-mono tabular-nums">37.2</span> orders/store-night. Bengaluru (<span className="font-mono tabular-nums">45.0</span>) and Mumbai (<span className="font-mono tabular-nums">40.1</span>) are already profitable (<span className="font-mono text-positive">+₹10.67</span> and <span className="font-mono text-positive">+₹4.52</span>/order). Gurugram (<span className="font-mono tabular-nums">23.4</span>) and Hyderabad (<span className="font-mono tabular-nums">22.6</span>) create <span className="font-mono text-negative">83%</span> of total net losses (-₹5.29L of -₹6.31L).
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-mono font-semibold text-accent">02 · Free Delivery Destroyed Value</p>
              <h3 className="text-sm font-semibold text-ink">Novelty lift evaporated to 0% by Week 16.</h3>
              <p className="text-xs text-ink-muted leading-relaxed">
                The headline <span className="font-mono tabular-nums">+14.85%</span> lift (<span className="font-mono tabular-nums">p &lt; 0.0001</span>) hides a sharp decay: Week 9 was <span className="font-mono tabular-nums">+36.6%</span>, Week 15 faded to <span className="font-mono tabular-nums">+7.5%</span> (<span className="font-mono tabular-nums">p = 0.062</span>), and Week 16 hit <span className="font-mono tabular-nums">-0.03%</span> (<span className="font-mono tabular-nums">p = 0.994</span>). Conversion never moved significantly (<span className="font-mono tabular-nums">21.53%</span> vs <span className="font-mono tabular-nums">21.18%</span>, <span className="font-mono tabular-nums">p = 0.377</span>). Waiving ₹25 cut variable CM/user by <span className="font-mono text-negative">-31.0%</span> (₹27.82 vs ₹40.30).
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-mono font-semibold text-accent">03 · No Daytime Habit Halo</p>
              <h3 className="text-sm font-semibold text-ink">Growth’s daytime habit claim isn’t supported.</h3>
              <p className="text-xs text-ink-muted leading-relaxed">
                Night users did not increase daytime ordering after launch (pre→post change <span className="font-mono tabular-nums">-0.015</span> orders vs <span className="font-mono tabular-nums">+0.038</span> for day-only users; DiD <span className="font-mono tabular-nums">-0.053, p = 0.089</span>). Free-delivery users also showed no significant daytime lift (<span className="font-mono tabular-nums">3.454</span> vs <span className="font-mono tabular-nums">3.421, p = 0.275</span>). Meanwhile, night refund rate is <span className="font-mono tabular-nums">1.5×</span> higher (<span className="font-mono tabular-nums">2.72%</span> vs <span className="font-mono tabular-nums">1.81%</span>).
              </p>
            </div>
          </div>
        </section>

        {/* Financial Summary Table */}
        <section className="space-y-2.5">
          <h2 className="text-sm font-semibold text-ink border-b border-border pb-2">
            Projected 4-Week & Annualized Impact (Next 28 Nights)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border text-ink-subtle">
                  <th className="text-left py-2">Scenario</th>
                  <th className="text-right py-2">Stores</th>
                  <th className="text-right py-2">4W Orders</th>
                  <th className="text-right py-2">CM / Order</th>
                  <th className="text-right py-2">4W CM</th>
                  <th className="text-right py-2">Annualized CM</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.bonus.forecast.scenarios.map((s) => (
                  <tr key={s.id} className={s.id === 'blr_mum_35' ? 'bg-accent-soft/60 font-medium' : ''}>
                    <td className="py-2 text-ink">{s.name}</td>
                    <td className="py-2 text-right font-mono tabular-nums">{s.stores}</td>
                    <td className="py-2 text-right font-mono tabular-nums">{s.projected_orders_4w.toLocaleString('en-IN')}</td>
                    <td className={`py-2 text-right font-mono tabular-nums ${s.cm_per_order > 0 ? 'text-positive' : s.cm_per_order < 0 ? 'text-negative' : 'text-ink-subtle'}`}>
                      {s.cm_per_order === 0 ? '—' : `₹${s.cm_per_order.toFixed(2)}`}
                    </td>
                    <td className={`py-2 text-right font-mono tabular-nums ${s.projected_cm_4w > 0 ? 'text-positive' : s.projected_cm_4w < 0 ? 'text-negative' : 'text-ink-subtle'}`}>
                      {s.projected_cm_4w === 0 ? '₹0' : fmtInrCompact(s.projected_cm_4w)}
                    </td>
                    <td className={`py-2 text-right font-mono tabular-nums ${s.projected_cm_annual > 0 ? 'text-positive' : s.projected_cm_annual < 0 ? 'text-negative' : 'text-ink-subtle'}`}>
                      {s.projected_cm_annual === 0 ? '₹0' : fmtInrCompact(s.projected_cm_annual)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-ink-subtle">
            Note: Forecast applies observed -1.39%/week trend decay (MAPE 3.58%). Actual contribution margin includes fixed ₹2,300/store-night cost; refund-loss sensitivity lowers CM by ~₹2.84/night order.
          </p>
        </section>

        {/* Risks & Action Plan */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1">
          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-ink border-b border-border pb-2">Key Risks & Mitigations</h2>
            <ul className="space-y-1.5 text-xs text-ink-muted list-disc pl-4">
              <li><strong className="text-ink">Competitor churn in GUR/HYD:</strong> Re-evaluate only via dark-store consolidation (1–2 central hub stores per city instead of 4) once demand hits ≥38 orders/hub-night.</li>
              <li><strong className="text-ink">Fee hike elasticity risk:</strong> Our ₹35 scenario assumes -10% volume loss. Run a 50/50 test (₹25 vs ₹35) in BLR/MUM before rolling out ₹35 permanently.</li>
              <li><strong className="text-ink">SLA & refund quality drag:</strong> Night’s 80.3% on-time rate uses a 15-min SLA (vs 10-min day). On a 10-min bar, night hits only 28.4%. Audit night picking errors driving 2.72% refunds.</li>
            </ul>
          </div>
          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-ink border-b border-border pb-2">30-Day Execution Plan</h2>
            <ol className="space-y-1.5 text-xs text-ink-muted list-decimal pl-4">
              <li><strong className="text-ink">Day 1:</strong> Turn off free-delivery experiment; restore ₹25 fee across all night orders (immediate ~₹1.2L/month CM recovery).</li>
              <li><strong className="text-ink">Day 7:</strong> Pause night shifts at 8 stores in Gurugram & Hyderabad (saves ₹5.15L per 28 nights in fixed store overhead).</li>
              <li><strong className="text-ink">Day 14:</strong> Launch ₹299 MOV + ₹35 fee test in BLR/MUM and tighten SKU assortment to top-200 fast-moving items to cut 2.72% night refunds.</li>
            </ol>
          </div>
        </section>
      </article>
    </div>
  );
}
