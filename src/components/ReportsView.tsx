import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import {
  analyzeProductVelocity,
  generateDemandForecasts,
} from '../lib/analytics';
import type { WorkspaceSnapshot } from '../types/taaza';

interface ReportsViewProps {
  snapshot: WorkspaceSnapshot;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (v: string | number) => {
    const s = String(v ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const ReportsView: React.FC<ReportsViewProps> = ({ snapshot }) => {
  const [dateRange, setDateRange] = useState<'all' | '7d' | '30d'>('all');
  const [reportTab, setReportTab] = useState<
    'sales' | 'inventory' | 'slow' | 'losses' | 'combos' | 'demand'
  >('sales');

  const currency = snapshot.business.currency;

  const filteredSales = useMemo(() => {
    if (dateRange === 'all') return snapshot.sales;
    const days = dateRange === '7d' ? 7 : 30;
    const cutoff = Date.now() - days * 86400000;
    return snapshot.sales.filter((s) => new Date(s.createdAt).getTime() >= cutoff);
  }, [dateRange, snapshot.sales]);

  const filteredSaleItems = useMemo(() => {
    const saleIds = new Set(filteredSales.map((s) => s.id));
    return snapshot.saleItems.filter((si) => saleIds.has(si.saleId));
  }, [filteredSales, snapshot.saleItems]);

  const filteredLosses = useMemo(() => {
    if (dateRange === 'all') return snapshot.damageRecords;
    const days = dateRange === '7d' ? 7 : 30;
    const cutoff = Date.now() - days * 86400000;
    return snapshot.damageRecords.filter((d) => new Date(d.createdAt).getTime() >= cutoff);
  }, [dateRange, snapshot.damageRecords]);

  const metrics = useMemo(() => {
    const revenue = filteredSales.reduce((s, x) => s + x.totalRevenue, 0);
    const cogs = filteredSales.reduce((s, x) => s + x.totalCost, 0);
    const grossProfit = filteredSales.reduce((s, x) => s + x.grossProfit, 0);
    const grossMarginPct = revenue > 0 ? (grossProfit / revenue) * 100 : 0;
    const inventoryCostValue = snapshot.products.reduce(
      (s, p) => s + p.currentStock * p.purchaseCost,
      0
    );
    const inventoryRetailValue = snapshot.products.reduce(
      (s, p) => s + p.currentStock * p.sellingPrice,
      0
    );
    const expiryDamageLoss = filteredLosses.reduce((s, l) => s + l.estimatedLoss, 0);
    return {
      revenue,
      cogs,
      grossProfit,
      grossMarginPct,
      inventoryCostValue,
      inventoryRetailValue,
      expiryDamageLoss,
    };
  }, [filteredLosses, filteredSales, snapshot.products]);

  const productRevenueChart = useMemo(() => {
    const map = new Map<string, { name: string; revenue: number; grossProfit: number; units: number }>();
    for (const item of filteredSaleItems) {
      const shortName = item.productName.split(' ').slice(0, 2).join(' ');
      const prev = map.get(item.productId) || {
        name: shortName,
        revenue: 0,
        grossProfit: 0,
        units: 0,
      };
      prev.revenue = Number((prev.revenue + item.lineTotal).toFixed(2));
      prev.grossProfit = Number((prev.grossProfit + item.lineProfit).toFixed(2));
      prev.units += item.quantity;
      map.set(item.productId, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [filteredSaleItems]);

  const velocities = useMemo(
    () =>
      analyzeProductVelocity(
        snapshot.products,
        snapshot.batches,
        snapshot.saleItems,
        snapshot.business
      ),
    [snapshot.batches, snapshot.business, snapshot.products, snapshot.saleItems]
  );

  const forecasts = useMemo(
    () =>
      generateDemandForecasts(
        snapshot.products,
        snapshot.saleItems,
        snapshot.business.isDemo
      ),
    [snapshot.business.isDemo, snapshot.products, snapshot.saleItems]
  );

  const handleExportCsv = () => {
    if (reportTab === 'sales') {
      downloadCsv(
        'taazaops-sales-gross-profit.csv',
        ['Invoice', 'Date', 'Items', 'Payment', 'Revenue', 'COGS', 'Gross Profit', 'Gross Margin %'],
        filteredSales.map((s) => [
          s.invoiceNumber,
          s.createdAt.slice(0, 10),
          s.itemsCount,
          s.paymentMethod,
          s.totalRevenue,
          s.totalCost,
          s.grossProfit,
          s.grossMarginPct,
        ])
      );
    } else if (reportTab === 'inventory') {
      downloadCsv(
        'taazaops-inventory-valuation.csv',
        ['SKU', 'Product', 'Category', 'Stock', 'Unit', 'Unit Cost', 'Selling Price', 'Total Cost Value'],
        snapshot.products.map((p) => [
          p.sku,
          p.name,
          p.category,
          p.currentStock,
          p.unit,
          p.purchaseCost,
          p.sellingPrice,
          Number((p.currentStock * p.purchaseCost).toFixed(2)),
        ])
      );
    } else if (reportTab === 'losses') {
      downloadCsv(
        'taazaops-expiry-damage-losses.csv',
        ['Date', 'Product', 'Batch', 'Qty Removed', 'Reason', 'Estimated Cost Loss', 'Notes'],
        filteredLosses.map((l) => [
          l.createdAt.slice(0, 10),
          l.productName,
          l.batchNumber,
          l.quantity,
          l.reason,
          l.estimatedLoss,
          l.conditionNotes,
        ])
      );
    } else if (reportTab === 'slow') {
      downloadCsv(
        'taazaops-slow-moving-stock.csv',
        ['Product', 'Classification', 'Sold In Period', 'Current Stock', 'Coverage Days', 'Explanation'],
        velocities.map((v) => [
          v.product.name,
          v.classification,
          v.unitsSoldInPeriod,
          v.product.currentStock,
          v.daysOfCoverage ?? 'N/A',
          v.explanation,
        ])
      );
    } else if (reportTab === 'combos') {
      downloadCsv(
        'taazaops-combo-offers.csv',
        ['Name', 'Status', 'Items', 'Original Price', 'Combo Price', 'Cost', 'Est Gross Profit', 'Est Margin %'],
        snapshot.combos.map((c) => [
          c.name,
          c.status,
          c.itemsSummary,
          c.originalPrice,
          c.comboPrice,
          c.combinedCost,
          c.estimatedProfit,
          c.estimatedMarginPct,
        ])
      );
    } else {
      downloadCsv(
        'taazaops-demand-forecast.csv',
        ['Product', '30d Historical', '7d Forecast', '14d Forecast', 'Restock Qty', 'Confidence'],
        forecasts.map((f) => [
          f.product.name,
          f.historicalUnits30d,
          f.predicted7dDemand ?? 'Insufficient history',
          f.predicted14dDemand ?? 'Insufficient history',
          f.suggestedRestockQty,
          f.confidence,
        ])
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Reports &amp; Analytics
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Financial gross profit, inventory valuation, waste losses, combo performance, and CSV exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200/70">
            {(
              [
                { id: 'all', label: 'All Time' },
                { id: '30d', label: 'Last 30 Days' },
                { id: '7d', label: 'Last 7 Days' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDateRange(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  dateRange === opt.id
                    ? 'bg-white text-[#064E3B] shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg shadow-xs hover:bg-[#065F46] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200/80 border-t-2 border-t-[#064E3B] rounded-xl p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Sales Revenue</p>
          <p className="mt-1.5 font-mono-num text-2xl font-bold text-slate-900">
            {currency}{metrics.revenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono-num">
            COGS: {currency}{metrics.cogs.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
        </div>

        <div className="bg-white border border-slate-200/80 border-t-2 border-t-[#059669] rounded-xl p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Gross Profit (Not Net Profit)</p>
          <p className="mt-1.5 font-mono-num text-2xl font-bold text-[#059669]">
            {currency}{metrics.grossProfit.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
          <p className="mt-1 text-xs text-[#064E3B] font-mono-num">
            Gross Margin: {metrics.grossMarginPct.toFixed(1)}% (excludes overhead)
          </p>
        </div>

        <div className="bg-white border border-slate-200/80 border-t-2 border-t-slate-400 rounded-xl p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Inventory Valuation</p>
          <p className="mt-1.5 font-mono-num text-2xl font-bold text-slate-900">
            {currency}{metrics.inventoryCostValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono-num">
            Retail potential: {currency}{metrics.inventoryRetailValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
        </div>

        <div className="bg-white border border-slate-200/80 border-t-2 border-t-rose-500 rounded-xl p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Expiry &amp; Damage Losses</p>
          <p className="mt-1.5 font-mono-num text-2xl font-bold text-rose-600">
            {currency}{metrics.expiryDamageLoss.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {filteredLosses.length} human-reviewed write-off(s)
          </p>
        </div>
      </div>

      {/* Product Revenue vs Gross Profit Chart */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs">
        <h2 className="font-display text-base font-bold text-slate-900 mb-1">
          Revenue &amp; Gross Profit by Product
        </h2>
        <p className="text-xs text-slate-500 mb-4">
          Gross profit equals line revenue minus unit purchase cost; store rent, salaries, and utilities are excluded.
        </p>
        {productRevenueChart.length === 0 ? (
          <div className="h-56 flex items-center justify-center text-xs text-slate-500">
            No sales recorded in the selected date window.
          </div>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={productRevenueChart} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value) => [`${currency}${Number(value).toLocaleString()}`, undefined]}
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: '1px solid #1E293B',
                    borderRadius: '10px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                    boxShadow: '0 10px 25px -5px rgb(15 23 42 / 0.35)',
                  }}
                  itemStyle={{ color: '#F8FAFC' }}
                  labelStyle={{ color: '#94A3B8', fontWeight: 600 }}
                />
                <Bar dataKey="revenue" name="Revenue" fill="#064E3B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="grossProfit" name="Gross Profit" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Report Tabs */}
      <div className="bg-white border border-slate-200/80 rounded-xl shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200/80 bg-slate-50/70 flex flex-wrap gap-1">
          {(
            [
              { id: 'sales', label: 'Sales & Gross Profit' },
              { id: 'inventory', label: 'Inventory Value' },
              { id: 'slow', label: 'Slow-Moving Stock' },
              { id: 'losses', label: 'Expiry Losses' },
              { id: 'combos', label: 'Combo Offers' },
              { id: 'demand', label: 'Product Demand' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setReportTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                reportTab === t.id
                  ? 'bg-white text-[#064E3B] shadow-xs font-semibold border border-slate-200/70'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          {reportTab === 'sales' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200/80 text-slate-600 bg-white">
                <tr>
                  <th className="py-3 px-4">Invoice</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4 text-right">Revenue</th>
                  <th className="py-3 px-4 text-right">Product Cost</th>
                  <th className="py-3 px-4 text-right">Gross Profit</th>
                  <th className="py-3 px-4 text-right">Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 font-mono-num">
                {filteredSales.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{s.invoiceNumber}</td>
                    <td className="py-2.5 px-4 text-slate-600">{s.createdAt.slice(0, 10)}</td>
                    <td className="py-2.5 px-4 uppercase text-slate-600">{s.paymentMethod}</td>
                    <td className="py-2.5 px-4 text-right">{currency}{s.totalRevenue.toFixed(0)}</td>
                    <td className="py-2.5 px-4 text-right text-slate-600">{currency}{s.totalCost.toFixed(0)}</td>
                    <td className="py-2.5 px-4 text-right font-semibold text-[#059669]">{currency}{s.grossProfit.toFixed(0)}</td>
                    <td className="py-2.5 px-4 text-right">{s.grossMarginPct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {reportTab === 'inventory' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200/80 text-slate-600">
                <tr>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Stock</th>
                  <th className="py-3 px-4 text-right">Unit Cost</th>
                  <th className="py-3 px-4 text-right">Cost Value</th>
                  <th className="py-3 px-4 text-right">Retail Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {snapshot.products.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{p.name}</td>
                    <td className="py-2.5 px-4 text-slate-600">{p.category}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{p.currentStock} {p.unit}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{currency}{p.purchaseCost}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[#064E3B]">
                      {currency}{(p.currentStock * p.purchaseCost).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num">
                      {currency}{(p.currentStock * p.sellingPrice).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {reportTab === 'slow' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200/80 text-slate-600">
                <tr>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Velocity Tier</th>
                  <th className="py-3 px-4 text-right">Sold</th>
                  <th className="py-3 px-4 text-right">Stock</th>
                  <th className="py-3 px-4">Explanation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {velocities.map((v) => (
                  <tr key={v.product.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{v.product.name}</td>
                    <td className="py-2.5 px-4 capitalize font-semibold">{v.classification}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{v.unitsSoldInPeriod}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{v.product.currentStock}</td>
                    <td className="py-2.5 px-4 text-slate-600">{v.explanation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {reportTab === 'losses' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200/80 text-slate-600">
                <tr>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Product &amp; Batch</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4 text-right">Qty</th>
                  <th className="py-3 px-4 text-right">Est. Cost Loss</th>
                  <th className="py-3 px-4">Inspection Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {filteredLosses.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">
                      No expiry or damage losses recorded in this window.
                    </td>
                  </tr>
                ) : (
                  filteredLosses.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono-num">{l.createdAt.slice(0, 10)}</td>
                      <td className="py-2.5 px-4 font-semibold">{l.productName} ({l.batchNumber})</td>
                      <td className="py-2.5 px-4 uppercase">{l.reason}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{l.quantity}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-rose-600 font-semibold">
                        {currency}{l.estimatedLoss}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{l.conditionNotes}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {reportTab === 'combos' && (
            <div className="space-y-2">
              <p className="px-4 pt-3 text-xs text-amber-700">
                Note: Values below reflect approved/proposed bundle unit economics. Causal sales lift cannot be claimed without multi-period before/after comparison data.
              </p>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200/80 text-slate-600">
                  <tr>
                    <th className="py-3 px-4">Offer Name</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Combo Price</th>
                    <th className="py-3 px-4 text-right">Combined Cost</th>
                    <th className="py-3 px-4 text-right">Est. Gross Profit</th>
                    <th className="py-3 px-4 text-right">Est. Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80">
                  {snapshot.combos.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-semibold">{c.name}</td>
                      <td className="py-2.5 px-4 uppercase">{c.status}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{currency}{c.comboPrice}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{currency}{c.combinedCost}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-[#059669] font-semibold">
                        {currency}{c.estimatedProfit}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{c.estimatedMarginPct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {reportTab === 'demand' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200/80 text-slate-600">
                <tr>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4 text-right">30d Units Sold</th>
                  <th className="py-3 px-4 text-right">Predicted 14d</th>
                  <th className="py-3 px-4 text-right">Suggested Restock</th>
                  <th className="py-3 px-4">Confidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {forecasts.map((f) => (
                  <tr key={f.product.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-semibold">{f.product.name}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{f.historicalUnits30d}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">
                      {f.predicted14dDemand ?? 'Insufficient history'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{f.suggestedRestockQty}</td>
                    <td className="py-2.5 px-4 capitalize">{f.confidence}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
