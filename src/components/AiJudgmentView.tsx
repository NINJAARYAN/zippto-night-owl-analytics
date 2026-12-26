export function AiJudgmentView() {
  const helpedItems = [
    {
      title: 'Rapid ETL & SQL prototyping',
      detail:
        'Drafted the initial PostgreSQL/DuckDB staging views, city alias mapping, and Welch’s t-test / two-proportion z-test formulas in minutes, cutting boilerplate so time could go into verification and business framing.',
    },
    {
      title: 'Automated anomaly scanning',
      detail:
        'Generated checks for hidden test orders (prefix "T", GMV ≤ ₹5), orphan refund IDs, city mismatches between orders/stores/customers, and timestamp diffs between cross-system duplicate pairs.',
    },
    {
      title: 'Executive narrative & dashboard scaffolding',
      detail:
        'Structured the interactive OLAP cube (576 cells), responsive Recharts visualizations, and 1-page CFO memo layout with print-ready PDF CSS and Indian Rupee Cr/L formatting.',
    },
  ];

  const checksItems = [
    {
      check: 'Zero-second duplicate residual proof',
      result: 'Verified across all 1,547 app vs legacy_pos duplicate pairs that shifting legacy_pos by +05:30 yields an exact 0-second residual.',
    },
    {
      check: 'Cross-table referential integrity',
      result: 'Confirmed 0 unknown customer_ids, 0 unknown store_ids, 0 city mismatches vs stores.csv/customers.csv, and 0 orphan refunds (10,005 / 10,005 matched).',
    },
    {
      check: 'Independent recomputation (SQL vs Python vs UI)',
      result: 'Every single KPI in Q1–Q12 was reconciled against both the standalone Python ETL pipeline and the React OLAP cube sum (316,981 delivered orders; -₹21.52/order night CM).',
    },
    {
      check: 'Experiment validity checks',
      result: 'Ran chi-square SRM check (p = 0.339), pre-launch orders/user balance (p = 0.826), and delivery-fee audit (100% of free_delivery night orders = ₹0; 100% of control night orders = ₹25).',
    },
  ];

  const wrongItems = [
    {
      title: '1. Primary Mistake: Naive exact-row deduplication missed 2,569 duplicates',
      whatAiSuggested:
        'Early cleaning boilerplate used DROP_DUPLICATES() across all columns (finding only 1,133 duplicate rows).',
      howCaught:
        'Checking COUNT(*) - COUNT(DISTINCT order_id) revealed 3,702 duplicate rows — 2,569 more than exact dedup caught! Inspecting sample pairs showed the same order_id arriving once from app (IST) and once from legacy_pos (UTC) or with different city spellings ("Mumbai" vs "Bombay").',
      fix: 'Deduplicated strictly on order_id after normalizing timestamps to IST and city names, retaining canonical app rows.',
    },
    {
      title: '2. Trusting the headline +14.85% A/B lift without checking week-by-week decay',
      whatAiSuggested:
        'An aggregate readout initially framed free delivery as a statistically significant winner (+14.85%, p < 0.0001).',
      howCaught:
        'Splitting the experiment across Weeks 9–16 exposed a textbook novelty collapse: +36.6% in W9, +27.2% in W10, fading to +7.5% (p = 0.062) in W15 and -0.03% (p = 0.994) in W16.',
      fix: 'Flipped the recommendation from "consider free delivery" to "end free delivery immediately" — saving ₹2.63L+ in wasted fee waivers.',
    },
    {
      title: '3. Calling night operations "more reliable" from raw on-time % (80.3% vs 66.6%)',
      whatAiSuggested:
        'Reading Q5 at face value suggests night deliveries outperform daytime deliveries on reliability.',
      howCaught:
        'Auditing promised_minutes revealed night orders have a 15-minute SLA vs 10 minutes during the day. At the same 10-min bar, night achieves only 28.4% on-time (mean 12.51 min vs 9.12 min day).',
      fix: 'Explicitly annotated Q5 and added an apples-to-apples SLA comparison card in Unit Economics and the CFO Memo.',
    },
    {
      title: '4. Discount > GMV anomaly was actually test QA data',
      whatAiSuggested:
        'Initial raw check flagged 163 delivered orders with discount > GMV (₹75 SAVE15 on ₹1 GMV) and risked capping or dropping real-looking promos.',
      howCaught:
        'Cross-checking is_test showed 100% of those 163 rows belonged to C_TEST_QA (is_test = True). Zero non-test delivered orders have discount > GMV.',
      fix: 'Filtered is_test = True cleanly without distorting genuine SAVE15 or NIGHT15 promo math.',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-ink">AI Judgment: How AI Helped, How It Was Verified & Where It Was Wrong</h2>
        <p className="text-xs text-ink-subtle mt-0.5">
          Honest, specific engineering audit documenting human analytical oversight over AI-assisted workflows
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-surface border border-border rounded-xl p-5 space-y-4">
          <h3 className="text-base font-semibold text-ink">Where AI Helped</h3>
          <div className="space-y-3">
            {helpedItems.map((item) => (
              <div key={item.title} className="pb-3 border-b border-border last:border-b-0 last:pb-0">
                <p className="text-sm font-medium text-ink">{item.title}</p>
                <p className="mt-1 text-xs text-ink-muted leading-relaxed">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-surface border border-border rounded-xl p-5 space-y-4">
          <h3 className="text-base font-semibold text-ink">How Every Number Was Checked</h3>
          <div className="space-y-3">
            {checksItems.map((item) => (
              <div key={item.check} className="pb-3 border-b border-border last:border-b-0 last:pb-0">
                <p className="text-sm font-medium text-ink">{item.check}</p>
                <p className="mt-1 text-xs text-ink-muted leading-relaxed">{item.result}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-surface border border-border rounded-xl p-5 space-y-5">
        <div>
          <h3 className="text-base font-semibold text-ink">Where AI Was Wrong — Concrete Catches & Fixes</h3>
          <p className="text-xs text-ink-subtle mt-0.5">
            Four real pitfalls caught during verification that would have changed the business recommendation
          </p>
        </div>
        <div className="divide-y divide-border">
          {wrongItems.map((w) => (
            <div key={w.title} className="py-4 first:pt-0 last:pb-0 space-y-2">
              <p className="text-sm font-semibold text-ink">{w.title}</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs leading-relaxed">
                <div>
                  <span className="font-medium text-negative">Mistake / Trap:</span>{' '}
                  <span className="text-ink-muted">{w.whatAiSuggested}</span>
                </div>
                <div>
                  <span className="font-medium text-ink">How it was caught:</span>{' '}
                  <span className="text-ink-muted">{w.howCaught}</span>
                </div>
                <div>
                  <span className="font-medium text-positive">Fix applied:</span>{' '}
                  <span className="text-ink-muted">{w.fix}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
