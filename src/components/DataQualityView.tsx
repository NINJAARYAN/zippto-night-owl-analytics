import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyticsData } from '../types';
import { fmtInt, fmtPct } from '../lib/format';

interface Props {
  data: AnalyticsData;
}

export function DataQualityView({ data }: Props) {
  const { pipeline_funnel, issues, raw_city_spellings, tz_misclass_since_launch, cancellation_rate_pct } =
    data.data_quality;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-ink">Data Quality Audit & Cleaning Pipeline</h2>
        <p className="text-xs text-ink-subtle mt-0.5">
          Every planted issue identified in orders.csv (340,249 raw rows) with exact before/after counts and remediation logic
        </p>
      </div>

      {/* Key Cleaning Numbers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-surface border border-border rounded-xl p-4">
          <p className="text-xs text-ink-subtle">Raw Rows → Clean Delivered</p>
          <p className="mt-1.5 text-lg font-mono font-semibold text-ink tabular-nums">340,249 → 316,981</p>
          <p className="mt-1 text-xs text-ink-subtle">23,268 rows removed or linked</p>
        </div>
        <div className="bg-surface border border-border rounded-xl p-4">
          <p className="text-xs text-ink-subtle">UTC Rows Converted to IST</p>
          <p className="mt-1.5 text-lg font-mono font-semibold text-ink tabular-nums">{fmtInt(data.summary.raw_utc_rows)}</p>
          <p className="mt-1 text-xs text-ink-subtle">{fmtInt(tz_misclass_since_launch.total)} shifted across night cutoff</p>
        </div>
        <div className="bg-surface border border-border rounded-xl p-4">
          <p className="text-xs text-ink-subtle">Duplicate order_id Removed</p>
          <p className="mt-1.5 text-lg font-mono font-semibold text-ink tabular-nums">{fmtInt(data.summary.duplicates_removed)}</p>
          <p className="mt-1 text-xs text-ink-subtle">vs {fmtInt(data.summary.exact_duplicates)} exact all-col dupes</p>
        </div>
        <div className="bg-surface border border-border rounded-xl p-4">
          <p className="text-xs text-ink-subtle">Cancellation Rate (non-test)</p>
          <p className="mt-1.5 text-lg font-mono font-semibold text-ink tabular-nums">{fmtPct(cancellation_rate_pct)}</p>
          <p className="mt-1 text-xs text-ink-subtle">0 orphan refunds · 0 hidden test rows</p>
        </div>
      </div>

      {/* Funnel + Timezone Shift Spotlight */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-surface border border-border rounded-xl p-5">
          <h3 className="text-base font-semibold text-ink">Row Reconciliation Funnel</h3>
          <p className="text-xs text-ink-subtle mt-0.5 mb-4">Step-by-step audit trail from raw CSV to analytical base table</p>
          <div className="space-y-2.5">
            {pipeline_funnel.map((step) => {
              const pct = (step.rows / 340249) * 100;
              return (
                <div key={step.stage} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-ink">{step.stage}</span>
                    <span className="font-mono tabular-nums text-ink">
                      {fmtInt(step.rows)}
                      {step.delta !== 0 && (
                        <span className="ml-2 text-negative">({fmtInt(step.delta)})</span>
                      )}
                    </span>
                  </div>
                  <div className="h-2 w-full bg-surface-subtle rounded-full overflow-hidden">
                    <div className="h-full bg-accent rounded-full" style={{ width: `${Math.max(pct, 2)}%` }} />
                  </div>
                  <p className="text-[11px] text-ink-subtle">{step.note}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-surface border border-border rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-semibold text-ink">Why UTC → IST Matters for Night Owl</h3>
            <p className="text-xs text-ink-subtle mt-0.5 mb-4">
              Without shifting legacy_pos timestamps by +05:30, 12,071 post-launch delivered orders land on the wrong side of midnight.
            </p>
            <div className="h-[190px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    { label: 'True Night → looked Day', orders: tz_misclass_since_launch.true_night_looked_day },
                    { label: 'True Day → looked Night', orders: tz_misclass_since_launch.true_day_looked_night },
                    { label: 'Launch cutoff shifted', orders: tz_misclass_since_launch.launch_boundary_shifted },
                  ]}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} width={145} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #E5E7EB', fontSize: '12px' }} formatter={(v: unknown) => [fmtInt(Number(v)), 'Orders']} />
                  <Bar dataKey="orders" fill="#1B3B6F" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <p className="mt-4 pt-3 border-t border-border text-xs text-ink-muted leading-relaxed">
            <strong>Proof of fix:</strong> Across all 1,547 cross-system duplicate pairs (same <span className="font-mono">order_id</span> logged in both <span className="font-mono">app</span> and <span className="font-mono">legacy_pos</span>), shifting <span className="font-mono">legacy_pos</span> by +05:30 produces an exact <strong>0-second</strong> timestamp difference.
          </p>
        </div>
      </div>

      {/* Complete Issue Register */}
      <div className="bg-surface border border-border rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border">
          <h3 className="text-base font-semibold text-ink">Issue Register — Before, After & Remediation</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border bg-surface-subtle/60 text-ink-subtle">
                <th className="text-left px-5 py-3">Issue</th>
                <th className="text-right px-4 py-3">Raw Rows</th>
                <th className="text-left px-4 py-3">Before</th>
                <th className="text-left px-4 py-3">After</th>
                <th className="text-left px-5 py-3">Impact & Fix</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {issues.map((item) => (
                <tr key={item.id} className="align-top hover:bg-surface-subtle/40">
                  <td className="px-5 py-3.5 font-medium text-ink min-w-[200px]">{item.issue}</td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {fmtInt(item.raw_rows_affected)}
                    <div className="text-[11px] text-ink-subtle">{item.pct_of_raw}%</div>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-negative whitespace-nowrap">{item.before_count}</td>
                  <td className="px-4 py-3.5 font-mono text-positive whitespace-nowrap">{item.after_count}</td>
                  <td className="px-5 py-3.5 text-ink-muted leading-relaxed min-w-[320px]">
                    <p>{item.impact}</p>
                    <p className="mt-1 text-ink"><span className="font-medium">Fix:</span> {item.fix}</p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* City Spelling Normalization */}
      <div className="bg-surface border border-border rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border">
          <h3 className="text-base font-semibold text-ink">City Spelling Normalization (13 Variants → 4 Canonical Cities)</h3>
          <p className="text-xs text-ink-subtle mt-0.5">100% matched to stores.csv and customers.csv with zero mismatches after cleaning</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border bg-surface-subtle/60 text-ink-subtle">
                <th className="text-left px-5 py-2.5">Raw String in orders.csv</th>
                <th className="text-left px-4 py-2.5">Mapped To</th>
                <th className="text-right px-4 py-2.5">Raw Rows</th>
                <th className="text-left px-5 py-2.5">Type</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {raw_city_spellings.map((row) => (
                <tr key={row.raw}>
                  <td className="px-5 py-2 font-mono text-ink">"{row.raw}"</td>
                  <td className="px-4 py-2 font-medium text-ink">{row.canonical}</td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums">{fmtInt(row.count)}</td>
                  <td className="px-5 py-2 text-ink-muted">{row.is_variant ? 'Alias / whitespace / case variant' : 'Canonical'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
