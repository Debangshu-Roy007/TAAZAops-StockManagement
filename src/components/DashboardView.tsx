import React, { useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  BrainCircuit,
  Package,
  RefreshCw,
  RotateCcw,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { buildAssistantBusinessContext, computeDashboardStats } from '../lib/analytics';
import type { NavSection, WorkspaceSnapshot } from '../types/taaza';

interface DashboardViewProps {
  snapshot: WorkspaceSnapshot;
  onNavigate: (section: NavSection) => void;
  onResetDemo: () => Promise<void>;
}

interface AiInsightItem {
  title: string;
  category: string;
  priority: string;
  metricHighlight: string;
  summary: string;
}

interface AiInsightsPayload {
  headline: string;
  insights: AiInsightItem[];
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  snapshot,
  onNavigate,
  onResetDemo,
}) => {
  const stats = computeDashboardStats(snapshot);
  const currency = snapshot.business.currency;

  const [aiInsights, setAiInsights] = useState<AiInsightsPayload | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const handleGenerateDailyInsights = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ businessContext: buildAssistantBusinessContext(snapshot) }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate daily AI insights.');
      }
      setAiInsights(data as AiInsightsPayload);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach AI insights service.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleResetClick = async () => {
    setResetting(true);
    try {
      await onResetDemo();
      setAiInsights(null);
    } finally {
      setResetting(false);
    }
  };

  const formatMoney = (val: number) =>
    `${currency}${val.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

  return (
    <div className="space-y-6">
      {/* Header & Demo Banner */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-emerald-800">
            SmartStock Operations Overview
            {snapshot.business.isDemo ? ' · Sample Demo Data Active' : ' · Live Store Workspace'}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#111C16]">
            {snapshot.business.name}
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            All metrics below are computed directly from your stored products, batches, sales, and expiry records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {snapshot.business.isDemo && (
            <button
              type="button"
              disabled={resetting}
              onClick={handleResetClick}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-emerald-950/15 rounded-lg hover:bg-emerald-50/60 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {resetting ? 'Resetting...' : 'Reset Demo Data'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('intelligence')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#14532D] bg-white border border-emerald-950/15 rounded-lg hover:bg-emerald-50/60 transition-colors whitespace-nowrap"
          >
            <BrainCircuit className="w-3.5 h-3.5" />
            Daily Intelligence
          </button>
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#14532D] rounded-lg hover:bg-[#166534] transition-colors whitespace-nowrap"
          >
            Record New Sale
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 6 Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left bg-white border border-emerald-950/10 rounded-xl p-4 hover:border-[#14532D]/35 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">Total Products</p>
          <p className="mt-2 font-mono-num text-2xl font-semibold text-[#111C16]">
            {stats.totalProducts}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {stats.lowStockProducts.length} below min stock
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left bg-white border border-emerald-950/10 rounded-xl p-4 hover:border-[#14532D]/35 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">Total Stock Qty</p>
          <p className="mt-2 font-mono-num text-2xl font-semibold text-[#111C16]">
            {stats.totalStockQuantity.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Across {snapshot.batches.filter((b) => b.quantity > 0).length} active lots
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('expiry')}
          className="text-left bg-white border border-emerald-950/10 rounded-xl p-4 hover:border-amber-600/40 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">Nearing Expiry</p>
          <p className="mt-2 font-mono-num text-2xl font-semibold text-amber-700">
            {stats.nearingExpiryCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Within {snapshot.business.expiryWarningDays} days or overdue
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('combos')}
          className="text-left bg-white border border-emerald-950/10 rounded-xl p-4 hover:border-[#14532D]/35 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">Slow-Moving Items</p>
          <p className="mt-2 font-mono-num text-2xl font-semibold text-[#111C16]">
            {stats.slowMovingCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Low velocity or excess stock
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="text-left bg-white border border-emerald-950/10 rounded-xl p-4 hover:border-[#14532D]/35 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">Est. Stock Value</p>
          <p className="mt-2 font-mono-num text-2xl font-semibold text-[#14532D]">
            {formatMoney(stats.estimatedStockCostValue)}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono-num">
            Retail: {formatMoney(stats.estimatedStockRetailValue)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('sales')}
          className="text-left bg-white border border-emerald-950/10 rounded-xl p-4 hover:border-[#14532D]/35 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">Sales Recorded</p>
          <p className="mt-2 font-mono-num text-2xl font-semibold text-[#111C16]">
            {stats.totalSalesCount}
          </p>
          <p className="mt-1 text-xs text-emerald-800 font-mono-num">
            Gross Profit: {formatMoney(stats.totalGrossProfit)}
          </p>
        </button>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-emerald-950/10 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#111C16]">
                Sales &amp; Gross Profit Overview
              </h2>
              <p className="text-xs text-slate-500">
                Revenue vs gross profit across recorded invoices (excludes store overhead)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-600">
                <span className="w-2.5 h-0.5 bg-[#14532D] inline-block" aria-hidden="true" />
                Revenue
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-600">
                <span className="w-2.5 h-0.5 bg-[#16A34A] inline-block" aria-hidden="true" />
                Gross Profit
              </span>
              <span className="font-mono-num font-semibold text-[#14532D] px-2 py-0.5 rounded bg-[#ECFCCB]">
                Total: {formatMoney(stats.totalRevenue)}
              </span>
            </div>
          </div>
          {stats.salesChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500">
              No sales recorded yet. Record a sale to visualize daily revenue.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stats.salesChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#14532D" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#14532D" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="profGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#22C55E" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#22C55E" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5EFE8" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(value) => [`${currency}${Number(value).toLocaleString()}`, undefined]}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #D1E7D8',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue"
                    stroke="#14532D"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#revGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="grossProfit"
                    name="Gross Profit"
                    stroke="#16A34A"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#profGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-emerald-950/10 rounded-xl p-5">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#111C16]">
                Inventory Cost Value by Category
              </h2>
              <p className="text-xs text-slate-500">
                Capital tied up across active stock categories
              </p>
            </div>
          </div>
          {stats.categoryChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500">
              Add products to view category inventory distribution.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={stats.categoryChartData}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5EFE8" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    dataKey="category"
                    type="category"
                    width={118}
                    tick={{ fontSize: 11, fill: '#334155' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value) => [`${currency}${Number(value).toLocaleString()}`, 'Cost Value']}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #D1E7D8',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="costValue" fill="#166534" radius={[0, 6, 6, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* AI Daily Insights Section */}
      <div className="bg-white border border-emerald-950/10 rounded-xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#111C16]">
              AI Daily Business Insights
            </h2>
            <p className="text-xs text-slate-500">
              Grounded briefing generated by Gemini using your current inventory, expiry, and sales records
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleGenerateDailyInsights}
              disabled={aiLoading}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#14532D] rounded-lg hover:bg-[#166534] transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {aiLoading ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {aiLoading ? 'Analyzing store data...' : aiInsights ? 'Refresh Insights' : 'Generate Daily Insights'}
            </button>
          </div>
        </div>

        {aiError && (
          <div className="mt-4 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            <span className="font-semibold">AI Insights unavailable:</span> {aiError}
          </div>
        )}

        {!aiInsights && !aiLoading && !aiError && (
          <div className="mt-4 pt-4 border-t border-emerald-950/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
            <span>
              Click &ldquo;Generate Daily Insights&rdquo; to have Gemini summarize priority expiry risks, slow stock, and gross profit performance from your live data.
            </span>
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="text-[#14532D] font-semibold hover:underline whitespace-nowrap text-left"
            >
              Open TaazaOps AI Assistant
            </button>
          </div>
        )}

        {aiLoading && (
          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map((k) => (
              <div key={k} className="h-24 rounded-lg bg-emerald-50/60 animate-pulse" />
            ))}
          </div>
        )}

        {aiInsights && !aiLoading && (
          <div className="mt-4 pt-4 border-t border-emerald-950/10 space-y-4">
            <p className="text-sm font-medium text-[#111C16]">{aiInsights.headline}</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {aiInsights.insights.map((ins, i) => (
                <div
                  key={i}
                  className="p-4 rounded-lg bg-[#F6FAF7] border border-emerald-950/10 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold uppercase text-emerald-800">{ins.category}</span>
                    <span className="font-mono-num font-semibold text-[#111C16]">
                      {ins.metricHighlight}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-[#111C16]">{ins.title}</h3>
                  <p className="text-xs leading-relaxed text-slate-600">{ins.summary}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 4 Operational Action Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Expiry Alerts */}
        <div className="bg-white border border-emerald-950/10 rounded-xl p-5">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <h2 className="font-display text-base font-bold text-[#111C16]">
                Expiry Alert List
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('expiry')}
              className="text-xs font-semibold text-[#14532D] hover:underline"
            >
              Manage FEFO
            </button>
          </div>
          <div className="divide-y divide-emerald-950/10">
            {stats.nearingExpiryList.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">No batches approaching expiry or overdue.</p>
            ) : (
              stats.nearingExpiryList.slice(0, 5).map((item) => (
                <div key={item.batch.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#111C16] truncate">
                      {item.product?.name ?? 'Unknown Product'}
                    </p>
                    <p className="text-xs text-slate-500">
                      Batch {item.batch.batchNumber} · {item.batch.quantity} {item.product?.unit} · Exp {item.batch.expiryDate}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-mono-num font-semibold whitespace-nowrap ${
                      item.severity === 'overdue'
                        ? 'text-red-700'
                        : item.severity === 'critical'
                          ? 'text-red-600'
                          : 'text-amber-700'
                    }`}
                  >
                    {item.daysRemaining !== null && item.daysRemaining < 0
                      ? `Overdue ${Math.abs(item.daysRemaining)}d`
                      : item.daysRemaining === 0
                        ? 'Expires today'
                        : `${item.daysRemaining}d left`}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Low Stock & Slow Moving */}
        <div className="bg-white border border-emerald-950/10 rounded-xl p-5">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-[#14532D]" />
              <h2 className="font-display text-base font-bold text-[#111C16]">
                Low-Stock & Slow-Moving Watchlist
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-[#14532D] hover:underline"
            >
              View Inventory
            </button>
          </div>
          <div className="divide-y divide-emerald-950/10">
            {stats.lowStockProducts.map((p) => (
              <div key={`low-${p.id}`} className="py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#111C16] truncate">{p.name}</p>
                  <p className="text-xs text-slate-500">
                    Low Stock · Min level {p.minStockLevel} {p.unit}
                  </p>
                </div>
                <span className="text-xs font-mono-num font-semibold text-red-700 whitespace-nowrap">
                  {p.currentStock} {p.unit} left
                </span>
              </div>
            ))}
            {stats.slowMovingList.slice(0, 4).map((v) => (
              <div key={`slow-${v.product.id}`} className="py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#111C16] truncate">{v.product.name}</p>
                  <p className="text-xs text-slate-500 truncate">
                    {v.classification === 'excess' ? 'Excess Stock' : 'Slow-Moving'} · {v.unitsSoldInPeriod} sold / {snapshot.business.slowMovingDays}d
                  </p>
                </div>
                <span className="text-xs font-mono-num font-semibold text-amber-700 whitespace-nowrap">
                  {v.daysOfCoverage !== null ? `~${v.daysOfCoverage}d cover` : '0 sales'}
                </span>
              </div>
            ))}
            {stats.lowStockProducts.length === 0 && stats.slowMovingList.length === 0 && (
              <p className="py-4 text-xs text-slate-500">All products are within healthy stock and turnover ranges.</p>
            )}
          </div>
        </div>
      </div>

      {/* Recommended Combo Offers */}
      <div className="bg-white border border-emerald-950/10 rounded-xl p-5">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#14532D]" />
            <h2 className="font-display text-base font-bold text-[#111C16]">
              Smart Combo Offer Highlights
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('combos')}
            className="text-xs font-semibold text-[#14532D] hover:underline"
          >
            Open Combo Engine
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {stats.recommendedCombos.slice(0, 2).map((combo) => (
            <div
              key={combo.id}
              className="p-4 rounded-lg bg-[#F6FAF7] border border-emerald-950/10 flex flex-col justify-between gap-2"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-semibold uppercase text-[#14532D]">
                    {combo.status === 'approved' ? 'Approved Offer' : 'Suggested Recommendation'}
                  </span>
                  <span className="font-mono-num text-emerald-800 font-semibold">
                    Est. Margin {combo.estimatedMarginPct}%
                  </span>
                </div>
                <h3 className="mt-1 text-sm font-bold text-[#111C16]">{combo.name}</h3>
                <p className="text-xs text-slate-600 mt-0.5">{combo.itemsSummary}</p>
              </div>
              <div className="pt-2 border-t border-emerald-950/10 flex items-center justify-between text-xs font-mono-num">
                <span className="text-slate-500">
                  Bundle: <strong className="text-[#111C16]">{currency}{combo.comboPrice}</strong>{' '}
                  <span className="line-through">{currency}{combo.originalPrice}</span>
                </span>
                <span className="font-semibold text-[#14532D]">
                  Est. Gross Profit: {currency}{combo.estimatedProfit}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
