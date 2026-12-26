import { useMemo, useState } from 'react';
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
import { ChevronRight, RotateCcw, X } from 'lucide-react';
import type { AnalyticsData, StoreRow } from '../types';
import { fmtInt, fmtInr, fmtInrCompact, fmtInrSigned, fmtPct } from '../lib/format';

interface Props {
  data: AnalyticsData;
}

const CITIES = ['ALL', 'Bengaluru', 'Mumbai', 'Gurugram', 'Hyderabad'] as const;
const BANDS = [
  'ALL',
  'Night (00–04)',
  'Morning (06–12)',
  'Afternoon (12–17)',
  'Evening (17–22)',
  'Late Evening (22–24)',
] as const;
const GROUPS = [
  { id: 'ALL', label: 'All Groups' },
  { id: 'free_delivery', label: 'Free Delivery' },
  { id: 'control', label: 'Control (₹25)' },
] as const;
const WEEKS = [
  { id: 'since_launch', label: 'Since Launch (W9–W16)', min: 9, max: 16 },
  { id: 'all', label: 'All 16 Weeks (W1–W16)', min: 1, max: 16 },
  { id: 'pre_launch', label: 'Pre-Launch (W1–W8)', min: 1, max: 8 },
  { id: 'w9_w12', label: 'Early Launch (W9–W12)', min: 9, max: 12 },
  { id: 'w13_w16', label: 'Late Launch (W13–W16)', min: 13, max: 16 },
] as const;

