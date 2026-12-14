import React, { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Sparkles, X } from 'lucide-react';
import {
  analyzeProductVelocity,
  analyzePurchasePatterns,
  type PurchasePattern,
} from '../lib/analytics';
import type { ComboOffer, WorkspaceSnapshot } from '../types/taaza';

interface CombosViewProps {
  snapshot: WorkspaceSnapshot;
  onGenerateCombos: () => Promise<number>;
  onUpdateCombo: (combo: ComboOffer) => Promise<void>;
}

export const CombosView: React.FC<CombosViewProps> = ({
  snapshot,
  onGenerateCombos,
  onUpdateCombo,
}) => {
  const [tab, setTab] = useState<'combos' | 'patterns' | 'velocity'>('combos');
  const [generating, setGenerating] = useState(false);
  const [savingComboId, setSavingComboId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [editingCombo, setEditingCombo] = useState<ComboOffer | null>(null);
  const [editPrice, setEditPrice] = useState('');
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [belowMarginAck, setBelowMarginAck] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const currency = snapshot.business.currency;
  const minMargin = snapshot.business.minGrossMarginPct;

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

  const purchasePatterns = useMemo(
    () => analyzePurchasePatterns(snapshot.sales, snapshot.saleItems, snapshot.products),
    [snapshot.products, snapshot.saleItems, snapshot.sales]
  );

  const handleGenerate = async () => {
    setGenerating(true);
    setInfoMsg(null);
    setActionError(null);
    try {
      const added = await onGenerateCombos();
      setInfoMsg(
        added > 0
          ? `Generated ${added} new compatible combo offer suggestion(s) for review.`
          : 'No additional unique combo pairings found for current slow/excess stock.'
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to generate combo suggestions.');
    } finally {
      setGenerating(false);
    }
  };

  const openEditor = (combo: ComboOffer) => {
    setEditingCombo(combo);
    setEditPrice(String(combo.comboPrice));
    setEditStart(combo.startDate || new Date().toISOString().slice(0, 10));
    setEditEnd(combo.endDate || '');
    setBelowMarginAck(combo.belowMarginApproved);
    setEditError(null);
  };

  const computeEditedMetrics = (combo: ComboOffer, rawPrice: number) => {
    const safePrice = Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : combo.comboPrice;
    const profit = Number((safePrice - combo.combinedCost).toFixed(2));
    const marginPct = safePrice > 0 ? Number(((profit / safePrice) * 100).toFixed(1)) : 0;
    const discountPct =
      combo.originalPrice > 0
        ? Number((((combo.originalPrice - safePrice) / combo.originalPrice) * 100).toFixed(1))
        : 0;
    return { safePrice, profit, marginPct, discountPct };
  };

  const handleApproveCombo = async (combo: ComboOffer) => {
    setActionError(null);
    if (combo.estimatedMarginPct < minMargin && !combo.belowMarginApproved) {
      openEditor(combo);
      setEditError(
        `Estimated margin (${combo.estimatedMarginPct}%) is below your configured minimum (${minMargin}%). Adjust the price or explicitly approve the exception below.`
      );
      return;
    }
    setSavingComboId(combo.id);
    try {
      await onUpdateCombo({
        ...combo,
        status: 'approved',
        startDate: combo.startDate || new Date().toISOString().slice(0, 10),
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to approve combo offer.');
    } finally {
      setSavingComboId(null);
    }
  };

  const handleRejectCombo = async (combo: ComboOffer) => {
    setActionError(null);
    setSavingComboId(combo.id);
    try {
      await onUpdateCombo({ ...combo, status: 'rejected' });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to reject combo offer.');
    } finally {
      setSavingComboId(null);
    }
  };

  const handleSaveEditor = async (approveOnSave: boolean) => {
    if (!editingCombo) return;
    setEditError(null);
    const parsedPrice = Number(editPrice);
    if (Number.isNaN(parsedPrice) || parsedPrice <= 0) {
      setEditError('Combo price must be greater than zero.');
      return;
    }
    const { safePrice, profit, marginPct, discountPct } = computeEditedMetrics(
      editingCombo,
      parsedPrice
    );

    if (approveOnSave && marginPct < minMargin && !belowMarginAck) {
      setEditError(
        `Margin (${marginPct}%) is below your ${minMargin}% minimum rule. Check explicit approval to proceed.`
      );
      return;
    }

    setSavingComboId(editingCombo.id);
    try {
      await onUpdateCombo({
        ...editingCombo,
        comboPrice: safePrice,
        estimatedProfit: profit,
        estimatedMarginPct: marginPct,
        discountPct: Math.max(0, discountPct),
        startDate: editStart || undefined,
        endDate: editEnd || undefined,
        belowMarginApproved: belowMarginAck,
        status: approveOnSave ? 'approved' : editingCombo.status,
      });
      setEditingCombo(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to save combo changes.');
    } finally {
      setSavingComboId(null);
    }
  };

  const liveEditMetrics = editingCombo
    ? computeEditedMetrics(editingCombo, Number(editPrice))
    : null;

  const handleCreateFromPattern = (pattern: PurchasePattern) => {
    const originalPrice = Number(
      (pattern.productA.sellingPrice + pattern.productB.sellingPrice).toFixed(2)
    );
    const combinedCost = Number(
      (pattern.productA.purchaseCost + pattern.productB.purchaseCost).toFixed(2)
    );
    const suggestedPrice = Math.max(combinedCost + 1, Math.round(originalPrice * 0.92));
    const profit = Number((suggestedPrice - combinedCost).toFixed(2));
    const marginPct =
      suggestedPrice > 0 ? Number(((profit / suggestedPrice) * 100).toFixed(1)) : 0;
    const discountPct =
      originalPrice > 0
        ? Number((((originalPrice - suggestedPrice) / originalPrice) * 100).toFixed(1))
        : 0;
    const now = new Date().toISOString();

    const draft: ComboOffer = {
      id: `combo-pat-${pattern.productA.id}-${pattern.productB.id}`.replace(/[^a-zA-Z0-9_\-]/g, '-'),
      businessId: snapshot.business.id,
      name: `${pattern.productA.name.split(' ')[0]} & ${pattern.productB.name.split(' ')[0]} Co-Purchase Bundle`,
      status: 'suggested',
      productIds: [pattern.productA.id, pattern.productB.id],
      itemsSummary: `${pattern.productA.name} + ${pattern.productB.name}`,
      originalPrice,
      comboPrice: suggestedPrice,
      discountPct: Math.max(0, discountPct),
      combinedCost,
      estimatedProfit: profit,
      estimatedMarginPct: marginPct,
      reason: `${pattern.evidenceSummary} Created from co-occurrence basket mining; review margin before publishing.`,
      belowMarginApproved: false,
      isDemo: snapshot.business.isDemo,
      createdAt: now,
      updatedAt: now,
    };

    openEditor(draft);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Smart Combo Offers &amp; Purchase Pattern Analysis
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Combine co-occurrence basket mining with velocity and expiry tracking while protecting gross margins.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200/70">
            <button
              type="button"
              onClick={() => setTab('combos')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'combos'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Combo Offers ({snapshot.combos.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('patterns')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'patterns'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Purchase Patterns ({purchasePatterns.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('velocity')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'velocity'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Slow-Moving Analysis
            </button>
          </div>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] transition-colors shadow-xs whitespace-nowrap disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {generating ? 'Analyzing...' : 'Generate Combo Suggestions'}
          </button>
        </div>
      </div>

      {actionError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
          {actionError}
        </div>
      )}

      {infoMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900">
          {infoMsg}
        </div>
      )}

      {tab === 'combos' ? (
        <div className="space-y-4">
          <p className="text-xs text-slate-500">
            Profitability rule: minimum acceptable gross margin is{' '}
            <span className="font-mono-num font-semibold text-slate-900">{minMargin}%</span>.
            All combo projections are estimates, not guaranteed sales, and require manual approval.
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {snapshot.combos.map((combo) => {
              const belowMin = combo.estimatedMarginPct < minMargin;
              return (
                <div
                  key={combo.id}
                  className="bg-white border border-slate-200/80 shadow-xs rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`font-semibold uppercase tracking-wide text-[11px] ${
                          combo.status === 'approved'
                            ? 'text-emerald-700'
                            : combo.status === 'rejected'
                              ? 'text-slate-400'
                              : 'text-amber-700'
                        }`}
                      >
                        {combo.status === 'approved'
                          ? 'Approved Offer'
                          : combo.status === 'rejected'
                            ? 'Rejected'
                            : 'Suggested Recommendation (Estimate)'}
                      </span>
                      {combo.startDate && (
                        <span className="font-mono-num text-slate-500">
                          {combo.startDate} {combo.endDate ? `→ ${combo.endDate}` : ''}
                        </span>
                      )}
                    </div>

                    <h2 className="font-display text-base font-bold text-slate-900">
                      {combo.name}
                    </h2>
                    <p className="text-xs font-medium text-slate-700">{combo.itemsSummary}</p>
                    <p className="text-xs leading-relaxed text-slate-600">{combo.reason}</p>
                  </div>

                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-200/80 text-xs font-mono-num">
                      <div>
                        <span className="text-slate-500 block">Original / Combo</span>
                        <span className="font-bold text-slate-900">
                          {currency}{combo.comboPrice}
                        </span>{' '}
                        <span className="line-through text-slate-400">
                          {currency}{combo.originalPrice}
                        </span>
                        <span className="block text-emerald-700">-{combo.discountPct}% off</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Cost / Est. Profit</span>
                        <span className="font-semibold text-slate-700">
                          {currency}{combo.combinedCost}
                        </span>{' '}
                        <span className="text-slate-400">/</span>{' '}
                        <span className="font-bold text-[#064E3B]">
                          {currency}{combo.estimatedProfit}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Est. Gross Margin</span>
                        <span
                          className={`font-bold ${
                            belowMin ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {combo.estimatedMarginPct}%
                        </span>
                        {belowMin && (
                          <span className="block text-rose-600">Below {minMargin}% rule</span>
                        )}
                      </div>
                    </div>

                    {/* Visual Gross Margin vs Rule Strip */}
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            belowMin ? 'bg-rose-500' : 'bg-[#059669]'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(4, combo.estimatedMarginPct * 2))}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-500">
                        <span>Margin: {combo.estimatedMarginPct}%</span>
                        <span>Min rule: {minMargin}%</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200/80">
                      <button
                        type="button"
                        disabled={savingComboId === combo.id}
                        onClick={() => openEditor(combo)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
                      >
                        <Pencil className="w-3 h-3" />
                        Edit Price &amp; Dates
                      </button>
                      {combo.status !== 'rejected' && (
                        <button
                          type="button"
                          disabled={savingComboId === combo.id}
                          onClick={() => void handleRejectCombo(combo)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50 disabled:opacity-50 transition-colors"
                        >
                          <X className="w-3 h-3" />
                          Reject
                        </button>
                      )}
                      {combo.status !== 'approved' && (
                        <button
                          type="button"
                          disabled={savingComboId === combo.id}
                          onClick={() => void handleApproveCombo(combo)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] disabled:opacity-50 transition-colors"
                        >
                          <Check className="w-3 h-3" />
                          {savingComboId === combo.id ? 'Saving...' : 'Approve & Save Offer'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : tab === 'patterns' ? (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200/80 shadow-xs rounded-xl p-4 text-xs text-slate-600">
            <strong className="text-slate-900">Transparent Basket Co-Occurrence Algorithm:</strong>{' '}
            Scans recorded customer invoices for pairs bought together at least 2 times.{' '}
            <span className="font-mono-num">Support</span> = % of all invoices containing both items;{' '}
            <span className="font-mono-num">Confidence</span> = % of A-buyers who also buy B;{' '}
            <span className="font-mono-num">Lift &gt; 1.0x</span> indicates positive pairing affinity beyond chance.
          </div>

          <div className="bg-white border border-slate-200/80 shadow-xs rounded-xl overflow-hidden">
            {purchasePatterns.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-slate-900">
                  No repeated basket pairs detected yet
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Record at least 2 multi-item invoices containing overlapping product pairs to compute support, confidence, and lift.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="py-3 px-4">Co-Purchased Product Pair</th>
                      <th className="py-3 px-4 text-right">Co-Occurrences</th>
                      <th className="py-3 px-4 text-right">Support</th>
                      <th className="py-3 px-4 text-right">Confidence (A→B / B→A)</th>
                      <th className="py-3 px-4 text-right">Lift</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {purchasePatterns.map((pat) => {
                      const alreadyCombo = snapshot.combos.some(
                        (c) => [...c.productIds].sort().join('|') === pat.pairKey
                      );
                      return (
                        <tr key={pat.pairKey} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900">
                              {pat.productA.name} + {pat.productB.name}
                            </p>
                            <p className="text-xs text-slate-500">{pat.evidenceSummary}</p>
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num text-xs font-semibold text-slate-700">
                            {pat.coOccurrenceCount} / {pat.totalTransactions}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-600">
                            {pat.supportPct}%
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-600">
                            {pat.confidenceAToBPct}% / {pat.confidenceBToAPct}%
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num text-xs font-bold text-[#064E3B]">
                            {pat.lift}x
                          </td>
                          <td className="py-3 px-4 text-right">
                            {alreadyCombo ? (
                              <span className="text-xs text-slate-500">Combo Exists</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleCreateFromPattern(pat)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#064E3B] bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap transition-colors"
                              >
                                <Plus className="w-3 h-3" />
                                Create Combo
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200/80 shadow-xs rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4 text-right">
                    Sold ({snapshot.business.slowMovingDays}d)
                  </th>
                  <th className="py-3 px-4 text-right">Current Stock</th>
                  <th className="py-3 px-4 text-right">Est. Coverage</th>
                  <th className="py-3 px-4">Classification</th>
                  <th className="py-3 px-4">Explanation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {velocities.map((v) => {
                  const classColor =
                    v.classification === 'excess'
                      ? 'text-rose-700 font-semibold'
                      : v.classification === 'slow'
                        ? 'text-amber-700 font-semibold'
                        : v.classification === 'fast'
                          ? 'text-emerald-700 font-semibold'
                          : 'text-slate-700';

                  return (
                    <tr key={v.product.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{v.product.name}</p>
                        <p className="text-xs text-slate-500">
                          Batch age {v.oldestBatchAgeDays}d · Trend: {v.trend}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-700">
                        {v.unitsSoldInPeriod} {v.product.unit}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-xs font-semibold text-slate-900">
                        {v.product.currentStock} {v.product.unit}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-600">
                        {v.daysOfCoverage !== null ? `${v.daysOfCoverage}d` : '—'}
                      </td>
                      <td className={`py-3 px-4 text-xs capitalize whitespace-nowrap ${classColor}`}>
                        {v.classification === 'excess'
                          ? 'Excess Stock'
                          : `${v.classification}-moving`}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-md">
                        {v.explanation}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Combo Price & Dates Modal */}
      {editingCombo && liveEditMetrics && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900">
                Configure Combo Offer
              </h2>
              <button
                type="button"
                onClick={() => setEditingCombo(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600">{editingCombo.itemsSummary}</p>

            {editError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {editError}
              </div>
            )}

            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Proposed Combo Price ({currency})
                </label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={editPrice}
                  onChange={(e) => setEditPrice(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Start Date</label>
                  <input
                    type="date"
                    value={editStart}
                    onChange={(e) => setEditStart(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num text-xs focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">End Date</label>
                  <input
                    type="date"
                    value={editEnd}
                    onChange={(e) => setEditEnd(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num text-xs focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1 text-xs font-mono-num">
                <div className="flex justify-between">
                  <span className="text-slate-600">Combined Product Cost</span>
                  <span className="text-slate-900">{currency}{editingCombo.combinedCost}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Estimated Gross Profit</span>
                  <span className="font-semibold text-[#064E3B]">
                    {currency}{liveEditMetrics.profit}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Estimated Gross Margin</span>
                  <span
                    className={`font-bold ${
                      liveEditMetrics.marginPct < minMargin ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {liveEditMetrics.marginPct}%
                  </span>
                </div>
              </div>

              {liveEditMetrics.marginPct < minMargin && (
                <label className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={belowMarginAck}
                    onChange={(e) => setBelowMarginAck(e.target.checked)}
                    className="mt-0.5 accent-[#064E3B]"
                  />
                  <span>
                    Warning: Margin is below your {minMargin}% rule. Explicitly approve this lower-margin clearance offer.
                  </span>
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={savingComboId === editingCombo.id}
                onClick={() => void handleSaveEditor(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={savingComboId === editingCombo.id}
                onClick={() => void handleSaveEditor(true)}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] disabled:opacity-50 transition-colors"
              >
                {savingComboId === editingCombo.id ? 'Saving...' : 'Approve & Save Offer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
