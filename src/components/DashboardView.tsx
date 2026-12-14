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
  Boxes,
  BrainCircuit,
  Clock,
  IndianRupee,
  Package,
  Receipt,
  RefreshCw,
  RotateCcw,
  Sparkles,
  TrendingDown,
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

const DARK_TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: '#0F172A',
  border: '1px solid #1E293B',
  borderRadius: '10px',
  color: '#F8FAFC',
  fontSize: '12px',
  boxShadow: '0 10px 25px -5px rgb(15 23 42 / 0.35)',
};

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

  const activeLotsCount = snapshot.batches.filter((b) => b.quantity > 0).length;

  return (
    <div className="space-y-6">
      {/* Header & Action Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold text-[#059669]">
            SmartStock Operations Overview
            {snapshot.business.isDemo ? ' · Sample Demo Data' : ' · Live Store Workspace'}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900">
            {snapshot.business.name}
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Real-time metrics computed strictly from stored products, FEFO batches, invoices, and expiry checks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {snapshot.business.isDemo && (
            <button
              type="button"
              disabled={resetting}
              onClick={handleResetClick}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg shadow-2xs hover:bg-slate-50 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
              {resetting ? 'Resetting...' : 'Reset Demo Data'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('intelligence')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg shadow-2xs hover:bg-slate-50 hover:text-[#064E3B] transition-colors whitespace-nowrap"
          >
            <BrainCircuit className="w-3.5 h-3.5 text-[#059669]" />
            Daily Intelligence
          </button>
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg shadow-xs hover:bg-[#065F46] transition-colors whitespace-nowrap"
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
          className="group text-left bg-white border border-slate-200/80 border-t-2 border-t-[#059669] rounded-xl p-4 shadow-xs hover:shadow-md hover:border-slate-300/90 transition-all"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Total Products</span>
            <span className="w-7 h-7 rounded-lg bg-emerald-50 text-[#059669] flex items-center justify-center">
              <Package className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="mt-2 font-mono-num text-2xl font-bold tracking-tight text-slate-900">
            {stats.totalProducts}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            <span className={stats.lowStockProducts.length > 0 ? 'text-rose-600 font-semibold' : ''}>
              {stats.lowStockProducts.length}
            </span>{' '}
            below min stock
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="group text-left bg-white border border-slate-200/80 border-t-2 border-t-slate-400 rounded-xl p-4 shadow-xs hover:shadow-md hover:border-slate-300/90 transition-all"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Total Stock Qty</span>
            <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
              <Boxes className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="mt-2 font-mono-num text-2xl font-bold tracking-tight text-slate-900">
            {stats.totalStockQuantity.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono-num">
            {activeLotsCount} active lots
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('expiry')}
          className="group text-left bg-white border border-slate-200/80 border-t-2 border-t-amber-500 rounded-xl p-4 shadow-xs hover:shadow-md hover:border-amber-300 transition-all"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Nearing Expiry</span>
            <span className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="mt-2 font-mono-num text-2xl font-bold tracking-tight text-amber-600">
            {stats.nearingExpiryCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Within {snapshot.business.expiryWarningDays}d or overdue
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('combos')}
          className="group text-left bg-white border border-slate-200/80 border-t-2 border-t-rose-500 rounded-xl p-4 shadow-xs hover:shadow-md hover:border-rose-300 transition-all"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Slow-Moving</span>
            <span className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
              <TrendingDown className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="mt-2 font-mono-num text-2xl font-bold tracking-tight text-slate-900">
            {stats.slowMovingCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Low velocity or excess
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="group text-left bg-white border border-slate-200/80 border-t-2 border-t-[#064E3B] rounded-xl p-4 shadow-xs hover:shadow-md hover:border-slate-300/90 transition-all"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Est. Stock Value</span>
            <span className="w-7 h-7 rounded-lg bg-emerald-50 text-[#064E3B] flex items-center justify-center">
              <IndianRupee className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="mt-2 font-mono-num text-2xl font-bold tracking-tight text-[#064E3B]">
            {formatMoney(stats.estimatedStockCostValue)}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono-num">
            Retail: {formatMoney(stats.estimatedStockRetailValue)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('sales')}
          className="group text-left bg-white border border-slate-200/80 border-t-2 border-t-emerald-500 rounded-xl p-4 shadow-xs hover:shadow-md hover:border-slate-300/90 transition-all"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Sales Recorded</span>
            <span className="w-7 h-7 rounded-lg bg-emerald-50 text-[#059669] flex items-center justify-center">
              <Receipt className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="mt-2 font-mono-num text-2xl font-bold tracking-tight text-slate-900">
            {stats.totalSalesCount}
          </p>
          <p className="mt-1 text-xs text-[#059669] font-semibold font-mono-num">
            GP: {formatMoney(stats.totalGrossProfit)}
          </p>
        </button>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Sales &amp; Gross Profit Overview
              </h2>
              <p className="text-xs text-slate-500">
                Revenue vs gross profit across recorded invoices (excludes store overhead)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-600">
                <span className="w-2.5 h-0.5 bg-[#064E3B] inline-block rounded-full" aria-hidden="true" />
                Revenue
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-600">
                <span className="w-2.5 h-0.5 bg-[#059669] inline-block rounded-full" aria-hidden="true" />
                Gross Profit
              </span>
              <span className="font-mono-num font-semibold text-[#064E3B] px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/70">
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
                      <stop offset="5%" stopColor="#064E3B" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#064E3B" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="profGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#059669" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(value) => [`${currency}${Number(value).toLocaleString()}`, undefined]}
                    contentStyle={DARK_TOOLTIP_STYLE}
                    itemStyle={{ color: '#F8FAFC' }}
                    labelStyle={{ color: '#94A3B8', fontWeight: 600 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue"
                    stroke="#064E3B"
                    strokeWidth={2.25}
                    fillOpacity={1}
                    fill="url(#revGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="grossProfit"
                    name="Gross Profit"
                    stroke="#059669"
                    strokeWidth={2.25}
                    fillOpacity={1}
                    fill="url(#profGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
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
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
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
                    contentStyle={DARK_TOOLTIP_STYLE}
                    itemStyle={{ color: '#F8FAFC' }}
                    labelStyle={{ color: '#94A3B8', fontWeight: 600 }}
                  />
                  <Bar dataKey="costValue" fill="#059669" radius={[0, 6, 6, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* AI Daily Insights Section */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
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
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg shadow-xs hover:bg-[#065F46] transition-colors disabled:opacity-60 whitespace-nowrap"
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
          <div className="mt-4 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            <span className="font-semibold">AI Insights unavailable:</span> {aiError}
          </div>
        )}

        {!aiInsights && !aiLoading && !aiError && (
          <div className="mt-4 pt-4 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
            <span>
              Click &ldquo;Generate Daily Insights&rdquo; to have Gemini summarize priority expiry risks, slow stock, and gross profit performance from your live data.
            </span>
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="text-[#059669] hover:text-[#064E3B] font-semibold hover:underline whitespace-nowrap text-left"
            >
              Open TaazaOps AI Assistant
            </button>
          </div>
        )}

        {aiLoading && (
          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map((k) => (
              <div key={k} className="h-24 rounded-lg bg-slate-100 animate-pulse" />
            ))}
          </div>
        )}

        {aiInsights && !aiLoading && (
          <div className="mt-4 pt-4 border-t border-slate-200/80 space-y-4">
            <p className="text-sm font-semibold text-slate-900">{aiInsights.headline}</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {aiInsights.insights.map((ins, i) => (
                <div
                  key={i}
                  className="p-4 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold uppercase tracking-wide text-[#059669]">
                      {ins.category}
                    </span>
                    <span className="font-mono-num font-semibold text-slate-900">
                      {ins.metricHighlight}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900">{ins.title}</h3>
                  <p className="text-xs leading-relaxed text-slate-600">{ins.summary}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Actionable Micro-Cards: Expiry Alerts & Watchlist */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Expiry Alerts */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                <AlertTriangle className="w-4 h-4" />
              </span>
              <h2 className="font-display text-base font-bold text-slate-900">
                Expiry Alert List
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('expiry')}
              className="text-xs font-semibold text-[#059669] hover:text-[#064E3B] hover:underline"
            >
              Manage FEFO
            </button>
          </div>
          <div className="space-y-2.5">
            {stats.nearingExpiryList.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No batches approaching expiry or overdue.
              </p>
            ) : (
              stats.nearingExpiryList.slice(0, 5).map((item) => {
                const days = item.daysRemaining ?? 0;
                const warnWindow = Math.max(1, snapshot.business.expiryWarningDays);
                const urgencyPct =
                  days < 0
                    ? 100
                    : Math.max(12, Math.min(100, Math.round(((warnWindow - days) / warnWindow) * 100)));
                const barColor =
                  item.severity === 'overdue'
                    ? 'bg-rose-600'
                    : item.severity === 'critical'
                      ? 'bg-rose-500'
                      : 'bg-amber-500';
                return (
                  <div
                    key={item.batch.id}
                    className="p-3 rounded-lg bg-slate-50/70 border border-slate-200/80 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {item.product?.name ?? 'Unknown Product'}
                        </p>
                        <p className="text-xs font-mono-num text-slate-500">
                          Batch {item.batch.batchNumber} · {item.batch.quantity} {item.product?.unit} · Exp {item.batch.expiryDate}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-mono-num font-semibold whitespace-nowrap ${
                          item.severity === 'overdue'
                            ? 'text-rose-700'
                            : item.severity === 'critical'
                              ? 'text-rose-600'
                              : 'text-amber-600'
                        }`}
                      >
                        {days < 0
                          ? `Overdue ${Math.abs(days)}d`
                          : days === 0
                            ? 'Expires today'
                            : `${days}d left`}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200/80 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${barColor}`}
                        style={{ width: `${urgencyPct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Low Stock & Slow Moving */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-emerald-50 text-[#064E3B] flex items-center justify-center">
                <Package className="w-4 h-4" />
              </span>
              <h2 className="font-display text-base font-bold text-slate-900">
                Low-Stock &amp; Slow-Moving Watchlist
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-[#059669] hover:text-[#064E3B] hover:underline"
            >
              View Inventory
            </button>
          </div>
          <div className="space-y-2.5">
            {stats.lowStockProducts.map((p) => {
              const ratioPct = Math.min(
                100,
                Math.max(6, Math.round((p.currentStock / Math.max(1, p.minStockLevel)) * 100))
              );
              return (
                <div
                  key={`low-${p.id}`}
                  className="p-3 rounded-lg bg-slate-50/70 border border-slate-200/80 space-y-2"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{p.name}</p>
                      <p className="text-xs text-slate-500 font-mono-num">
                        Low Stock · Min level {p.minStockLevel} {p.unit}
                      </p>
                    </div>
                    <span className="text-xs font-mono-num font-semibold text-rose-600 whitespace-nowrap">
                      {p.currentStock} {p.unit} left
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200/80 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-rose-500"
                      style={{ width: `${ratioPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {stats.slowMovingList.slice(0, 4).map((v) => (
              <div
                key={`slow-${v.product.id}`}
                className="p-3 rounded-lg bg-slate-50/70 border border-slate-200/80 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">{v.product.name}</p>
                  <p className="text-xs text-slate-500 truncate">
                    {v.classification === 'excess' ? 'Excess Stock' : 'Slow-Moving'} ·{' '}
                    <span className="font-mono-num">
                      {v.unitsSoldInPeriod} sold / {snapshot.business.slowMovingDays}d
                    </span>
                  </p>
                </div>
                <span className="text-xs font-mono-num font-semibold text-amber-600 whitespace-nowrap">
                  {v.daysOfCoverage !== null ? `~${v.daysOfCoverage}d cover` : '0 sales'}
                </span>
              </div>
            ))}
            {stats.lowStockProducts.length === 0 && stats.slowMovingList.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-500">
                All products are within healthy stock and turnover ranges.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Recommended Combo Offers */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-emerald-50 text-[#059669] flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </span>
            <h2 className="font-display text-base font-bold text-slate-900">
              Smart Combo Offer Highlights
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('combos')}
            className="text-xs font-semibold text-[#059669] hover:text-[#064E3B] hover:underline"
          >
            Open Combo Engine
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {stats.recommendedCombos.slice(0, 2).map((combo) => (
            <div
              key={combo.id}
              className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80 flex flex-col justify-between gap-3 hover:border-slate-300 transition-colors"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold uppercase tracking-wide text-[#064E3B]">
                    {combo.status === 'approved' ? 'Approved Offer' : 'Suggested Recommendation'}
                  </span>
                  <span className="font-mono-num text-[#059669] font-semibold">
                    Est. Margin {combo.estimatedMarginPct}%
                  </span>
                </div>
                <h3 className="mt-1.5 text-sm font-bold text-slate-900">{combo.name}</h3>
                <p className="text-xs text-slate-600 mt-0.5">{combo.itemsSummary}</p>
              </div>
              <div className="pt-2.5 border-t border-slate-200/80 flex items-center justify-between text-xs font-mono-num">
                <span className="text-slate-500">
                  Bundle: <strong className="text-slate-900">{currency}{combo.comboPrice}</strong>{' '}
                  <span className="line-through text-slate-400">{currency}{combo.originalPrice}</span>
                </span>
                <span className="font-semibold text-[#059669]">
                  Est. GP: {currency}{combo.estimatedProfit}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
