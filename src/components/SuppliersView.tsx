import React, { useMemo, useState } from 'react';
import {
  Building2,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { analyzeSupplierMetrics, type SupplierMetrics } from '../lib/analytics';
import type { Supplier, WorkspaceSnapshot } from '../types/taaza';

interface SuppliersViewProps {
  snapshot: WorkspaceSnapshot;
  onAddSupplier: (
    supplier: Omit<Supplier, 'id' | 'businessId' | 'createdAt' | 'updatedAt' | 'isDemo'>
  ) => Promise<void>;
  onEditSupplier: (id: string, updates: Partial<Supplier>) => Promise<void>;
  onDeleteSupplier: (id: string) => Promise<void>;
}

export const SuppliersView: React.FC<SuppliersViewProps> = ({
  snapshot,
  onAddSupplier,
  onEditSupplier,
  onDeleteSupplier,
}) => {
  const [search, setSearch] = useState('');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Supplier | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Form fields
  const [sName, setSName] = useState('');
  const [sContactPerson, setSContactPerson] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sEmail, setSEmail] = useState('');
  const [sAddress, setSAddress] = useState('');
  const [sPaymentTerms, setSPaymentTerms] = useState('Net 15 Days');
  const [sNote, setSNote] = useState('');

  const currency = snapshot.business.currency;

  const metricsList = useMemo(
    () =>
      analyzeSupplierMetrics(
        snapshot.suppliers || [],
        snapshot.products,
        snapshot.batches,
        snapshot.stockMovements
      ),
    [snapshot.batches, snapshot.products, snapshot.stockMovements, snapshot.suppliers]
  );

  const filteredMetrics = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return metricsList;
    return metricsList.filter((m) => {
      const hay = `${m.supplier.name} ${m.supplier.contactPerson || ''} ${m.supplier.phone || ''} ${m.supplier.email || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [metricsList, search]);

  const totals = useMemo(() => {
    const totalSuppliers = metricsList.length;
    const suppliedSkus = metricsList.reduce((s, m) => s + m.totalSkus, 0);
    const totalSpend = metricsList.reduce((s, m) => s + m.totalPurchaseSpend, 0);
    const totalStockValue = metricsList.reduce((s, m) => s + m.stockCostValue, 0);
    return { totalSuppliers, suppliedSkus, totalSpend, totalStockValue };
  }, [metricsList]);

  const selectedMetrics: SupplierMetrics | null = useMemo(
    () => metricsList.find((m) => m.supplier.id === selectedSupplierId) || null,
    [metricsList, selectedSupplierId]
  );

  const openAdd = () => {
    setEditing(null);
    setFormError(null);
    setSName('');
    setSContactPerson('');
    setSPhone('');
    setSEmail('');
    setSAddress('');
    setSPaymentTerms('Net 15 Days');
    setSNote('');
    setShowModal(true);
  };

  const openEdit = (sup: Supplier) => {
    setEditing(sup);
    setFormError(null);
    setSName(sup.name);
    setSContactPerson(sup.contactPerson || '');
    setSPhone(sup.phone || '');
    setSEmail(sup.email || '');
    setSAddress(sup.address || '');
    setSPaymentTerms(sup.paymentTerms || '');
    setSNote(sup.contactNote || '');
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!sName.trim()) {
      setFormError('Supplier name is required.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: sName.trim(),
        contactPerson: sContactPerson.trim() || undefined,
        phone: sPhone.trim() || undefined,
        email: sEmail.trim() || undefined,
        address: sAddress.trim() || undefined,
        paymentTerms: sPaymentTerms.trim() || undefined,
        contactNote: sNote.trim() || undefined,
      };
      if (editing) {
        await onEditSupplier(editing.id, payload);
      } else {
        await onAddSupplier(payload);
      }
      setShowModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save supplier.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Supplier Management &amp; Purchase Costs
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage vendor contacts, supplied catalog SKUs, restock batch history, and wholesale spend for {snapshot.business.name}.
          </p>
        </div>

        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] transition-colors shadow-xs shrink-0 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Supplier
        </button>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200/80 border-t-2 border-t-[#064E3B] shadow-xs rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Registered Suppliers</p>
          <p className="mt-1.5 font-mono-num text-2xl font-bold text-slate-900">
            {totals.totalSuppliers}
          </p>
        </div>
        <div className="bg-white border border-slate-200/80 border-t-2 border-t-[#059669] shadow-xs rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Linked Catalog SKUs</p>
          <p className="mt-1.5 font-mono-num text-2xl font-bold text-slate-900">
            {totals.suppliedSkus}
          </p>
        </div>
        <div className="bg-white border border-slate-200/80 border-t-2 border-t-[#064E3B] shadow-xs rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Current Stock Cost Value</p>
          <p className="mt-1.5 font-mono-num text-2xl font-bold text-[#064E3B]">
            {currency}{totals.totalStockValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
        </div>
        <div className="bg-white border border-slate-200/80 border-t-2 border-t-slate-400 shadow-xs rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Logged Batch Purchase Spend</p>
          <p className="mt-1.5 font-mono-num text-2xl font-bold text-slate-900">
            {currency}{totals.totalSpend.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
        </div>
      </div>

      {/* Search Bar */}
      <div className="bg-white border border-slate-200/80 shadow-xs rounded-xl p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search supplier name, contact person, phone, or email..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
          />
        </div>
      </div>

      {/* Supplier Directory Table */}
      <div className="bg-white border border-slate-200/80 shadow-xs rounded-xl overflow-hidden">
        {filteredMetrics.length === 0 ? (
          <div className="p-10 text-center">
            <Building2 className="w-7 h-7 text-slate-400 mx-auto" />
            <p className="mt-2 text-sm font-semibold text-slate-900">No suppliers found</p>
            <p className="mt-1 text-xs text-slate-500">
              Add wholesale vendors to track contact details, supplied SKUs, and batch purchase costs.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="py-3 px-4">Supplier &amp; Terms</th>
                  <th className="py-3 px-4">Contact Information</th>
                  <th className="py-3 px-4 text-right">Supplied SKUs</th>
                  <th className="py-3 px-4 text-right">Stock Cost</th>
                  <th className="py-3 px-4 text-right">Purchase Spend</th>
                  <th className="py-3 px-4">Last Restock</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredMetrics.map((m) => (
                  <tr key={m.supplier.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => setSelectedSupplierId(m.supplier.id)}
                        className="text-left group"
                      >
                        <p className="font-semibold text-slate-900 group-hover:text-[#064E3B] group-hover:underline">
                          {m.supplier.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {m.supplier.paymentTerms || 'Standard terms'}
                        </p>
                      </button>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 space-y-0.5">
                      <p className="font-medium text-slate-800">
                        {m.supplier.contactPerson || '—'}
                      </p>
                      <p className="font-mono-num text-slate-500">
                        {m.supplier.phone || 'No phone'} · {m.supplier.email || 'No email'}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-xs">
                      <p className="font-semibold text-slate-900">{m.totalSkus} SKUs</p>
                      <p className="text-slate-500">{m.totalUnitsOnHand} units on hand</p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-xs font-semibold text-[#064E3B]">
                      {currency}{m.stockCostValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-xs">
                      <p className="font-semibold text-slate-900">
                        {currency}{m.totalPurchaseSpend.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </p>
                      <p className="text-slate-500">
                        {m.purchaseHistory.length} batch(es)
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-600">
                      {m.lastPurchaseDate || '—'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedSupplierId(m.supplier.id)}
                          className="px-2.5 py-1 text-xs font-medium text-[#064E3B] hover:bg-emerald-50 rounded-md transition-colors"
                        >
                          History
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(m.supplier)}
                          title="Edit supplier"
                          className="p-1.5 text-slate-500 hover:text-[#064E3B] hover:bg-emerald-50 rounded-md transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setConfirmDelete(m.supplier);
                          }}
                          title="Delete supplier"
                          className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-md transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Supplier Detail Drawer */}
      {selectedMetrics && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs">
          <div className="w-full max-w-xl bg-white h-full border-l border-slate-200 flex flex-col shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500">
                  {selectedMetrics.supplier.paymentTerms || 'Wholesale Supplier'}
                </p>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {selectedMetrics.supplier.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSupplierId(null)}
                className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 flex-1 overflow-y-auto space-y-6">
              {/* Contact & Cost Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1">
                  <span className="text-slate-500">Primary Contact</span>
                  <p className="font-semibold text-slate-900">
                    {selectedMetrics.supplier.contactPerson || 'Not specified'}
                  </p>
                  {selectedMetrics.supplier.phone && (
                    <p className="flex items-center gap-1.5 font-mono-num text-slate-600">
                      <Phone className="w-3 h-3" /> {selectedMetrics.supplier.phone}
                    </p>
                  )}
                  {selectedMetrics.supplier.email && (
                    <p className="flex items-center gap-1.5 text-slate-600">
                      <Mail className="w-3 h-3" /> {selectedMetrics.supplier.email}
                    </p>
                  )}
                </div>

                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1">
                  <span className="text-slate-500">Spend &amp; Unit Cost</span>
                  <p className="font-mono-num text-base font-bold text-[#064E3B]">
                    {currency}{selectedMetrics.totalPurchaseSpend.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </p>
                  <p className="font-mono-num text-slate-600">
                    {selectedMetrics.totalPurchasedUnits} units purchased · Avg {currency}
                    {selectedMetrics.avgUnitCost}/unit
                  </p>
                  {selectedMetrics.supplier.address && (
                    <p className="text-slate-500 pt-0.5">{selectedMetrics.supplier.address}</p>
                  )}
                </div>
              </div>

              {selectedMetrics.supplier.contactNote && (
                <p className="text-xs text-slate-700 bg-emerald-50/70 border border-emerald-200/70 rounded-lg px-3.5 py-2.5">
                  Delivery Note: {selectedMetrics.supplier.contactNote}
                </p>
              )}

              {/* Supplied Products */}
              <div>
                <h3 className="text-sm font-bold text-slate-900 mb-2">
                  Supplied Products ({selectedMetrics.suppliedProducts.length})
                </h3>
                {selectedMetrics.suppliedProducts.length === 0 ? (
                  <p className="text-xs text-slate-500 border border-slate-200/80 rounded-lg p-4">
                    No catalog products currently assigned to this supplier name.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-lg text-xs">
                    {selectedMetrics.suppliedProducts.map((p) => (
                      <div key={p.id} className="p-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-slate-900">{p.name}</p>
                          <p className="font-mono-num text-slate-500">
                            {p.sku} · Cost {currency}{p.purchaseCost}/{p.unit}
                          </p>
                        </div>
                        <span
                          className={`font-mono-num font-semibold ${
                            p.currentStock <= p.minStockLevel ? 'text-rose-700' : 'text-[#064E3B]'
                          }`}
                        >
                          {p.currentStock} {p.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Purchase History */}
              <div>
                <h3 className="text-sm font-bold text-slate-900 mb-2">
                  Batch Purchase History ({selectedMetrics.purchaseHistory.length})
                </h3>
                {selectedMetrics.purchaseHistory.length === 0 ? (
                  <p className="text-xs text-slate-500 border border-slate-200/80 rounded-lg p-4">
                    No restock batches recorded yet for this supplier.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-lg text-xs">
                    {selectedMetrics.purchaseHistory.map((ev) => (
                      <div key={ev.batchId} className="p-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-slate-900">{ev.productName}</p>
                          <p className="font-mono-num text-slate-500">
                            {ev.purchaseDate} · Batch {ev.batchNumber} · {ev.quantity} {ev.unit} @ {currency}{ev.unitCost}
                          </p>
                        </div>
                        <span className="font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                          {currency}{ev.estimatedCost.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Supplier Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {editing ? 'Edit Supplier' : 'Add Supplier'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-3.5 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Supplier Name</label>
                  <input
                    required
                    value={sName}
                    onChange={(e) => setSName(e.target.value)}
                    placeholder="e.g. GreenPasture Dairy"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Contact Person</label>
                  <input
                    value={sContactPerson}
                    onChange={(e) => setSContactPerson(e.target.value)}
                    placeholder="e.g. Vikram Patel"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Phone</label>
                  <input
                    value={sPhone}
                    onChange={(e) => setSPhone(e.target.value)}
                    placeholder="+91 98..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                  <input
                    type="email"
                    value={sEmail}
                    onChange={(e) => setSEmail(e.target.value)}
                    placeholder="orders@vendor.com"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Payment Terms</label>
                  <input
                    value={sPaymentTerms}
                    onChange={(e) => setSPaymentTerms(e.target.value)}
                    placeholder="Net 15 Days / COD"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Address / Hub</label>
                  <input
                    value={sAddress}
                    onChange={(e) => setSAddress(e.target.value)}
                    placeholder="Market Road, City"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Delivery &amp; Ordering Notes</label>
                <textarea
                  rows={2}
                  value={sNote}
                  onChange={(e) => setSNote(e.target.value)}
                  placeholder="Schedule, minimum order quantity, cold-chain notes..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] disabled:opacity-50 transition-colors"
                >
                  {submitting ? 'Saving...' : editing ? 'Save Changes' : 'Add Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6 shadow-2xl">
            <h2 className="font-display text-base font-bold text-slate-900">
              Remove {confirmDelete.name}?
            </h2>
            <p className="mt-2 text-xs text-slate-600">
              This removes the supplier directory record. Existing products and past restock batches remain preserved.
            </p>
            {deleteError && (
              <div className="mt-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {deleteError}
              </div>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  setDeleteError(null);
                  try {
                    await onDeleteSupplier(confirmDelete.id);
                    if (selectedSupplierId === confirmDelete.id) setSelectedSupplierId(null);
                    setConfirmDelete(null);
                  } catch (err) {
                    setDeleteError(err instanceof Error ? err.message : 'Unable to remove supplier.');
                  } finally {
                    setDeleting(false);
                  }
                }}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-50 transition-colors"
              >
                {deleting ? 'Removing...' : 'Remove Supplier'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
