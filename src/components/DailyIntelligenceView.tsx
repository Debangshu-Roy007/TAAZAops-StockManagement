import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BrainCircuit,
  CheckCircle2,
  PackageMinus,
  RefreshCw,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  buildAssistantBusinessContext,
  buildDailyIntelligenceReport,
} from '../lib/analytics';
import type { NavSection, WorkspaceSnapshot } from '../types/taaza';

interface DailyIntelligenceViewProps {
  snapshot: WorkspaceSnapshot;
  onNavigate: (section: NavSection) => void;
}

interface AiBriefingPayload {
  headline: string;
  insights: Array<{
    title: string;
    category: string;
    priority: string;
    metricHighlight: string;
    summary: string;
  }>;
}

export const DailyIntelligenceView: React.FC<DailyIntelligenceViewProps> = ({
  snapshot,
  onNavigate,
}) => {
  const report = useMemo(() => buildDailyIntelligenceReport(snapshot), [snapshot]);
  const currency = report.currency;

  const [aiBriefing, setAiBriefing] = useState<AiBriefingPayload | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const handleGenerateBriefing = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ businessContext: buildAssistantBusinessContext(snapshot) }),
      });
      const rawText = await res.text();
      let data: Partial<AiBriefingPayload> & { error?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        throw new Error(data.error || `AI briefing returned HTTP ${res.status}.`);
      }
      setAiBriefing(data as AiBriefingPayload);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach AI briefing service.');
    } finally {
      setAiLoading(false);
    }
  };

  const fmtMoney = (val: number) =>
    `${currency}${val.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold text-[#059669]">
            Evidence-Backed Operational Briefing · {report.shopName}
            {report.isDemo ? ' · Sample Data' : ''}
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-slate-900">
            TaazaOps Daily Intelligence
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Every alert, trend, and suggested action below is calculated strictly from stored inventory, expiry, and invoice records.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerateBriefing}
          disabled={aiLoading}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg shadow-xs hover:bg-[#065F46] transition-colors disabled:opacity-60 shrink-0 whitespace-nowrap"
        >
          {aiLoading ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <BrainCircuit className="w-3.5 h-3.5" />
          )}
          {aiLoading ? 'Synthesizing...' : aiBriefing ? 'Refresh AI Briefing' : 'Generate AI Briefing'}
        </button>
      </div>

      {aiError && (
        <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
          AI Briefing unavailable: {aiError}
        </div>
      )}

      {aiBriefing && (
        <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#064E3B]">
            <Sparkles className="w-4 h-4 text-[#059669]" />
            Gemini Daily Executive Note
          </div>
          <p className="text-sm font-semibold text-slate-900">{aiBriefing.headline}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {aiBriefing.insights.map((ins, idx) => (
              <div key={idx} className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span className="uppercase text-[#059669]">{ins.category}</span>
                  <span className="font-mono-num text-slate-900">{ins.metricHighlight}</span>
                </div>
                <p className="text-xs font-bold text-slate-900">{ins.title}</p>
                <p className="text-xs text-slate-600 leading-relaxed">{ins.summary}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Top 6 Pillar Snapshot Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* 1. Expiry Risks */}
        <div className="bg-white border border-slate-200/80 border-t-2 border-t-amber-500 rounded-xl p-5 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">1. Expiry Risks</span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <p className="font-mono-num text-2xl font-bold text-slate-900">
            {report.expiryRisks.items.length} batch(es)
          </p>
          <p className="text-xs text-slate-600 font-mono-num">
            {report.expiryRisks.overdueCount} overdue · {report.expiryRisks.criticalCount} critical ·{' '}
            {report.expiryRisks.warningCount} warning
          </p>
          <p className="text-xs text-slate-500">
            Evidence: {report.expiryRisks.atRiskUnits} units valued at {fmtMoney(report.expiryRisks.atRiskCostValue)} cost.
          </p>
        </div>

        {/* 2. Low Inventory */}
        <div className="bg-white border border-slate-200/80 border-t-2 border-t-rose-500 rounded-xl p-5 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">2. Low Inventory</span>
            <PackageMinus className="w-4 h-4 text-rose-600" />
          </div>
          <p className="font-mono-num text-2xl font-bold text-slate-900">
            {report.lowInventory.count} SKU(s)
          </p>
          <p className="text-xs text-slate-600 font-mono-num">
            {report.lowInventory.outOfStockCount} out of stock
          </p>
          <p className="text-xs text-slate-500">
            {report.lowInventory.count === 0
              ? 'All active SKUs are above minimum threshold.'
              : `Lowest: ${report.lowInventory.items[0].product.name} (${report.lowInventory.items[0].product.currentStock}/${report.lowInventory.items[0].product.minStockLevel} ${report.lowInventory.items[0].product.unit}).`}
          </p>
        </div>

        {/* 3. Slow-Moving Stock */}
        <div className="bg-white border border-slate-200/80 border-t-2 border-t-amber-500 rounded-xl p-5 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">3. Slow-Moving Stock</span>
            <TrendingDown className="w-4 h-4 text-amber-600" />
          </div>
          <p className="font-mono-num text-2xl font-bold text-slate-900">
            {report.slowMovingStock.count} SKU(s)
          </p>
          <p className="text-xs text-slate-600 font-mono-num">
            {fmtMoney(report.slowMovingStock.tiedUpCostValue)} stock cost tied up
          </p>
          <p className="text-xs text-slate-500">
            {report.slowMovingStock.count === 0
              ? 'No SKUs flagged in slow turnover tier.'
              : report.slowMovingStock.items[0].explanation}
          </p>
        </div>

        {/* 4. Potential Excess Stock */}
        <div className="bg-white border border-slate-200/80 border-t-2 border-t-rose-500 rounded-xl p-5 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">4. Potential Excess Stock</span>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <p className="font-mono-num text-2xl font-bold text-slate-900">
            {report.potentialExcessStock.count} SKU(s)
          </p>
          <p className="text-xs text-slate-600 font-mono-num">
            {fmtMoney(report.potentialExcessStock.tiedUpCostValue)} overstock capital
          </p>
          <p className="text-xs text-slate-500">
            {report.potentialExcessStock.count === 0
              ? `No SKU exceeds ${snapshot.business.excessCoverageDays}-day coverage threshold.`
              : report.potentialExcessStock.items[0].explanation}
          </p>
        </div>

        {/* 5. Combo Opportunities */}
        <div className="bg-white border border-slate-200/80 border-t-2 border-t-[#059669] rounded-xl p-5 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">5. Combo Opportunities</span>
            <Sparkles className="w-4 h-4 text-[#059669]" />
          </div>
          <p className="font-mono-num text-2xl font-bold text-slate-900">
            {report.comboOpportunities.pendingCount} pending · {report.comboOpportunities.approvedCount} live
          </p>
          <p className="text-xs text-slate-600 font-mono-num">
            {report.comboOpportunities.topPatterns.length} co-purchase pattern(s) detected
          </p>
          <p className="text-xs text-slate-500">
            {report.comboOpportunities.topPatterns.length > 0
              ? report.comboOpportunities.topPatterns[0].evidenceSummary
              : 'Record at least 2 multi-item invoices to mine co-purchase rules.'}
          </p>
        </div>

        {/* 6. Sales Performance */}
        <div className="bg-white border border-slate-200/80 border-t-2 border-t-[#064E3B] rounded-xl p-5 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">6. Sales Performance (7d)</span>
            <TrendingUp className="w-4 h-4 text-[#064E3B]" />
          </div>
          <p className="font-mono-num text-2xl font-bold text-[#064E3B]">
            {fmtMoney(report.salesPerformance.recent7dRevenue)}
          </p>
          <p className="text-xs text-slate-600 font-mono-num">
            {report.salesPerformance.recent7dCount} invoice(s) · GP{' '}
            {fmtMoney(report.salesPerformance.recent7dGrossProfit)}
            {report.salesPerformance.revenueDeltaPct !== null
              ? ` (${report.salesPerformance.revenueDeltaPct >= 0 ? '+' : ''}${report.salesPerformance.revenueDeltaPct}% vs prior 7d)`
              : ' (no prior 7d baseline)'}
          </p>
          <p className="text-xs text-slate-500">
            {report.salesPerformance.topProductByRevenue
              ? `Top SKU: ${report.salesPerformance.topProductByRevenue.productName} (${fmtMoney(report.salesPerformance.topProductByRevenue.revenue)}).`
              : 'No invoice line items recorded yet.'}
          </p>
        </div>
      </div>

      {/* 7. Suggested Actions with Explicit Evidence */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              7. Prioritized Suggested Actions &amp; Supporting Evidence
            </h2>
            <p className="text-xs text-slate-500">
              Every action cites the exact stored record triggering it and requires human review.
            </p>
          </div>
          <span className="font-mono-num text-xs font-semibold text-[#064E3B]">
            {report.suggestedActions.length} action(s)
          </span>
        </div>

        {report.suggestedActions.length === 0 ? (
          <div className="p-6 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center gap-3 text-xs text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
            Operations look healthy: no overdue batches, low-stock alerts, or excess inventory detected.
          </div>
        ) : (
          <div className="divide-y divide-slate-200/80 border border-slate-200/80 rounded-xl overflow-hidden">
            {report.suggestedActions.map((act) => (
              <div key={act.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className={`font-semibold uppercase ${
                        act.priority === 'high'
                          ? 'text-rose-600'
                          : act.priority === 'medium'
                            ? 'text-amber-600'
                            : 'text-[#059669]'
                      }`}
                    >
                      {act.priority} priority
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-500 capitalize">{act.category.replace('_', ' ')}</span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{act.title}</h3>
                  <p className="text-xs text-slate-700">{act.actionText}</p>
                  <p className="text-xs font-mono-num text-slate-500">
                    Evidence: {act.evidence}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(act.targetSection)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#064E3B] bg-white border border-slate-200 rounded-lg shadow-2xs hover:bg-slate-50 transition-colors shrink-0 self-start sm:self-center whitespace-nowrap"
                >
                  Open Module
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Detailed Evidence Tables: Expiry + Low Stock */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-slate-900">
              Expiry Risk Evidence ({report.expiryRisks.items.length})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('expiry')}
              className="text-xs font-semibold text-[#059669] hover:text-[#064E3B] hover:underline"
            >
              Inspect Batches
            </button>
          </div>
          {report.expiryRisks.items.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No batches currently inside the expiry risk window.</p>
          ) : (
            <div className="divide-y divide-slate-200/80 text-xs">
              {report.expiryRisks.items.slice(0, 6).map((e) => (
                <div key={e.batch.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900">{e.product?.name || 'Product'}</p>
                    <p className="font-mono-num text-slate-500">
                      Batch {e.batch.batchNumber} · {e.batch.quantity} {e.product?.unit} · Exp {e.batch.expiryDate}
                    </p>
                  </div>
                  <span
                    className={`font-mono-num font-semibold uppercase ${
                      e.severity === 'overdue' || e.severity === 'critical'
                        ? 'text-rose-600'
                        : 'text-amber-600'
                    }`}
                  >
                    {e.severity}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-slate-900">
              Low Inventory &amp; Reorder Evidence ({report.lowInventory.count})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('suppliers')}
              className="text-xs font-semibold text-[#059669] hover:text-[#064E3B] hover:underline"
            >
              Open Suppliers
            </button>
          </div>
          {report.lowInventory.items.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">All catalog products meet or exceed minimum stock levels.</p>
          ) : (
            <div className="divide-y divide-slate-200/80 text-xs">
              {report.lowInventory.items.slice(0, 6).map((item) => (
                <div key={item.product.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900">{item.product.name}</p>
                    <p className="text-slate-500">
                      Supplier: {item.product.supplier} · Min {item.product.minStockLevel} {item.product.unit}
                    </p>
                  </div>
                  <span className="font-mono-num font-semibold text-rose-600">
                    {item.product.currentStock} left (-{item.deficit})
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
