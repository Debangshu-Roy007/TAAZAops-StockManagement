import React, { useMemo, useState } from 'react';
import { AlertTriangle, ShieldAlert, X } from 'lucide-react';
import { analyzeExpiryBatches, type ExpirySeverity } from '../lib/analytics';
import type { DamageRecord, StockBatch, WorkspaceSnapshot } from '../types/taaza';

interface ExpiryViewProps {
  snapshot: WorkspaceSnapshot;
  onRecordDamage: (
    batchId: string,
    quantity: number,
    reason: DamageRecord['reason'],
    conditionNotes: string
  ) => Promise<void>;
}

export const ExpiryView: React.FC<ExpiryViewProps> = ({ snapshot, onRecordDamage }) => {
  const [severityFilter, setSeverityFilter] = useState<'all' | ExpirySeverity>('all');
  const [reviewTarget, setReviewTarget] = useState<{
    batch: StockBatch;
    productName: string;
    unit: string;
    defaultReason: DamageRecord['reason'];
  } | null>(null);
  const [removeQty, setRemoveQty] = useState('');
  const [reason, setReason] = useState<DamageRecord['reason']>('expired');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const currency = snapshot.business.currency;
  const analyzed = useMemo(
    () => analyzeExpiryBatches(snapshot.batches, snapshot.products, snapshot.business),
    [snapshot.batches, snapshot.business, snapshot.products]
  );

  const counts = useMemo(() => {
    return {
      overdue: analyzed.filter((a) => a.severity === 'overdue').length,
      critical: analyzed.filter((a) => a.severity === 'critical').length,
      warning: analyzed.filter((a) => a.severity === 'warning').length,
      healthy: analyzed.filter((a) => a.severity === 'healthy').length,
    };
  }, [analyzed]);

  const filtered =
    severityFilter === 'all' ? analyzed : analyzed.filter((a) => a.severity === severityFilter);

  const openRemovalModal = (
    batch: StockBatch,
    productName: string,
    unit: string,
    defaultReason: DamageRecord['reason']
  ) => {
    setReviewTarget({ batch, productName, unit, defaultReason });
    setRemoveQty(String(batch.quantity));
    setReason(defaultReason);
    setNotes('');
    setError(null);
  };

  const handleSubmitRemoval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setError(null);
    const qty = Number(removeQty);
    if (Number.isNaN(qty) || qty <= 0 || qty > reviewTarget.batch.quantity) {
      setError(`Enter a valid quantity between 1 and ${reviewTarget.batch.quantity}.`);
      return;
    }
    if (!notes.trim()) {
      setError('Human inspection condition notes are mandatory before removing stock.');
      return;
    }

    setSubmitting(true);
    try {
      await onRecordDamage(reviewTarget.batch.id, qty, reason, notes.trim());
      setReviewTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record damaged/expired removal.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Smart Expiry &amp; FEFO Monitoring
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          First Expired, First Out (FEFO) prioritization with mandatory human condition checks.
        </p>
      </div>

      {/* Food & Product Safety Policy Callout */}
      <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-4 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="text-xs leading-relaxed text-amber-950">
          <p className="font-semibold">Safety &amp; Inspection Standard</p>
          <p className="mt-0.5">
            TaazaOps automatically blocks overdue or damaged batches from FEFO sales selection. However, an unexpired date does not guarantee product safety — staff must physically inspect seals, chillers, and packaging before sale or markdown. Critical alert threshold: <span className="font-mono-num font-semibold">{snapshot.business.expiryCriticalDays}d</span> · Warning threshold: <span className="font-mono-num font-semibold">{snapshot.business.expiryWarningDays}d</span>.
          </p>
        </div>
      </div>

      {/* Filter Summary Tabs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setSeverityFilter(severityFilter === 'overdue' ? 'all' : 'overdue')}
          className={`text-left p-4 rounded-xl border border-t-2 border-t-rose-500 shadow-xs transition-all ${
            severityFilter === 'overdue'
              ? 'bg-rose-50/70 border-rose-400'
              : 'bg-white border-slate-200/80 hover:border-rose-300'
          }`}
        >
          <p className="text-xs font-medium text-rose-700">Overdue (Blocked)</p>
          <p className="mt-1 font-mono-num text-2xl font-bold text-rose-600">{counts.overdue}</p>
        </button>

        <button
          type="button"
          onClick={() => setSeverityFilter(severityFilter === 'critical' ? 'all' : 'critical')}
          className={`text-left p-4 rounded-xl border border-t-2 border-t-amber-500 shadow-xs transition-all ${
            severityFilter === 'critical'
              ? 'bg-amber-50/70 border-amber-400'
              : 'bg-white border-slate-200/80 hover:border-amber-300'
          }`}
        >
          <p className="text-xs font-medium text-amber-800">
            Critical (&le; {snapshot.business.expiryCriticalDays}d)
          </p>
          <p className="mt-1 font-mono-num text-2xl font-bold text-amber-600">{counts.critical}</p>
        </button>

        <button
          type="button"
          onClick={() => setSeverityFilter(severityFilter === 'warning' ? 'all' : 'warning')}
          className={`text-left p-4 rounded-xl border border-t-2 border-t-[#059669] shadow-xs transition-all ${
            severityFilter === 'warning'
              ? 'bg-emerald-50/70 border-emerald-400'
              : 'bg-white border-slate-200/80 hover:border-emerald-300'
          }`}
        >
          <p className="text-xs font-medium text-slate-600">
            Approaching (&le; {snapshot.business.expiryWarningDays}d)
          </p>
          <p className="mt-1 font-mono-num text-2xl font-bold text-slate-900">{counts.warning}</p>
        </button>

        <button
          type="button"
          onClick={() => setSeverityFilter('all')}
          className={`text-left p-4 rounded-xl border border-t-2 border-t-[#064E3B] shadow-xs transition-all ${
            severityFilter === 'all'
              ? 'bg-emerald-50/70 border-[#064E3B]/40'
              : 'bg-white border-slate-200/80 hover:border-[#064E3B]/30'
          }`}
        >
          <p className="text-xs font-medium text-slate-600">All Active Batches</p>
          <p className="mt-1 font-mono-num text-2xl font-bold text-[#064E3B]">{analyzed.length}</p>
        </button>
      </div>

      {/* Proportional Batch Urgency Breakdown Bar */}
      {analyzed.length > 0 && (
        <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-900">Batch Expiry Urgency Distribution</span>
            <div className="flex flex-wrap items-center gap-3 font-mono-num text-[11px] text-slate-600">
              <span>Overdue {Math.round((counts.overdue / analyzed.length) * 100)}%</span>
              <span>Critical {Math.round((counts.critical / analyzed.length) * 100)}%</span>
              <span>Warning {Math.round((counts.warning / analyzed.length) * 100)}%</span>
              <span>Healthy {Math.round((counts.healthy / analyzed.length) * 100)}%</span>
            </div>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
            {counts.overdue > 0 && (
              <div
                className="bg-rose-600 h-full"
                style={{ width: `${(counts.overdue / analyzed.length) * 100}%` }}
                title={`Overdue: ${counts.overdue}`}
              />
            )}
            {counts.critical > 0 && (
              <div
                className="bg-amber-500 h-full"
                style={{ width: `${(counts.critical / analyzed.length) * 100}%` }}
                title={`Critical: ${counts.critical}`}
              />
            )}
            {counts.warning > 0 && (
              <div
                className="bg-emerald-400 h-full"
                style={{ width: `${(counts.warning / analyzed.length) * 100}%` }}
                title={`Warning: ${counts.warning}`}
              />
            )}
            {counts.healthy > 0 && (
              <div
                className="bg-[#059669] h-full"
                style={{ width: `${(counts.healthy / analyzed.length) * 100}%` }}
                title={`Healthy: ${counts.healthy}`}
              />
            )}
          </div>
        </div>
      )}

      {/* Sorted Expiry Queue */}
      <div className="bg-white border border-slate-200/80 rounded-xl shadow-xs overflow-hidden">
        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-slate-200/80">
          {filtered.map((item) => {
            const statusLabel =
              item.severity === 'overdue'
                ? `Overdue (${Math.abs(item.daysRemaining ?? 0)}d)`
                : item.severity === 'critical'
                  ? `Critical (${item.daysRemaining}d left)`
                  : item.severity === 'warning'
                    ? `Warning (${item.daysRemaining}d left)`
                    : item.daysRemaining !== null
                      ? `Healthy (${item.daysRemaining}d)`
                      : 'No Expiry';
            const statusColor =
              item.severity === 'overdue'
                ? 'text-rose-700 font-semibold'
                : item.severity === 'critical'
                  ? 'text-rose-600 font-semibold'
                  : item.severity === 'warning'
                    ? 'text-amber-600 font-semibold'
                    : 'text-[#059669]';
            return (
              <div key={`m-exp-${item.batch.id}`} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-sm text-slate-900">
                      {item.product?.name ?? 'Unknown Product'}
                    </p>
                    <p className="text-xs font-mono-num text-slate-500">
                      Batch {item.batch.batchNumber} · {item.batch.quantity} {item.product?.unit ?? 'units'}
                    </p>
                  </div>
                  <span className={`font-mono-num text-xs whitespace-nowrap ${statusColor}`}>
                    {statusLabel}
                  </span>
                </div>
                <p className="text-xs text-slate-600">{item.recommendedAction}</p>
                <div className="flex items-center justify-between pt-1">
                  <span className="font-mono-num text-xs text-slate-500">
                    Exp: {item.batch.expiryDate || '—'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      openRemovalModal(
                        item.batch,
                        item.product?.name ?? 'Product',
                        item.product?.unit ?? 'units',
                        item.severity === 'overdue' ? 'expired' : 'damaged'
                      )
                    }
                    className="px-3 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50"
                  >
                    Log Waste / Damage
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200/80 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-3 px-4">Product &amp; Batch</th>
                <th className="py-3 px-4 text-right">Qty on Hand</th>
                <th className="py-3 px-4">Expiry Date</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Recommended Review Action</th>
                <th className="py-3 px-4 text-right">Inspection Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 text-sm">
              {filtered.map((item) => {
                const statusLabel =
                  item.severity === 'overdue'
                    ? `Overdue (${Math.abs(item.daysRemaining ?? 0)}d)`
                    : item.severity === 'critical'
                      ? `Critical (${item.daysRemaining}d left)`
                      : item.severity === 'warning'
                        ? `Warning (${item.daysRemaining}d left)`
                        : item.daysRemaining !== null
                          ? `Healthy (${item.daysRemaining}d)`
                          : 'No Expiry';

                const statusColor =
                  item.severity === 'overdue'
                    ? 'text-rose-700 font-semibold'
                    : item.severity === 'critical'
                      ? 'text-rose-600 font-semibold'
                      : item.severity === 'warning'
                        ? 'text-amber-600 font-semibold'
                        : 'text-[#059669]';

                return (
                  <tr key={item.batch.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">
                        {item.product?.name ?? 'Unknown Product'}
                      </p>
                      <p className="text-xs font-mono-num text-slate-500">
                        Batch {item.batch.batchNumber} · Purchased {item.batch.purchaseDate}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-900">
                      {item.batch.quantity} {item.product?.unit ?? 'units'}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-700">
                      {item.batch.expiryDate || '—'}
                    </td>
                    <td className={`py-3 px-4 font-mono-num text-xs whitespace-nowrap ${statusColor}`}>
                      {statusLabel}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-md">
                      {item.recommendedAction}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          openRemovalModal(
                            item.batch,
                            item.product?.name ?? 'Product',
                            item.product?.unit ?? 'units',
                            item.severity === 'overdue' ? 'expired' : 'damaged'
                          )
                        }
                        className="px-3 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50 transition-colors"
                      >
                        Log Waste / Damage
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Damage & Expiry Removal Audit Log */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs">
        <div className="flex items-center gap-2 mb-3">
          <AlertTriangle className="w-4 h-4 text-rose-600" />
          <h2 className="font-display text-base font-bold text-slate-900">
            Human-Reviewed Damage &amp; Expiry Write-Off Log
          </h2>
        </div>
        {snapshot.damageRecords.length === 0 ? (
          <p className="text-xs text-slate-500">No damaged or expired write-offs recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-200/80">
            {snapshot.damageRecords.map((rec) => (
              <div key={rec.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-semibold text-slate-900">
                    {rec.productName} · Batch {rec.batchNumber} ({rec.quantity} removed)
                  </p>
                  <p className="text-slate-600 mt-0.5">
                    Reason: <span className="uppercase font-medium">{rec.reason}</span> · Notes: {rec.conditionNotes}
                  </p>
                </div>
                <div className="text-right font-mono-num shrink-0">
                  <p className="font-semibold text-rose-600">
                    Loss: {currency}{rec.estimatedLoss.toLocaleString()}
                  </p>
                  <p className="text-slate-500">{rec.createdAt.slice(0, 10)}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Removal Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px]">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-base font-bold text-slate-900">
                Remove Damaged or Expired Stock
              </h2>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="p-1 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 mb-4">
              {reviewTarget.productName} · Batch <span className="font-mono-num">{reviewTarget.batch.batchNumber}</span> ({reviewTarget.batch.quantity} {reviewTarget.unit} available)
            </p>
            {error && (
              <div className="mb-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {error}
              </div>
            )}
            <form onSubmit={handleSubmitRemoval} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Quantity to Remove ({reviewTarget.unit})
                </label>
                <input
                  required
                  type="number"
                  min="1"
                  max={reviewTarget.batch.quantity}
                  value={removeQty}
                  onChange={(e) => setRemoveQty(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#059669]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Removal Reason</label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value as DamageRecord['reason'])}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#059669]"
                >
                  <option value="expired">Expired / Past Best-Before</option>
                  <option value="damaged">Damaged Packaging</option>
                  <option value="spoiled">Spoiled / Temperature Breach</option>
                  <option value="recalled">Supplier Recall</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Human Inspection Notes (Required)
                </label>
                <textarea
                  required
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Describe physical inspection findings before disposal..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#059669]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReviewTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-50"
                >
                  {submitting ? 'Updating...' : 'Confirm Stock Removal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
