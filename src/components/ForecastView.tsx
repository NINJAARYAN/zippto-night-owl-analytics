import { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyticsData } from '../types';
import { fmtInt, fmtInr, fmtInrCompact, fmtInrSigned, fmtP } from '../lib/format';

interface Props {
  data: AnalyticsData;
}

const CITY_KEYS = ['Bengaluru', 'Mumbai', 'Gurugram', 'Hyderabad'] as const;

export function ForecastView({ data }: Props) {
  const { halo, forecast } = data.bonus;

  // Interactive Scenario Simulator state
  const [openCities, setOpenCities] = useState<string[]>(['Bengaluru', 'Mumbai']);
  const [fee, setFee] = useState<number>(35);
  const [elasticity, setElasticity] = useState<number>(10); // % volume change per ₹10 fee increase above ₹25

  const chartSeries = useMemo(() => {
    const hist = forecast.daily_history.map((d) => ({
      label: d.label,
      actual: d.actual,
      forecast: null as number | null,
      band95: null as [number, number] | null,
    }));
    const lastHist = forecast.daily_history[forecast.daily_history.length - 1];
    const fc = forecast.daily_forecast.map((d, idx) => ({
      label: d.label,
      actual: idx === 0 ? null : null,
      forecast: d.forecast,
      band95: [d.low_95, d.high_95] as [number, number],
    }));
    if (hist.length > 0 && fc.length > 0) {
      hist[hist.length - 1].forecast = lastHist.actual;
    }
    return [...hist, ...fc];
  }, [forecast]);

  const sim = useMemo(() => {
    // Baseline: control group (₹25 fee) scaled to 28-day forecast volume
    const ctrlRate = data.experiment.metrics.orders_per_user.mean_ctrl;
    const blendedRate =
      (data.experiment.summary_groups.free_delivery.orders + data.experiment.summary_groups.control.orders) /
      (data.experiment.srm.free_delivery_users + data.experiment.srm.control_users);
    const totalCtrl4w = forecast.total_4w_forecast * (ctrlRate / blendedRate);
    const totalCtrlOrdersAll = data.experiment.by_city.reduce((s, c) => s + c.ct_orders, 0);

    let orders4w = 0;
    let varCm4w = 0;
    let storesOpen = 0;
    const feeDelta = fee - 25; // positive = higher fee than control ₹25
    const demandMultiplier = Math.max(0.25, 1 - (feeDelta / 10) * (elasticity / 100));

    for (const cName of openCities) {
      const cExp = data.experiment.by_city.find((x) => x.city === cName);
      if (!cExp) continue;
      const cityShare = cExp.ct_orders / totalCtrlOrdersAll;
      const cOrders = totalCtrl4w * cityShare * demandMultiplier;
      const cVarCmPerOrd = cExp.ct_var_cm_per_order + feeDelta;
      orders4w += cOrders;
      varCm4w += cOrders * cVarCmPerOrd;
      storesOpen += 4;
    }
    const fixed4w = storesOpen * 28 * data.meta.cost_sheet.night_store_cost_per_store_per_night_inr;
    const totalCm4w = varCm4w - fixed4w;
    return {
      storesOpen,
      orders4w: Math.round(orders4w),
      fixed4w,
      totalCm4w,
      annualCm: totalCm4w * 13,
      cmPerOrder: orders4w > 0 ? totalCm4w / orders4w : 0,
    };
  }, [data, forecast, openCities, fee, elasticity]);

  const toggleCity = (c: string) => {
    setOpenCities((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-ink">Bonus Analyses: Daytime Halo, 4-Week Forecast & Scenario Simulator</h2>
        <p className="text-xs text-ink-subtle mt-0.5">
          Testing Growth’s habit hypothesis via Difference-in-Differences, forecasting Weeks 17–20 (MAPE {forecast.mape_pct}%), and modeling CFO profitability levers
        </p>
      </div>

      {/* Bonus 1: Halo / Cannibalization DiD */}
      <div className="bg-surface border border-border rounded-xl p-5">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 mb-4">
          <div className="max-w-2xl">
            <h3 className="text-base font-semibold text-ink">Do Night Users Order More During the Day Too?</h3>
            <p className="text-xs text-ink-subtle mt-0.5">
              Difference-in-Differences (DiD) comparing pre-launch (W1–W8) vs post-launch (W9–W16) daytime orders per user for customers who tried Night Owl vs day-only customers.
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-xs text-ink-subtle">DiD Estimate</p>
            <p className="text-xl font-mono font-semibold text-ink tabular-nums">{halo.did.diff.toFixed(3)} ord/user</p>
            <p className="text-[11px] font-mono text-ink-subtle">p = {fmtP(halo.did.p_value)} (Not positive)</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border bg-surface-subtle/60 text-ink-subtle">
                <th className="text-left px-4 py-2.5">Customer Cohort</th>
                <th className="text-right px-4 py-2.5">Users</th>
                <th className="text-right px-4 py-2.5">Pre-Launch Day Ord/User</th>
                <th className="text-right px-4 py-2.5">Post-Launch Day Ord/User</th>
                <th className="text-right px-4 py-2.5">Change</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <tr>
                <td className="px-4 py-2.5 font-medium text-ink">Night Owl Users (≥1 night order)</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtInt(halo.night_users_count)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{halo.night_users_pre_day.toFixed(3)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{halo.night_users_post_day.toFixed(3)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-negative">{halo.night_users_change.toFixed(3)}</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-medium text-ink">Day-Only Users (0 night orders)</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtInt(halo.day_only_users_count)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{halo.day_only_pre_day.toFixed(3)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{halo.day_only_post_day.toFixed(3)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-positive">+{halo.day_only_change.toFixed(3)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-ink-muted">
          <strong>Verdict:</strong> Night Owl shows <strong>no daytime halo</strong>. Daytime orders dipped slightly among night users (-0.015 vs +0.038 for day-only, p = 0.089) — mild evidence against Growth’s habit-building claim.
        </p>
      </div>

      {/* Bonus 2: 4-Week Demand Forecast */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-surface border border-border rounded-xl p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h3 className="text-base font-semibold text-ink">4-Week Night Demand Forecast (23 Nov – 20 Dec 2026)</h3>
              <p className="text-xs text-ink-subtle mt-0.5">
                {forecast.method} · Slope: {forecast.slope_orders_per_day} orders/day ({forecast.weekly_growth_pct}%/wk) · In-sample MAPE: {forecast.mape_pct}%
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-xs text-ink-subtle">Forecast W17–W20</p>
              <p className="text-xl font-mono font-semibold text-ink tabular-nums">{fmtInt(forecast.total_4w_forecast)} orders</p>
            </div>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748B' }} interval={6} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} domain={['auto', 'auto']} />
                <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #E5E7EB', fontSize: '12px' }} />
                <ReferenceLine x="22 Nov" stroke="#64748B" strokeDasharray="4 4" label={{ value: 'Forecast', position: 'top', fill: '#64748B', fontSize: 10 }} />
                <Area type="monotone" dataKey="band95" stroke="none" fill="#1B3B6F" fillOpacity={0.12} name="95% CI" />
                <Line type="monotone" dataKey="actual" stroke="#0F172A" strokeWidth={1.75} dot={false} name="Actual" connectNulls={false} />
                <Line type="monotone" dataKey="forecast" stroke="#1B3B6F" strokeWidth={2} strokeDasharray="4 3" dot={false} name="Forecast" connectNulls />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-surface border border-border rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-semibold text-ink">Day-of-Week Seasonality</h3>
            <p className="text-xs text-ink-subtle mt-0.5 mb-3">Average daily night orders by weekday</p>
            <div className="h-[190px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={forecast.dow_profile} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                  <XAxis dataKey="dow" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} domain={['auto', 'auto']} />
                  <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #E5E7EB', fontSize: '12px' }} formatter={(v: unknown) => [Number(v).toFixed(1), 'Avg Orders']} />
                  <Bar dataKey="avg_orders" fill="#1B3B6F" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-border grid grid-cols-2 gap-2 text-xs">
            {forecast.weekly_forecast.map((w) => (
              <div key={w.week} className="flex justify-between">
                <span className="text-ink-subtle">{w.label}</span>
                <span className="font-mono tabular-nums text-ink">{fmtInt(w.orders)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive Scenario Simulator */}
      <div className="bg-surface border border-border rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-start gap-8">
          <div className="lg:w-1/2 space-y-5">
            <div>
              <h3 className="text-base font-semibold text-ink">Interactive Profit Scenario Simulator (Next 4 Weeks)</h3>
              <p className="text-xs text-ink-subtle mt-0.5">
                Adjust which cities stay open at night, the delivery fee, and demand elasticity to test CFO decisions live.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-ink">Active night cities (4 stores each)</p>
              <div className="flex flex-wrap gap-2">
                {CITY_KEYS.map((c) => {
                  const active = openCities.includes(c);
                  return (
                    <button
                      key={c}
                      onClick={() => toggleCity(c)}
                      className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-accent text-white border-accent'
                          : 'bg-surface text-ink-muted border-border hover:border-border-strong'
                      }`}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <label htmlFor="fee-slider" className="font-medium text-ink">Night delivery fee</label>
                <span className="font-mono font-semibold text-ink tabular-nums">₹{fee}</span>
              </div>
              <input
                id="fee-slider"
                type="range"
                min={0}
                max={45}
                step={5}
                value={fee}
                onChange={(e) => setFee(Number(e.target.value))}
                className="w-full accent-accent"
              />
              <div className="flex justify-between text-[11px] text-ink-subtle font-mono">
                <span>₹0 (Free)</span>
                <span>₹25 (Control)</span>
                <span>₹45</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <label htmlFor="el-slider" className="font-medium text-ink">Demand elasticity (% volume drop per +₹10 fee)</label>
                <span className="font-mono font-semibold text-ink tabular-nums">{elasticity}%</span>
              </div>
              <input
                id="el-slider"
                type="range"
                min={0}
                max={25}
                step={1}
                value={elasticity}
                onChange={(e) => setElasticity(Number(e.target.value))}
                className="w-full accent-accent"
              />
            </div>
          </div>

          <div className="lg:w-1/2 grid grid-cols-2 gap-4 content-center lg:border-l lg:border-border lg:pl-8">
            <div className="p-4 bg-surface-subtle rounded-lg">
              <p className="text-xs text-ink-subtle">Night stores open</p>
              <p className="mt-1 text-2xl font-mono font-semibold text-ink tabular-nums">{sim.storesOpen}</p>
              <p className="text-[11px] text-ink-subtle">Fixed {fmtInrCompact(sim.fixed4w)} / 4 wks</p>
            </div>
            <div className="p-4 bg-surface-subtle rounded-lg">
              <p className="text-xs text-ink-subtle">Projected 4W orders</p>
              <p className="mt-1 text-2xl font-mono font-semibold text-ink tabular-nums">{fmtInt(sim.orders4w)}</p>
              <p className="text-[11px] text-ink-subtle">CM/ord {sim.orders4w > 0 ? fmtInrSigned(sim.cmPerOrder) : '—'}</p>
            </div>
            <div className="p-4 bg-surface-subtle rounded-lg">
              <p className="text-xs text-ink-subtle">Projected 4W CM</p>
              <p className={`mt-1 text-2xl font-mono font-semibold tabular-nums ${sim.totalCm4w >= 0 ? 'text-positive' : 'text-negative'}`}>
                {sim.storesOpen === 0 ? '₹0' : fmtInrCompact(sim.totalCm4w)}
              </p>
              <p className="text-[11px] text-ink-subtle">vs -₹3.75L status quo</p>
            </div>
            <div className="p-4 bg-surface-subtle rounded-lg">
              <p className="text-xs text-ink-subtle">Annualized CM (×13)</p>
              <p className={`mt-1 text-2xl font-mono font-semibold tabular-nums ${sim.annualCm >= 0 ? 'text-positive' : 'text-negative'}`}>
                {sim.storesOpen === 0 ? '₹0' : fmtInrCompact(sim.annualCm)}
              </p>
              <p className="text-[11px] text-ink-subtle">Swing: {fmtInrCompact(sim.annualCm - -4878322)}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
