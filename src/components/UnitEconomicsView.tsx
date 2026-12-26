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
import type { AnalyticsData } from '../types';
import { fmtInt, fmtInr, fmtInrCompact, fmtInrSigned, fmtPct } from '../lib/format';

interface Props {
  data: AnalyticsData;
}

export function UnitEconomicsView({ data }: Props) {
  const [includeRefunds, setIncludeRefunds] = useState(false);
  const [sortBy, setSortBy] = useState<'cm_per_order' | 'orders_per_night' | 'total_cm'>('cm_per_order');

  const night = data.summary.since_launch_night;
  const day = data.summary.since_launch_day;

  const waterfallRows = useMemo(() => {
    const nAvgNetRev = includeRefunds ? (night.avg_net_rev_post_ref ?? night.avg_net_rev ?? 0) : (night.avg_net_rev ?? 0);
    const dAvgNetRev = includeRefunds ? (day.avg_net_rev_post_ref ?? day.avg_net_rev ?? 0) : (day.avg_net_rev ?? 0);
    return [
      { label: 'Gross GMV', night: night.aov, day: day.aov, isNote: true },
      { label: 'Less: Discount', night: -(night.avg_discount ?? 0), day: -(day.avg_discount ?? 0), isNote: true },
      { label: 'Goods Margin (22%)', night: (night.gross_margin_goods ?? 0) / night.orders - (includeRefunds ? (night.refund_gmv / night.orders) * 0.22 : 0), day: (day.gross_margin_goods ?? 0) / day.orders - (includeRefunds ? (day.refund_gmv / day.orders) * 0.22 : 0), isNote: false },
      { label: 'Plus: Delivery Fee', night: night.avg_delivery_fee ?? 0, day: day.avg_delivery_fee ?? 0, isNote: false },
      { label: 'Net Revenue', night: nAvgNetRev, day: dAvgNetRev, isBold: true },
      { label: 'Less: Rider Cost', night: -(night.avg_rider_cost ?? 0), day: -(day.avg_rider_cost ?? 0), isNote: false },
      { label: 'Less: Packaging', night: -(night.avg_pkg_cost ?? 0), day: -(day.avg_pkg_cost ?? 0), isNote: false },
      { label: 'Variable CM / Order', night: includeRefunds ? night.cm_post_ref_per_order + (night.avg_store_cost ?? 0) : night.var_cm_per_order, day: includeRefunds ? day.cm_post_ref_per_order : day.var_cm_per_order, isBold: true },
      { label: 'Less: Night Store Fixed', night: -(night.avg_store_cost ?? 0), day: 0, isNote: false },
      { label: 'Total CM / Order', night: includeRefunds ? night.cm_post_ref_per_order : night.cm_per_order, day: includeRefunds ? day.cm_post_ref_per_order : day.cm_per_order, isTotal: true },
    ];
  }, [night, day, includeRefunds]);

  const cityCompare = data.unit_economics.city_summary.map((c) => ({
    city: c.city,
    all: c.night.cm_per_order,
    control: c.night_ctrl_cm_per_order,
    freeDelivery: c.night_fd_cm_per_order,
    ordersPerNight: c.orders_per_store_night,
    breakeven: c.breakeven_orders_ctrl,
  }));

  const nightStores = useMemo(() => {
    const list = data.unit_economics.stores.filter((s) => s.night_enabled);
    return [...list].sort((a, b) => {
      if (sortBy === 'orders_per_night') return b.orders_per_night - a.orders_per_night;
      if (sortBy === 'total_cm') return b.night.total_cm - a.night.total_cm;
      return b.night.cm_per_order - a.night.cm_per_order;
    });
  }, [data, sortBy]);

  const activeHours = data.unit_economics.hourly_since.filter((h) => h.orders > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-ink">Unit Economics & Breakeven Analysis</h2>
          <p className="text-xs text-ink-subtle mt-0.5">
            Since launch (28 Sep – 22 Nov 2026) · 896 night store-nights × ₹2,300 = ₹20,60,800 fixed overhead (0 zero-order store-nights)
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-surface border border-border rounded-lg">
          <button
            onClick={() => setIncludeRefunds(false)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              !includeRefunds ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Cost Sheet Formula
          </button>
          <button
            onClick={() => setIncludeRefunds(true)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              includeRefunds ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Sensitivity: Deduct Refunds
          </button>
        </div>
      </div>

      {/* P&L Bridge Table + SLA Reality Check */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-surface border border-border rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-border">
            <h3 className="text-base font-semibold text-ink">Per-Order Contribution Margin Build-Up</h3>
            <p className="text-xs text-ink-subtle mt-0.5">
              Night rider cost is ₹58/order (vs ₹34.81 avg day) · Net revenue = 22% × (GMV − discount) + delivery fee
            </p>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-surface-subtle/60 text-xs font-medium text-ink-subtle">
                <th className="text-left px-5 py-2.5">Line Item (per order)</th>
                <th className="text-right px-4 py-2.5">Night (00–04)</th>
                <th className="text-right px-4 py-2.5">Day (06–24)</th>
                <th className="text-right px-5 py-2.5">Gap (Night − Day)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {waterfallRows.map((row) => {
                const gap = row.night - row.day;
                return (
                  <tr key={row.label} className={row.isTotal ? 'bg-surface-subtle font-semibold' : row.isBold ? 'bg-surface-subtle/40 font-medium' : ''}>
                    <td className={`px-5 py-2.5 ${row.isNote ? 'text-ink-muted' : 'text-ink'}`}>{row.label}</td>
                    <td className={`px-4 py-2.5 text-right font-mono tabular-nums ${row.isTotal ? (row.night >= 0 ? 'text-positive' : 'text-negative') : row.night < 0 ? 'text-negative' : 'text-ink'}`}>
                      {fmtInr(row.night)}
                    </td>
                    <td className={`px-4 py-2.5 text-right font-mono tabular-nums ${row.isTotal ? (row.day >= 0 ? 'text-positive' : 'text-negative') : row.day < 0 ? 'text-negative' : 'text-ink'}`}>
                      {fmtInr(row.day)}
                    </td>
                    <td className={`px-5 py-2.5 text-right font-mono tabular-nums text-xs ${gap >= 0 ? 'text-positive' : 'text-negative'}`}>
                      {fmtInrSigned(gap)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="bg-surface border border-border rounded-xl p-5">
            <h3 className="text-base font-semibold text-ink">Night SLA Trap: Apples-to-Apples Check</h3>
            <p className="text-xs text-ink-subtle mt-0.5 mb-4">
              Raw on-time % looks higher at night (80.3% vs 66.6%) only because night has a 15-min promised SLA vs 10-min day.
            </p>
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between py-2 border-b border-border">
                <span className="text-ink-muted">Reported On-Time (own SLA)</span>
                <span className="font-mono tabular-nums text-ink">Night <strong>80.3%</strong> (15m) · Day <strong>66.6%</strong> (10m)</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-border">
                <span className="text-ink-muted">Delivered ≤ 10 minutes</span>
                <span className="font-mono tabular-nums text-ink">Night <strong className="text-negative">28.4%</strong> · Day <strong className="text-positive">66.6%</strong></span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-border">
                <span className="text-ink-muted">Delivered ≤ 15 minutes</span>
                <span className="font-mono tabular-nums text-ink">Night <strong className="text-warning">80.3%</strong> · Day <strong className="text-positive">96.8%</strong></span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-ink-muted">Mean / P90 delivery time</span>
                <span className="font-mono tabular-nums text-ink">Night <strong>{data.unit_economics.sla_check.night.mean}m / {data.unit_economics.sla_check.night.p90}m</strong> · Day <strong>{data.unit_economics.sla_check.day.mean}m / {data.unit_economics.sla_check.day.p90}m</strong></span>
              </div>
            </div>
          </div>

          <div className="bg-surface border border-border rounded-xl p-5">
            <h3 className="text-base font-semibold text-ink">City Margin: Control (₹25) vs Free Delivery (₹0)</h3>
            <p className="text-xs text-ink-subtle mt-0.5 mb-3">
              BLR and MUM are already profitable in the ₹25 control arm
            </p>
            <div className="h-[190px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={cityCompare} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                  <XAxis dataKey="city" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${v}`} />
                  <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #E5E7EB', fontSize: '12px' }} formatter={(v: unknown) => fmtInrSigned(Number(v))} />
                  <ReferenceLine y={0} stroke="#0F172A" />
                  <Bar dataKey="control" name="Control (₹25 fee)" fill="#1B3B6F" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="freeDelivery" name="Free Delivery (₹0)" fill="#DC2626" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* 24-Hour Curve */}
      <div className="bg-surface border border-border rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-base font-semibold text-ink">Hourly Order Volume & Contribution Margin / Order (Since Launch)</h3>
            <p className="text-xs text-ink-subtle mt-0.5">
              Zero orders placed between 04:00–06:00 IST · Rider cost jumps to ₹58/order during 00:00–04:00 IST (vs ₹34 daytime, ₹42 shoulder)
            </p>
          </div>
        </div>
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={activeHours} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748B' }} axisLine={false} tickLine={false} />
              <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
              <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${v}`} />
              <Tooltip
                contentStyle={{ borderRadius: '8px', border: '1px solid #E5E7EB', fontSize: '12px' }}
                formatter={(val: unknown, name: unknown) => {
                  if (name === 'orders') return [fmtInt(Number(val)), 'Orders'];
                  return [fmtInrSigned(Number(val)), 'CM / Order'];
                }}
              />
              <ReferenceLine yAxisId="right" y={0} stroke="#DC2626" strokeDasharray="4 4" />
              <Bar yAxisId="left" dataKey="orders" radius={[2, 2, 0, 0]}>
                {activeHours.map((h) => (
                  <Cell key={h.hour} fill={h.is_night ? '#1B3B6F' : '#CBD5E1'} />
                ))}
              </Bar>
              <Line yAxisId="right" type="monotone" dataKey="cm_per_order" stroke="#059669" strokeWidth={2} dot={{ r: 2.5 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 16 Night-Enabled Stores Table */}
      <div className="bg-surface border border-border rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-ink">All 16 Night-Enabled Stores (56 Nights Each)</h3>
            <p className="text-xs text-ink-subtle mt-0.5">
              Only 1 store (SBEN01) is margin-positive under the blended 50% free-delivery mix
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-surface-subtle rounded-lg text-xs">
            {[
              { id: 'cm_per_order', label: 'Sort: CM/Order' },
              { id: 'orders_per_night', label: 'Sort: Ord/Night' },
              { id: 'total_cm', label: 'Sort: Total CM' },
            ].map((btn) => (
              <button
                key={btn.id}
                onClick={() => setSortBy(btn.id as typeof sortBy)}
                className={`px-2.5 py-1 rounded-md font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                  sortBy === btn.id ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border bg-surface-subtle/60 text-ink-subtle">
                <th className="text-left px-5 py-2.5">Store</th>
                <th className="text-left px-4 py-2.5">City</th>
                <th className="text-right px-4 py-2.5">Night Orders</th>
                <th className="text-right px-4 py-2.5">Ord / Night</th>
                <th className="text-right px-4 py-2.5">AOV</th>
                <th className="text-right px-4 py-2.5">Var CM / Ord</th>
                <th className="text-right px-4 py-2.5">Fixed / Ord</th>
                <th className="text-right px-4 py-2.5">Total CM / Ord</th>
                <th className="text-right px-5 py-2.5">8W Total CM</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {nightStores.map((s) => (
                <tr key={s.store_id} className="hover:bg-surface-subtle/40">
                  <td className="px-5 py-2.5 font-mono font-medium text-ink">{s.store_id}</td>
                  <td className="px-4 py-2.5 text-ink-muted">{s.city}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtInt(s.night.orders)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">{s.orders_per_night.toFixed(1)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtInr(s.night.aov)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-positive">{fmtInrSigned(s.night.var_cm_per_order)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-ink-subtle">
                    -{fmtInr(s.night.store_cost / s.night.orders)}
                  </td>
                  <td className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold ${s.night.cm_per_order >= 0 ? 'text-positive' : 'text-negative'}`}>
                    {fmtInrSigned(s.night.cm_per_order)}
                  </td>
                  <td className={`px-5 py-2.5 text-right font-mono tabular-nums font-medium ${s.night.total_cm >= 0 ? 'text-positive' : 'text-negative'}`}>
                    {fmtInrCompact(s.night.total_cm)}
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