export function OverviewView({ data }: Props) {
  const [city, setCity] = useState<string>('ALL');
  const [band, setBand] = useState<string>('ALL');
  const [group, setGroup] = useState<string>('ALL');
  const [weekPreset, setWeekPreset] = useState<string>('since_launch');
  const [drillCity, setDrillCity] = useState<string | null>(null);

  const weekRange = WEEKS.find((w) => w.id === weekPreset) ?? WEEKS[0];

  const computed = useMemo(() => {
    const filtered = data.cube.filter(
      (r) =>
        r.w >= weekRange.min &&
        r.w <= weekRange.max &&
        (city === 'ALL' || r.c === city) &&
        (band === 'ALL' || r.b === band) &&
        (group === 'ALL' || r.g === group)
    );

    const n = filtered.reduce((s, r) => s + r.n, 0);
    const gmv = filtered.reduce((s, r) => s + r.gmv, 0);
    const ref = filtered.reduce((s, r) => s + r.ref, 0);
    const disc = filtered.reduce((s, r) => s + r.disc, 0);
    const fee = filtered.reduce((s, r) => s + r.fee, 0);
    const rider = filtered.reduce((s, r) => s + r.rider, 0);
    const pkg = filtered.reduce((s, r) => s + r.pkg, 0);
    const netRev = filtered.reduce((s, r) => s + r.net_rev, 0);
    const varCm = filtered.reduce((s, r) => s + r.var_cm, 0);
    const ot = filtered.reduce((s, r) => s + r.ot, 0);

    // Fixed night store cost applies whenever Night (00-04) & weeks >= 9 are included
    let fixedStoreCost = 0;
    const includesNight = band === 'ALL' || band === 'Night (00–04)';
    if (includesNight) {
      const postWeeks = Math.max(0, weekRange.max - Math.max(weekRange.min, 9) + 1);
      if (postWeeks > 0) {
        const citiesIncluded = city === 'ALL' ? ['Bengaluru', 'Mumbai', 'Gurugram', 'Hyderabad'] : [city];
        for (const c of citiesIncluded) {
          const cStores = data.meta.night_enabled_stores / 4; // 4 per city
          const fullCityFixed = cStores * postWeeks * 7 * data.meta.cost_sheet.night_store_cost_per_store_per_night_inr;
          if (group === 'ALL') {
            fixedStoreCost += fullCityFixed;
          } else {
            // Proportional allocation of shared store-night overhead by order share inside the same city/weeks
            const allNightCityOrders = data.cube
              .filter(
                (r) =>
                  r.w >= Math.max(weekRange.min, 9) &&
                  r.w <= weekRange.max &&
                  r.c === c &&
                  r.b === 'Night (00–04)'
              )
              .reduce((s, r) => s + r.n, 0);
            const grpNightCityOrders = data.cube
              .filter(
                (r) =>
                  r.w >= Math.max(weekRange.min, 9) &&
                  r.w <= weekRange.max &&
                  r.c === c &&
                  r.b === 'Night (00–04)' &&
                  r.g === group
              )
              .reduce((s, r) => s + r.n, 0);
            if (allNightCityOrders > 0) {
              fixedStoreCost += fullCityFixed * (grpNightCityOrders / allNightCityOrders);
            }
          }
        }
      }
    }

    const totalCm = varCm - fixedStoreCost;

    // Weekly series for chart
    const weekMap = new Map<number, { week: number; label: string; day: number; night: number; gmv: number; varCm: number }>();
    for (let w = weekRange.min; w <= weekRange.max; w++) {
      weekMap.set(w, { week: w, label: `W${w}`, day: 0, night: 0, gmv: 0, varCm: 0 });
    }
    for (const r of filtered) {
      const slot = weekMap.get(r.w);
      if (!slot) continue;
      if (r.b === 'Night (00–04)') slot.night += r.n;
      else slot.day += r.n;
      slot.gmv += r.gmv;
      slot.varCm += r.var_cm;
    }

    // By city table rows (ignoring city filter? Better: respect all filters including city so clicking works seamlessly)
    const cityRows = ['Bengaluru', 'Mumbai', 'Gurugram', 'Hyderabad'].map((cName) => {
      const cRows = data.cube.filter(
        (r) =>
          r.w >= weekRange.min &&
          r.w <= weekRange.max &&
          r.c === cName &&
          (band === 'ALL' || r.b === band) &&
          (group === 'ALL' || r.g === group)
      );
      const cn = cRows.reduce((s, r) => s + r.n, 0);
      const cgmv = cRows.reduce((s, r) => s + r.gmv, 0);
      const cref = cRows.reduce((s, r) => s + r.ref, 0);
      const cVarCm = cRows.reduce((s, r) => s + r.var_cm, 0);
      const cot = cRows.reduce((s, r) => s + r.ot, 0);

      let cFixed = 0;
      if (includesNight) {
        const postWeeks = Math.max(0, weekRange.max - Math.max(weekRange.min, 9) + 1);
        if (postWeeks > 0) {
          const fullC = 4 * postWeeks * 7 * data.meta.cost_sheet.night_store_cost_per_store_per_night_inr;
          if (group === 'ALL') cFixed = fullC;
          else {
            const allN = data.cube
              .filter((r) => r.w >= Math.max(weekRange.min, 9) && r.w <= weekRange.max && r.c === cName && r.b === 'Night (00–04)')
              .reduce((s, r) => s + r.n, 0);
            const grpN = data.cube
              .filter((r) => r.w >= Math.max(weekRange.min, 9) && r.w <= weekRange.max && r.c === cName && r.b === 'Night (00–04)' && r.g === group)
              .reduce((s, r) => s + r.n, 0);
            cFixed = allN > 0 ? fullC * (grpN / allN) : 0;
          }
        }
      }
      const cTotCm = cVarCm - cFixed;
      return {
        city: cName,
        orders: cn,
        gmv: cgmv,
        netGmv: cgmv - cref,
        aov: cn > 0 ? cgmv / cn : 0,
        onTimePct: cn > 0 ? (cot / cn) * 100 : 0,
        refundPct: cgmv > 0 ? (cref / cgmv) * 100 : 0,
        cmPerOrder: cn > 0 ? cTotCm / cn : 0,
        totalCm: cTotCm,
        selected: city === 'ALL' || city === cName,
      };
    });

    // Hour-band CM/order chart
    const bandChart = ['Night (00–04)', 'Morning (06–12)', 'Afternoon (12–17)', 'Evening (17–22)', 'Late Evening (22–24)'].map((bName) => {
      const bRows = data.cube.filter(
        (r) =>
          r.w >= weekRange.min &&
          r.w <= weekRange.max &&
          (city === 'ALL' || r.c === city) &&
          r.b === bName &&
          (group === 'ALL' || r.g === group)
      );
      const bn = bRows.reduce((s, r) => s + r.n, 0);
      const bVarCm = bRows.reduce((s, r) => s + r.var_cm, 0);
      let bFixed = 0;
      if (bName === 'Night (00–04)') {
        const postWeeks = Math.max(0, weekRange.max - Math.max(weekRange.min, 9) + 1);
        if (postWeeks > 0) {
          const citiesInc = city === 'ALL' ? ['Bengaluru', 'Mumbai', 'Gurugram', 'Hyderabad'] : [city];
          for (const c of citiesInc) {
            const fullC = 4 * postWeeks * 7 * data.meta.cost_sheet.night_store_cost_per_store_per_night_inr;
            if (group === 'ALL') bFixed += fullC;
            else {
              const allN = data.cube
                .filter((r) => r.w >= Math.max(weekRange.min, 9) && r.w <= weekRange.max && r.c === c && r.b === 'Night (00–04)')
                .reduce((s, r) => s + r.n, 0);
              const grpN = data.cube
                .filter((r) => r.w >= Math.max(weekRange.min, 9) && r.w <= weekRange.max && r.c === c && r.b === 'Night (00–04)' && r.g === group)
                .reduce((s, r) => s + r.n, 0);
              if (allN > 0) bFixed += fullC * (grpN / allN);
            }
          }
        }
      }
      return {
        band: bName.replace(' (', '\n(').split('\n')[0],
        fullBand: bName,
        orders: bn,
        cmPerOrder: bn > 0 ? Number(((bVarCm - bFixed) / bn).toFixed(2)) : 0,
        varCmPerOrder: bn > 0 ? Number((bVarCm / bn).toFixed(2)) : 0,
      };
    });

    // Night repeat rate lookup
    const repEntry = data.repeat_lookup[`${city}|${group}`] ?? data.repeat_lookup['ALL|ALL'];

    return {
      orders: n,
      gmv,
      netGmv: gmv - ref,
      refundRatePct: gmv > 0 ? (ref / gmv) * 100 : 0,
      aov: n > 0 ? gmv / n : 0,
      onTimePct: n > 0 ? (ot / n) * 100 : 0,
      cmPerOrder: n > 0 ? totalCm / n : 0,
      varCmPerOrder: n > 0 ? varCm / n : 0,
      totalCm,
      fixedStoreCost,
      netRev,
      rider,
      pkg,
      disc,
      fee,
      weeklySeries: Array.from(weekMap.values()),
      cityRows,
      bandChart,
      repeatRatePct: repEntry.repeat_rate_pct,
      repeatCustomers: repEntry.repeat_customers,
      nightCustomers: repEntry.customers,
    };
  }, [data, city, band, group, weekRange]);

  const hasFilters = city !== 'ALL' || band !== 'ALL' || group !== 'ALL' || weekPreset !== 'since_launch';

  const drillStores: StoreRow[] = drillCity
    ? data.unit_economics.stores.filter((s) => s.city === drillCity).sort((a, b) => Number(b.night_enabled) - Number(a.night_enabled) || b.night.cm_per_order - a.night.cm_per_order)
    : [];

  return (
    <div className="space-y-6">
      {/* Executive verdict banner (clean typographic surface, no thick left bar) */}
      <div className="bg-surface border border-border rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="max-w-3xl">
            <p className="text-xs font-medium text-ink-subtle tracking-wide">
              Executive Verdict · 28 Sep – 22 Nov 2026 (56 Nights · 16 Night-Enabled Stores)
            </p>
            <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-ink">
              Night Owl loses <span className="text-negative tabular-nums">-₹21.52</span> per order today — because of fixed overhead and free delivery, not lack of demand.
            </h2>
            <p className="mt-2 text-sm text-ink-muted leading-relaxed">
              In the ₹25 delivery-fee control group, Bengaluru (<span className="font-mono tabular-nums text-positive">+₹10.67</span>/order) and Mumbai (<span className="font-mono tabular-nums text-positive">+₹4.52</span>/order) are already profitable. Gurugram (<span className="font-mono tabular-nums text-negative">-₹37.26</span>) and Hyderabad (<span className="font-mono tabular-nums text-negative">-₹38.52</span>) sit 38% below the 37 orders/store-night breakeven bar.
            </p>
          </div>
          <div className="flex shrink-0 gap-6 lg:border-l lg:border-border lg:pl-6">
            <div>
              <p className="text-xs text-ink-subtle">8-week night loss</p>
              <p className="mt-0.5 text-2xl font-mono font-semibold text-negative tabular-nums">
                {fmtInrCompact(data.summary.since_launch_night.total_cm)}
              </p>
              <p className="text-xs text-ink-subtle">~₹41.0L annualized</p>
            </div>
            <div>
              <p className="text-xs text-ink-subtle">W16 free-deliv lift</p>
              <p className="mt-0.5 text-2xl font-mono font-semibold text-ink tabular-nums">-0.03%</p>
              <p className="text-xs text-ink-subtle">down from +36.6% in W9</p>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Filter Toolbar */}
      <div className="bg-surface border border-border rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 p-1 bg-surface-subtle rounded-lg overflow-x-auto max-w-full">
          {CITIES.map((c) => (
            <button
              key={c}
              onClick={() => setCity(c)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                city === c ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {c === 'ALL' ? 'All Cities' : c}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter by hour band"
          value={band}
          onChange={(e) => setBand(e.target.value)}
          className="h-9 px-3 text-xs font-medium bg-surface border border-border rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent/20"
        >
          {BANDS.map((b) => (
            <option key={b} value={b}>
              {b === 'ALL' ? 'All Hour Bands' : b}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by week range"
          value={weekPreset}
          onChange={(e) => setWeekPreset(e.target.value)}
          className="h-9 px-3 text-xs font-medium bg-surface border border-border rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent/20"
        >
          {WEEKS.map((w) => (
            <option key={w.id} value={w.id}>
              {w.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by experiment group"
          value={group}
          onChange={(e) => setGroup(e.target.value)}
          className="h-9 px-3 text-xs font-medium bg-surface border border-border rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-accent/20"
        >
          {GROUPS.map((g) => (
            <option key={g.id} value={g.id}>
              {g.label}
            </option>
          ))}
        </select>

        {hasFilters && (
          <button
            onClick={() => {
              setCity('ALL');
              setBand('ALL');
              setGroup('ALL');
              setWeekPreset('since_launch');
            }}
            className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="bg-surface border border-border rounded-xl p-4">
          <p className="text-xs text-ink-subtle">Delivered Orders</p>
          <p className="mt-1.5 text-xl font-mono font-semibold text-ink tabular-nums">
            {fmtInt(computed.orders)}
          </p>
          <p className="mt-1 text-xs text-ink-subtle tabular-nums">
            {weekRange.id === 'since_launch' && band === 'ALL' && city === 'ALL' && group === 'ALL'
              ? '16.89% night share'
              : `W${weekRange.min}–W${weekRange.max}`}
          </p>
        </div>
        <div className="bg-surface border border-border rounded-xl p-4">
          <p className="text-xs text-ink-subtle">Net GMV</p>
          <p className="mt-1.5 text-xl font-mono font-semibold text-ink tabular-nums">
            {fmtInrCompact(computed.netGmv)}
          </p>
          <p className="mt-1 text-xs text-ink-subtle tabular-nums">
            Refund {fmtPct(computed.refundRatePct)}
          </p>
        </div>
        <div className="bg-surface border border-border rounded-xl p-4">
          <p className="text-xs text-ink-subtle">AOV (GMV)</p>
          <p className="mt-1.5 text-xl font-mono font-semibold text-ink tabular-nums">
            {fmtInr(computed.aov)}
          </p>
          <p className="mt-1 text-xs text-ink-subtle tabular-nums">
            Night ₹475 · Day ₹575
          </p>
        </div>
        <div className="bg-surface border border-border rounded-xl p-4">
          <p className="text-xs text-ink-subtle">CM / Order</p>
          <p
            className={`mt-1.5 text-xl font-mono font-semibold tabular-nums ${
              computed.cmPerOrder >= 0 ? 'text-positive' : 'text-negative'
            }`}
          >
            {fmtInrSigned(computed.cmPerOrder)}
          </p>
          <p className="mt-1 text-xs text-ink-subtle tabular-nums">
            Var {fmtInrSigned(computed.varCmPerOrder)}
          </p>
        </div>
        <div className="bg-surface border border-border rounded-xl p-4">
          <p className="text-xs text-ink-subtle">On-Time SLA</p>
          <p className="mt-1.5 text-xl font-mono font-semibold text-ink tabular-nums">
            {fmtPct(computed.onTimePct)}
          </p>
          <p className="mt-1 text-xs text-ink-subtle tabular-nums">
            15m night · 10m day
          </p>
        </div>
        <div className="bg-surface border border-border rounded-xl p-4">
          <p className="text-xs text-ink-subtle">Night Repeat Rate</p>
          <p className="mt-1.5 text-xl font-mono font-semibold text-ink tabular-nums">
            {fmtPct(computed.repeatRatePct)}
          </p>
          <p className="mt-1 text-xs text-ink-subtle tabular-nums">
            {fmtInt(computed.repeatCustomers)} / {fmtInt(computed.nightCustomers)} users
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-surface border border-border rounded-xl p-5">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h3 className="text-base font-semibold text-ink">Weekly Order Volume (Day vs Night)</h3>
              <p className="text-xs text-ink-subtle mt-0.5">
                Night Owl launched in Week 9 (28 Sep 2026) · Hover bars for exact counts
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-ink-muted shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-accent inline-block" />
                Night (00–04)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 inline-block" />
                Day (06–24)
              </span>
            </div>
          </div>
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={computed.weeklySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                <Tooltip
                  contentStyle={{ borderRadius: '8px', border: '1px solid #E5E7EB', fontSize: '12px' }}
                  formatter={(value: unknown, name: unknown) => [fmtInt(Number(value)), name === 'night' ? 'Night Orders' : 'Day Orders']}
                />
                {weekRange.min <= 8 && weekRange.max >= 9 && (
                  <ReferenceLine x="W9" stroke="#DC2626" strokeDasharray="4 4" label={{ value: 'Launch', position: 'top', fill: '#DC2626', fontSize: 10 }} />
                )}
                <Bar dataKey="day" stackId="a" fill="#CBD5E1" radius={[0, 0, 0, 0]} />
                <Bar dataKey="night" stackId="a" fill="#1B3B6F" radius={[3, 3, 0, 0]} />
                <Line type="monotone" dataKey="night" stroke="#0F172A" strokeWidth={1.5} dot={false} hide />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-surface border border-border rounded-xl p-5">
          <div className="mb-4">
            <h3 className="text-base font-semibold text-ink">Contribution Margin / Order by Hour Band</h3>
            <p className="text-xs text-ink-subtle mt-0.5">
              Includes fixed store cost (₹2,300/store-night) allocated on Night (00–04)
            </p>
          </div>
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={computed.bandChart} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                <XAxis dataKey="band" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${v}`} />
                <Tooltip
                  contentStyle={{ borderRadius: '8px', border: '1px solid #E5E7EB', fontSize: '12px' }}
                  formatter={(value: unknown, name: unknown) => [fmtInrSigned(Number(value)), name === 'cmPerOrder' ? 'Total CM / Order' : 'Variable CM']}
                />
                <ReferenceLine y={0} stroke="#0F172A" strokeWidth={1} />
                <Bar dataKey="cmPerOrder" radius={[4, 4, 4, 4]}>
                  {computed.bandChart.map((entry) => (
                    <Cell key={entry.fullBand} fill={entry.cmPerOrder >= 0 ? '#1B3B6F' : '#DC2626'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* City Breakdown with Drill-Down */}
      <div className="bg-surface border border-border rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-ink">City Performance & Store Drill-Down</h3>
            <p className="text-xs text-ink-subtle mt-0.5">
              Click any city row to inspect its 7 stores (4 night-enabled, 3 day-only)
            </p>
          </div>
          <span className="text-xs font-mono text-ink-subtle tabular-nums">
            Fixed night overhead in filter: {fmtInrCompact(computed.fixedStoreCost)}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-surface-subtle/60 text-xs font-medium text-ink-subtle">
                <th className="text-left px-5 py-3">City</th>
                <th className="text-right px-4 py-3">Orders</th>
                <th className="text-right px-4 py-3">Net GMV</th>
                <th className="text-right px-4 py-3">AOV</th>
                <th className="text-right px-4 py-3">On-Time %</th>
                <th className="text-right px-4 py-3">Refund %</th>
                <th className="text-right px-4 py-3">CM / Order</th>
                <th className="text-right px-4 py-3">Total CM</th>
                <th className="w-10 px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {computed.cityRows.map((row) => (
                <tr
                  key={row.city}
                  onClick={() => setDrillCity(row.city)}
                  className={`cursor-pointer transition-colors hover:bg-accent-soft/50 ${
                    !row.selected ? 'opacity-45' : ''
                  }`}
                >
                  <td className="px-5 py-3 font-medium text-ink">{row.city}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-ink">{fmtInt(row.orders)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-ink">{fmtInrCompact(row.netGmv)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-ink">{fmtInr(row.aov)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-ink">{fmtPct(row.onTimePct)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-ink">{fmtPct(row.refundPct)}</td>
                  <td className={`px-4 py-3 text-right font-mono tabular-nums font-medium ${row.cmPerOrder >= 0 ? 'text-positive' : 'text-negative'}`}>
                    {fmtInrSigned(row.cmPerOrder)}
                  </td>
                  <td className={`px-4 py-3 text-right font-mono tabular-nums font-medium ${row.totalCm >= 0 ? 'text-positive' : 'text-negative'}`}>
                    {fmtInrCompact(row.totalCm)}
                  </td>
                  <td className="px-4 py-3 text-right text-ink-subtle">
                    <ChevronRight className="w-4 h-4 inline" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Store Drill-Down Drawer */}
      {drillCity && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30 backdrop-blur-[1px]" onClick={() => setDrillCity(null)}>
          <div
            className="w-full max-w-2xl bg-surface h-full shadow-xl border-l border-border flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-border flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-ink">{drillCity} — Store Drill-Down</h3>
                <p className="text-xs text-ink-subtle">Since launch (28 Sep – 22 Nov 2026) · 4 night-enabled, 3 day-only stores</p>
              </div>
              <button
                onClick={() => setDrillCity(null)}
                aria-label="Close drill-down"
                className="p-2 rounded-lg text-ink-muted hover:bg-surface-subtle hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1 space-y-4">
              {(() => {
                const cs = data.unit_economics.city_summary.find((x) => x.city === drillCity);
                if (!cs) return null;
                return (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-4 border-b border-border">
                    <div>
                      <p className="text-xs text-ink-subtle">Night orders/store-night</p>
                      <p className="text-lg font-mono font-semibold tabular-nums text-ink">{cs.orders_per_store_night}</p>
                    </div>
                    <div>
                      <p className="text-xs text-ink-subtle">Breakeven (₹25 fee)</p>
                      <p className="text-lg font-mono font-semibold tabular-nums text-ink">{cs.breakeven_orders_ctrl} / night</p>
                    </div>
                    <div>
                      <p className="text-xs text-ink-subtle">Night CM (Control ₹25)</p>
                      <p className={`text-lg font-mono font-semibold tabular-nums ${cs.night_ctrl_cm_per_order >= 0 ? 'text-positive' : 'text-negative'}`}>
                        {fmtInrSigned(cs.night_ctrl_cm_per_order)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-ink-subtle">Night CM (Free Deliv ₹0)</p>
                      <p className={`text-lg font-mono font-semibold tabular-nums ${cs.night_fd_cm_per_order >= 0 ? 'text-positive' : 'text-negative'}`}>
                        {fmtInrSigned(cs.night_fd_cm_per_order)}
                      </p>
                    </div>
                  </div>
                );
              })()}
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border text-ink-subtle">
                    <th className="text-left py-2.5">Store</th>
                    <th className="text-left py-2.5">Mode</th>
                    <th className="text-right py-2.5">Night Ord</th>
                    <th className="text-right py-2.5">Ord/Night</th>
                    <th className="text-right py-2.5">Night CM/Ord</th>
                    <th className="text-right py-2.5">Night Total CM</th>
                    <th className="text-right py-2.5">Day CM/Ord</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {drillStores.map((s) => (
                    <tr key={s.store_id}>
                      <td className="py-2.5 font-mono font-medium text-ink">{s.store_id}</td>
                      <td className="py-2.5 text-ink-muted">{s.night_enabled ? '24h (Night)' : 'Day only'}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{s.night_enabled ? fmtInt(s.night.orders) : '—'}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{s.night_enabled ? s.orders_per_night.toFixed(1) : '—'}</td>
                      <td className={`py-2.5 text-right font-mono tabular-nums font-medium ${!s.night_enabled ? 'text-ink-subtle' : s.night.cm_per_order >= 0 ? 'text-positive' : 'text-negative'}`}>
                        {s.night_enabled ? fmtInrSigned(s.night.cm_per_order) : '—'}
                      </td>
                      <td className={`py-2.5 text-right font-mono tabular-nums ${!s.night_enabled ? 'text-ink-subtle' : s.night.total_cm >= 0 ? 'text-positive' : 'text-negative'}`}>
                        {s.night_enabled ? fmtInrCompact(s.night.total_cm) : '—'}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-positive">
                        {fmtInrSigned(s.day.cm_per_order)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
