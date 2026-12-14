import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Receipt, ScanBarcode, Sparkles, Trash2 } from 'lucide-react';
import { allocateFefoBatches, isBatchSellable } from '../lib/analytics';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import type { SaleCartLineInput } from '../hooks/useTaazaWorkspace';
import type { ComboOffer, PaymentMethod, Product, Sale, WorkspaceSnapshot } from '../types/taaza';

interface SalesViewProps {
  snapshot: WorkspaceSnapshot;
  onRecordSale: (
    lines: SaleCartLineInput[],
    paymentMethod: PaymentMethod,
    notes?: string
  ) => Promise<Sale>;
}

export const SalesView: React.FC<SalesViewProps> = ({ snapshot, onRecordSale }) => {
  const [selectedProdId, setSelectedProdId] = useState<string>(
    () => snapshot.products[0]?.id || ''
  );
  const [qtyInput, setQtyInput] = useState('1');
  const [discountInput, setDiscountInput] = useState('0');
  const [cart, setCart] = useState<SaleCartLineInput[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [expandedSaleId, setExpandedSaleId] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const currency = snapshot.business.currency;
  const productMap = useMemo(
    () => new Map(snapshot.products.map((p) => [p.id, p])),
    [snapshot.products]
  );

  useEffect(() => {
    if (!productMap.has(selectedProdId)) {
      setSelectedProdId(snapshot.products[0]?.id || '');
    }
  }, [productMap, selectedProdId, snapshot.products]);

  useEffect(() => {
    setCart([]);
    setError(null);
    setSuccessMsg(null);
  }, [snapshot.business.id]);

  // Compute non-expired sellable stock per product
  const sellableStockByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of snapshot.products) {
      const safeQty = snapshot.batches
        .filter((b) => b.productId === p.id && isBatchSellable(b))
        .reduce((s, b) => s + b.quantity, 0);
      map.set(p.id, safeQty);
    }
    return map;
  }, [snapshot.batches, snapshot.products]);

  const handleAddLine = () => {
    setError(null);
    setSuccessMsg(null);
    const prod = productMap.get(selectedProdId);
    if (!prod) {
      setError('Select a product.');
      return;
    }
    const qty = Number(qtyInput);
    const disc = Number(discountInput) || 0;
    if (Number.isNaN(qty) || qty <= 0) {
      setError('Quantity must be at least 1.');
      return;
    }
    if (disc < 0) {
      setError('Discount cannot be negative.');
      return;
    }

    const alreadyInCart = cart
      .filter((c) => c.productId === prod.id)
      .reduce((s, c) => s + c.quantity, 0);
    const maxSafe = sellableStockByProduct.get(prod.id) ?? 0;

    if (alreadyInCart + qty > maxSafe) {
      setError(
        `Cannot add ${qty} ${prod.unit}. Only ${maxSafe} non-expired ${prod.unit} sellable (${alreadyInCart} already in bill).`
      );
      return;
    }

    setCart((prev) => {
      const idx = prev.findIndex((c) => c.productId === prod.id);
      if (idx >= 0) {
        return prev.map((c, i) =>
          i === idx
            ? { ...c, quantity: c.quantity + qty, discount: c.discount + disc }
            : c
        );
      }
      return [...prev, { productId: prod.id, quantity: qty, discount: disc }];
    });
    setQtyInput('1');
    setDiscountInput('0');
  };

  const handleAddFromBarcode = (prod: Product, qty: number) => {
    setError(null);
    setSuccessMsg(null);
    const alreadyInCart = cart
      .filter((c) => c.productId === prod.id)
      .reduce((s, c) => s + c.quantity, 0);
    const maxSafe = sellableStockByProduct.get(prod.id) ?? 0;
    if (alreadyInCart + qty > maxSafe) {
      setError(
        `Scanned ${prod.name}: cannot add ${qty} ${prod.unit}. Only ${maxSafe} non-expired ${prod.unit} sellable (${alreadyInCart} already in bill).`
      );
      return;
    }
    setSelectedProdId(prod.id);
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.productId === prod.id);
      if (idx >= 0) {
        return prev.map((c, i) => (i === idx ? { ...c, quantity: c.quantity + qty } : c));
      }
      return [...prev, { productId: prod.id, quantity: qty, discount: 0 }];
    });
  };

  const approvedCombos = useMemo(
    () =>
      snapshot.combos.filter(
        (c) =>
          c.status === 'approved' &&
          c.productIds.length > 0 &&
          c.productIds.every((pid) => productMap.has(pid))
      ),
    [productMap, snapshot.combos]
  );

  const handleAddApprovedCombo = (combo: ComboOffer) => {
    setError(null);
    setSuccessMsg(null);
    for (const pid of combo.productIds) {
      const prod = productMap.get(pid);
      if (!prod) {
        setError(`Combo "${combo.name}" references a product no longer in catalog.`);
        return;
      }
      const alreadyInCart = cart
        .filter((c) => c.productId === prod.id)
        .reduce((s, c) => s + c.quantity, 0);
      const maxSafe = sellableStockByProduct.get(prod.id) ?? 0;
      if (alreadyInCart + 1 > maxSafe) {
        setError(
          `Cannot apply combo "${combo.name}": ${prod.name} has only ${maxSafe} non-expired ${prod.unit} sellable.`
        );
        return;
      }
    }

    const bundleDiscount = Math.max(0, Number((combo.originalPrice - combo.comboPrice).toFixed(2)));
    setCart((prev) => {
      let next = [...prev];
      combo.productIds.forEach((pid, idx) => {
        const disc = idx === 0 ? bundleDiscount : 0;
        const existingIdx = next.findIndex((c) => c.productId === pid);
        if (existingIdx >= 0) {
          next = next.map((c, i) =>
            i === existingIdx ? { ...c, quantity: c.quantity + 1, discount: c.discount + disc } : c
          );
        } else {
          next.push({ productId: pid, quantity: 1, discount: disc });
        }
      });
      return next;
    });
    setSuccessMsg(`Added approved bundle "${combo.name}" to active bill.`);
  };

  // Live FEFO Batch Allocation Preview
  const preview = useMemo(() => {
    let subtotal = 0;
    let totalDiscount = 0;
    let totalCost = 0;
    const fefoLines: Array<{
      productName: string;
      quantity: number;
      unit: string;
      lineTotal: number;
      batchesText: string;
      error?: string;
    }> = [];

    for (const line of cart) {
      const prod = productMap.get(line.productId);
      if (!prod) continue;
      const alloc = allocateFefoBatches(prod, snapshot.batches, line.quantity);
      const lineGross = prod.sellingPrice * line.quantity;
      const safeDisc = Math.min(line.discount, lineGross);
      subtotal += lineGross;
      totalDiscount += safeDisc;
      totalCost += prod.purchaseCost * line.quantity;

      fefoLines.push({
        productName: prod.name,
        quantity: line.quantity,
        unit: prod.unit,
        lineTotal: lineGross - safeDisc,
        batchesText: alloc.ok
          ? alloc.slices
              .map((s) => `${s.batch.batchNumber} (${s.quantityAllocated}${s.batch.expiryDate ? `, exp ${s.batch.expiryDate}` : ''})`)
              .join(' + ')
          : alloc.error || 'Allocation error',
        error: alloc.ok ? undefined : alloc.error,
      });
    }

    const totalRevenue = Math.max(0, subtotal - totalDiscount);
    const grossProfit = totalRevenue - totalCost;
    const grossMarginPct = totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;

    return { subtotal, totalDiscount, totalRevenue, totalCost, grossProfit, grossMarginPct, fefoLines };
  }, [cart, productMap, snapshot.batches]);

  const handleCompleteSale = async () => {
    setError(null);
    setSuccessMsg(null);
    if (cart.length === 0) {
      setError('Add at least one item to record a sale.');
      return;
    }

    setSubmitting(true);
    try {
      const saved = await onRecordSale(cart, paymentMethod, notes);
      setCart([]);
      setNotes('');
      setSuccessMsg(
        `Sale ${saved.invoiceNumber} saved (${currency}${saved.totalRevenue.toFixed(0)} revenue · ${currency}${saved.grossProfit.toFixed(0)} gross profit). FEFO batches updated.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save sale transaction.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Sales &amp; FEFO Checkout
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Record customer transactions with automatic First Expired, First Out batch deduction and gross profit tracking.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: POS Entry */}
        <div className="lg:col-span-5 bg-white border border-slate-200/80 shadow-xs rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-slate-900">New Sale Entry</h2>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#064E3B] bg-slate-50 border border-slate-200 rounded-lg hover:bg-emerald-50 hover:border-emerald-200 transition-colors whitespace-nowrap"
            >
              <ScanBarcode className="w-3.5 h-3.5" />
              Scan Barcode
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {error}
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-medium">
              {successMsg}
            </div>
          )}

          <div className="space-y-3 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Select Product</label>
              <select
                value={selectedProdId}
                onChange={(e) => setSelectedProdId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white text-sm text-slate-900 focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
              >
                {snapshot.products.map((p) => {
                  const safe = sellableStockByProduct.get(p.id) ?? 0;
                  return (
                    <option key={p.id} value={p.id}>
                      {p.name} — {currency}{p.sellingPrice} ({safe} {p.unit} safe stock)
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Quantity</label>
                <input
                  type="number"
                  min="1"
                  value={qtyInput}
                  onChange={(e) => setQtyInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Approved Discount ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleAddLine}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#064E3B] bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Item to Bill
            </button>

            {approvedCombos.length > 0 && (
              <div className="pt-2 space-y-1.5">
                <p className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-[#059669]" />
                  Quick Add Approved Combo Offer
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {approvedCombos.map((combo) => (
                    <button
                      key={combo.id}
                      type="button"
                      onClick={() => handleAddApprovedCombo(combo)}
                      className="px-2.5 py-1.5 text-xs font-medium text-[#064E3B] bg-slate-50 border border-slate-200 rounded-lg hover:bg-emerald-50 hover:border-emerald-200 transition-colors text-left"
                    >
                      + {combo.name} ({currency}{combo.comboPrice})
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Cart & FEFO Preview */}
          <div className="pt-4 border-t border-slate-200/80 space-y-3">
            <h3 className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
              Active Bill &amp; FEFO Batch Plan
            </h3>
            {cart.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                No items added yet. Select a product above to preview FEFO batch deduction.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-lg">
                {cart.map((line, idx) => {
                  const fefo = preview.fefoLines[idx];
                  return (
                    <div key={line.productId} className="p-3 flex items-start justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">
                          {fefo?.productName} × {line.quantity} {fefo?.unit}
                        </p>
                        <p className={`mt-0.5 font-mono-num ${fefo?.error ? 'text-rose-700' : 'text-emerald-700'}`}>
                          FEFO: {fefo?.batchesText}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono-num font-semibold text-slate-900">
                          {currency}{fefo?.lineTotal.toFixed(0)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1 text-slate-400 hover:text-rose-600 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-600 mb-1">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-[#064E3B]"
                >
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Note (optional)</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Counter note"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#064E3B]"
                />
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1.5 text-xs font-mono-num">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span>{currency}{preview.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Discount</span>
                <span>-{currency}{preview.totalDiscount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-slate-900 pt-1.5 border-t border-slate-200/80">
                <span>Total Revenue</span>
                <span>{currency}{preview.totalRevenue.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-emerald-700 font-semibold">
                <span>Estimated Gross Profit ({preview.grossMarginPct.toFixed(1)}%)</span>
                <span>{currency}{preview.grossProfit.toFixed(2)}</span>
              </div>
            </div>

            <button
              type="button"
              disabled={submitting || cart.length === 0}
              onClick={handleCompleteSale}
              className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] transition-colors shadow-xs disabled:opacity-50"
            >
              {submitting ? 'Recording Transaction...' : 'Save Sale & Deduct FEFO Stock'}
            </button>
          </div>
        </div>

        {/* Right: Sales History */}
        <div className="lg:col-span-7 bg-white border border-slate-200/80 shadow-xs rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#064E3B] flex items-center justify-center">
                <Receipt className="w-4 h-4" />
              </div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Sales History ({snapshot.sales.length})
              </h2>
            </div>
          </div>

          {snapshot.sales.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              No sales recorded yet. Use the form on the left to record your first FEFO sale.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {snapshot.sales.map((sale) => {
                const isExpanded = expandedSaleId === sale.id;
                const items = snapshot.saleItems.filter((si) => si.saleId === sale.id);
                return (
                  <div key={sale.id} className="py-3">
                    <button
                      type="button"
                      onClick={() => setExpandedSaleId(isExpanded ? null : sale.id)}
                      className="w-full flex items-center justify-between gap-4 text-left hover:bg-slate-50/70 p-2 -mx-2 rounded-lg transition-colors"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900 font-mono-num">
                          {sale.invoiceNumber} · {sale.paymentMethod.toUpperCase()}
                        </p>
                        <p className="text-xs text-slate-500">
                          {sale.createdAt.slice(0, 10)} · {sale.itemsCount} units
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right font-mono-num">
                          <p className="text-sm font-semibold text-slate-900">
                            {currency}{sale.totalRevenue.toFixed(0)}
                          </p>
                          <p className="text-xs text-emerald-700 font-medium">
                            GP {currency}{sale.grossProfit.toFixed(0)} ({sale.grossMarginPct}%)
                          </p>
                        </div>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4 text-slate-400" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                    </button>
                    {isExpanded && (
                      <div className="mt-2 p-3 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1.5 text-xs">
                        {items.map((item) => (
                          <div key={item.id} className="flex items-center justify-between gap-2">
                            <span className="text-slate-700">
                              {item.productName} × {item.quantity}{' '}
                              <span className="font-mono-num text-slate-500">
                                (Batch {item.batchNumber})
                              </span>
                            </span>
                            <span className="font-mono-num font-medium text-slate-900">
                              {currency}{item.lineTotal.toFixed(0)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
      <BarcodeScannerModal
        open={scannerOpen}
        mode="sales"
        currency={currency}
        products={snapshot.products}
        onClose={() => setScannerOpen(false)}
        onSelectForSale={handleAddFromBarcode}
      />
    </div>
  );
};
