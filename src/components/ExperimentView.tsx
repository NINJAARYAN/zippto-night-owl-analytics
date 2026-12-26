import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyticsData } from '../types';
import { fmtInt, fmtInr, fmtInrSigned, fmtP, fmtPct } from '../lib/format';

interface Props {
  data: AnalyticsData;
}

export function ExperimentView({ data }: Props) {
  const { srm, balance, metrics, weekly_novelty, by_city } = data.experiment;

  const metricRows = [
    {
      name: 'Night Conversion (% assigned)',
      treat: `${metrics.conversion.p_treat.toFixed(2)}%`,
      ctrl: `${metrics.conversion.p_ctrl.toFixed(2)}%`,
      diff: `${metrics.conversion.diff_pp >= 0 ? '+' : ''}${metrics.conversion.diff_pp.toFixed(2)} pp`,
      ci: `[${metrics.conversion.ci_low_pp.toFixed(2)}, ${metrics.conversion.ci_high_pp.toFixed(2)}] pp`,
      p: metrics.conversion.p_value,
      note: 'Not significant — promo didn’t win new night buyers',
    },
    {
      name: 'Night Orders / Assigned User',
      treat: metrics.orders_per_user.mean_treat.toFixed(4),
      ctrl: metrics.orders_per_user.mean_ctrl.toFixed(4),
      diff: `+${metrics.orders_per_user.lift_pct?.toFixed(2)}%`,
      ci: `[+${metrics.orders_per_user.ci_low.toFixed(4)}, +${metrics.orders_per_user.ci_high.toFixed(4)}]`,
      p: metrics.orders_per_user.p_value,
      note: 'Significant headline lift — but decays to 0% by W16',
    },
    {
      name: 'Orders / Active Night User',
      treat: metrics.orders_per_active_user.mean_treat.toFixed(3),
      ctrl: metrics.orders_per_active_user.mean_ctrl.toFixed(3),
      diff: `+${metrics.orders_per_active_user.lift_pct?.toFixed(2)}%`,
      ci: `[+${metrics.orders_per_active_user.ci_low.toFixed(3)}, +${metrics.orders_per_active_user.ci_high.toFixed(3)}]`,
      p: metrics.orders_per_active_user.p_value,
      note: 'Driven by higher frequency among existing buyers',
    },
    {
      name: 'Night AOV (GMV)',
      treat: fmtInr(metrics.aov.mean_treat),
      ctrl: fmtInr(metrics.aov.mean_ctrl),
      diff: fmtInrSigned(metrics.aov.diff),
      ci: `[${fmtInrSigned(metrics.aov.ci_low)}, ${fmtInrSigned(metrics.aov.ci_high)}]`,
      p: metrics.aov.p_value,
      note: 'No basket-size change',
    },
    {
      name: 'Variable CM / Night Order',
      treat: fmtInr(metrics.var_cm_per_order.mean_treat),
      ctrl: fmtInr(metrics.var_cm_per_order.mean_ctrl),
      diff: `${fmtInrSigned(metrics.var_cm_per_order.diff)} (${metrics.var_cm_per_order.lift_pct?.toFixed(1)}%)`,
      ci: `[${fmtInrSigned(metrics.var_cm_per_order.ci_low)}, ${fmtInrSigned(metrics.var_cm_per_order.ci_high)}]`,
      p: metrics.var_cm_per_order.p_value,
      note: 'Direct ₹25 delivery fee giveaway',
    },
    {
      name: 'Variable CM / Assigned User',
      treat: fmtInr(metrics.var_cm_per_user.mean_treat),
      ctrl: fmtInr(metrics.var_cm_per_user.mean_ctrl),
      diff: `${fmtInrSigned(metrics.var_cm_per_user.diff)} (${metrics.var_cm_per_user.lift_pct?.toFixed(1)}%)`,
      ci: `[${fmtInrSigned(metrics.var_cm_per_user.ci_low)}, ${fmtInrSigned(metrics.var_cm_per_user.ci_high)}]`,
      p: metrics.var_cm_per_user.p_value,
      note: 'Net -₹2.63L value destruction across 21,098 users',
    },
    {
      name: 'Day Orders / User (Post-Launch)',
      treat: metrics.day_orders_per_user_post.mean_treat.toFixed(3),
      ctrl: metrics.day_orders_per_user_post.mean_ctrl.toFixed(3),
      diff: `+${metrics.day_orders_per_user_post.lift_pct?.toFixed(2)}%`,
      ci: `[${metrics.day_orders_per_user_post.ci_low.toFixed(3)}, +${metrics.day_orders_per_user_post.ci_high.toFixed(3)}]`,
      p: metrics.day_orders_per_user_post.p_value,
      note: 'No significant daytime spillover / cannibalization',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-ink">Free-Delivery A/B Experiment Readout</h2>
        <p className="text-xs text-ink-subtle mt-0.5">
          Randomized 50/50 split on 28 Sep 2026 · Treatment: ₹0 night delivery fee vs Control: ₹25 night delivery fee (daytime fee ₹15 for both)
        </p>
      </div>

      {/* SRM & Balance Verification Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-surface border border-border rounded-xl p-5">
          <p className="text-xs text-ink-subtle">Sample Ratio Mismatch (SRM) · PASS</p>
          <p className="mt-1.5 text-2xl font-mono font-semibold text-ink tabular-nums">
            p = {srm.p_value.toFixed(4)}
          </p>
          <p className="mt-1 text-xs text-ink-muted tabular-nums">
            {fmtInt(srm.free_delivery_users)} ({srm.free_delivery_pct}%) vs {fmtInt(srm.control_users)} ({srm.control_pct}%) · χ² = {srm.chi2}
          </p>
        </div>
        <div className="bg-surface border border-border rounded-xl p-5">
          <p className="text-xs text-ink-subtle">Pre-Launch Orders / User Balance · PASS</p>
          <p className="mt-1.5 text-2xl font-mono font-semibold text-ink tabular-nums">
            p = {balance.pre_launch_orders_per_user.p_value.toFixed(3)}
          </p>
          <p className="mt-1 text-xs text-ink-muted tabular-nums">
            FD {balance.pre_launch_orders_per_user.mean_treat.toFixed(3)} vs Ctrl {balance.pre_launch_orders_per_user.mean_ctrl.toFixed(3)} (W1–W8)
          </p>
        </div>
        <div className="bg-surface border border-border rounded-xl p-5">
          <p className="text-xs text-ink-subtle">Pre-Launch AOV Balance · PASS</p>
          <p className="mt-1.5 text-2xl font-mono font-semibold text-ink tabular-nums">
            p = {balance.pre_launch_aov.p_value.toFixed(3)}
          </p>
          <p className="mt-1 text-xs text-ink-muted tabular-nums">
            FD {fmtInr(balance.pre_launch_aov.mean_treat)} vs Ctrl {fmtInr(balance.pre_launch_aov.mean_ctrl)}
          </p>
        </div>
      </div>

      {/* Showstopper: Novelty Decay Chart */}
      <div className="bg-surface border border-border rounded-xl p-5">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3 mb-4">
          <div className="max-w-2xl">
            <h3 className="text-base font-semibold text-ink">Novelty Effect Decay: Lift Collapsed from +36.6% to -0.03%</h3>
            <p className="text-xs text-ink-subtle mt-0.5">
              Weekly % lift in night orders per assigned user (Free Delivery vs Control). By Week 15 (p = 0.062) and Week 16 (p = 0.994), the lift is statistically indistinguishable from zero.
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-xs text-ink-subtle">Week 16 lift</p>
            <p className="text-xl font-mono font-semibold text-negative tabular-nums">-0.03%</p>
            <p className="text-[11px] font-mono text-ink-subtle">p = 0.994</p>
          </div>
        </div>
        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={weekly_novelty} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}%`} domain={[-8, 46]} />
              <Tooltip
                contentStyle={{ borderRadius: '8px', border: '1px solid #E5E7EB', fontSize: '12px' }}
                formatter={(v: unknown, name: unknown) => {
                  if (name === 'lift_pct') return [`${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(2)}%`, 'Lift vs Control'];
                  return [Number(v).toFixed(4), String(name)];
                }}
              />
              <ReferenceLine y={0} stroke="#0F172A" />
              <Bar dataKey="lift_pct" radius={[4, 4, 0, 0]} maxBarSize={44}>
                {weekly_novelty.map((w) => (
                  <Cell key={w.week} fill={w.p_value < 0.05 ? '#1B3B6F' : '#CBD5E1'} />
                ))}
              </Bar>
              <Line type="monotone" dataKey="lift_pct" stroke="#DC2626" strokeWidth={2} dot={{ r: 3, fill: '#DC2626' }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-ink-muted">
          <span>Dark blue bars: statistically significant (p &lt; 0.05)</span>
          <span>Gray bars (W15–W16): not significant (p ≥ 0.05)</span>
        </div>
      </div>

      {/* Statistical Results Table */}
      <div className="bg-surface border border-border rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border">
          <h3 className="text-base font-semibold text-ink">Primary & Secondary Experiment Metrics (Welch’s t-test / 2-Prop z-test)</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border bg-surface-subtle/60 text-ink-subtle">
                <th className="text-left px-5 py-3">Metric</th>
                <th className="text-right px-4 py-3">Free Delivery (₹0)</th>
                <th className="text-right px-4 py-3">Control (₹25)</th>
                <th className="text-right px-4 py-3">Delta / Lift</th>
                <th className="text-right px-4 py-3">95% CI</th>
                <th className="text-right px-4 py-3">p-value</th>
                <th className="text-left px-5 py-3">Interpretation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {metricRows.map((row) => (
                <tr key={row.name} className="hover:bg-surface-subtle/40">
                  <td className="px-5 py-3 font-medium text-ink">{row.name}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{row.treat}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{row.ctrl}</td>
                  <td className={`px-4 py-3 text-right font-mono tabular-nums font-medium ${row.p < 0.05 ? (row.diff.startsWith('-') ? 'text-negative' : 'text-accent') : 'text-ink-subtle'}`}>
                    {row.diff}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-ink-muted">{row.ci}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{fmtP(row.p)}</td>
                  <td className="px-5 py-3 text-ink-muted">{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* City Lift & Balance Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-surface border border-border rounded-xl p-5">
          <h3 className="text-base font-semibold text-ink">Lift & Margin Impact by City</h3>
          <p className="text-xs text-ink-subtle mt-0.5 mb-4">Free delivery cut variable CM/order by ~₹25 in every single city</p>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border text-ink-subtle">
                <th className="text-left py-2">City</th>
                <th className="text-right py-2">FD Rate</th>
                <th className="text-right py-2">Ctrl Rate</th>
                <th className="text-right py-2">Lift</th>
                <th className="text-right py-2">p-value</th>
                <th className="text-right py-2">FD Var CM</th>
                <th className="text-right py-2">Ctrl Var CM</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {by_city.map((c) => (
                <tr key={c.city}>
                  <td className="py-2.5 font-medium text-ink">{c.city}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums">{c.fd_rate.toFixed(3)}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums">{c.ct_rate.toFixed(3)}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-accent font-medium">+{c.lift_pct.toFixed(2)}%</td>
                  <td className="py-2.5 text-right font-mono tabular-nums">{fmtP(c.p_value)}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-negative">{fmtInr(c.fd_var_cm_per_order)}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-positive">{fmtInr(c.ct_var_cm_per_order)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-5 bg-surface border border-border rounded-xl p-5">
          <h3 className="text-base font-semibold text-ink">City Assignment Balance Check</h3>
          <p className="text-xs text-ink-subtle mt-0.5 mb-4">Identical geographic mix across both arms</p>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border text-ink-subtle">
                <th className="text-left py-2">City</th>
                <th className="text-right py-2">FD Share</th>
                <th className="text-right py-2">Ctrl Share</th>
                <th className="text-right py-2">Diff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {balance.city_mix.map((c) => (
                <tr key={c.city}>
                  <td className="py-2.5 font-medium text-ink">{c.city}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums">{fmtPct(c.free_delivery_pct)}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums">{fmtPct(c.control_pct)}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums text-ink-subtle">
                    {(c.free_delivery_pct - c.control_pct >= 0 ? '+' : '')}{(c.free_delivery_pct - c.control_pct).toFixed(2)} pp
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
