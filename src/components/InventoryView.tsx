import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  FileText,
  History,
  Layers,
  Pencil,
  Plus,
  ScanBarcode,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getDaysUntil } from '../lib/analytics';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { ProductVisionModal } from './ProductVisionModal';
import type { Product, StockBatch, WorkspaceSnapshot } from '../types/taaza';

interface InventoryViewProps {
  snapshot: WorkspaceSnapshot;
  globalSearch: string;
  onAddProduct: (
    product: Omit<Product, 'id' | 'businessId' | 'createdAt' | 'updatedAt' | 'isDemo'>,
    initialBatch?: {
      batchNumber: string;
      purchaseDate: string;
      expiryDate?: string;
      notes?: string;
    }
  ) => Promise<void>;
  onEditProduct: (id: string, updates: Partial<Product>) => Promise<void>;
  onDeleteProduct: (id: string) => Promise<void>;
  onAddBatch: (
    productId: string,
    batch: {
      batchNumber: string;
      quantity: number;
      purchaseDate: string;
      expiryDate?: string;
      notes?: string;
    }
  ) => Promise<void>;
}

interface ExtractedInvoiceItem {
  productName: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  lineTotal: number;
  selected: boolean;
}

interface ExtractedInvoice {
  supplierName: string;
  invoiceNumber: string;
  invoiceDate: string;
  currencySymbol?: string;
  grandTotal: number;
  confidenceNote: string;
  items: ExtractedInvoiceItem[];
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  snapshot,
  globalSearch,
  onAddProduct,
  onEditProduct,
  onDeleteProduct,
  onAddBatch,
}) => {
  const [activeTab, setActiveTab] = useState<'catalog' | 'movements' | 'invoice'>('catalog');
  const [search, setSearch] = useState(globalSearch || '');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'name' | 'quantity' | 'expiry'>('name');

  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Product | null>(null);
  const [batchModalProduct, setBatchModalProduct] = useState<Product | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [visionOpen, setVisionOpen] = useState(false);

  useEffect(() => {
    if (globalSearch !== undefined) {
      setSearch(globalSearch);
    }
  }, [globalSearch]);

  const selectedProduct = useMemo(
    () => (selectedProductId ? snapshot.products.find((p) => p.id === selectedProductId) || null : null),
    [selectedProductId, snapshot.products]
  );

  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Product Form State
  const [pName, setPName] = useState('');
  const [pSku, setPSku] = useState('');
  const [pBarcode, setPBarcode] = useState('');
  const [pCategory, setPCategory] = useState('Beverages');
  const [pSupplier, setPSupplier] = useState('');
  const [pCost, setPCost] = useState('');
  const [pPrice, setPPrice] = useState('');
  const [pStock, setPStock] = useState('0');
  const [pMinStock, setPMinStock] = useState('10');
  const [pUnit, setPUnit] = useState('packs');
  const [pDesc, setPDesc] = useState('');
  const [pStorage, setPStorage] = useState('');
  const [pBatchNo, setPBatchNo] = useState('');
  const [pPurchaseDate, setPPurchaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [pExpiryDate, setPExpiryDate] = useState('');

  // Add Batch Form State
  const [bNumber, setBNumber] = useState('');
  const [bQty, setBQty] = useState('');
  const [bPurchaseDate, setBPurchaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [bExpiryDate, setBExpiryDate] = useState('');
  const [bNotes, setBNotes] = useState('');

  // Invoice OCR State
  const [invoicePreview, setInvoicePreview] = useState<string | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [extractedInvoice, setExtractedInvoice] = useState<ExtractedInvoice | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  const currency = snapshot.business.currency;
  const effectiveSearch = search.trim().toLowerCase();

  const categories = useMemo(() => {
    const set = new Set(snapshot.products.map((p) => p.category));
    return ['all', ...Array.from(set).sort()];
  }, [snapshot.products]);

  const earliestExpiryByProduct = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of snapshot.batches) {
      if (b.quantity <= 0 || b.status === 'depleted' || !b.expiryDate) continue;
      const prev = map.get(b.productId);
      if (!prev || b.expiryDate < prev) {
        map.set(b.productId, b.expiryDate);
      }
    }
    return map;
  }, [snapshot.batches]);

  const filteredProducts = useMemo(() => {
    const list = snapshot.products.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (effectiveSearch) {
        const hay = `${p.name} ${p.sku} ${p.barcode || ''} ${p.supplier} ${p.category}`.toLowerCase();
        if (!hay.includes(effectiveSearch)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'quantity') return a.currentStock - b.currentStock;
      if (sortBy === 'expiry') {
        const ea = earliestExpiryByProduct.get(a.id) || '9999-12-31';
        const eb = earliestExpiryByProduct.get(b.id) || '9999-12-31';
        return ea.localeCompare(eb);
      }
      return a.name.localeCompare(b.name);
    });
  }, [categoryFilter, earliestExpiryByProduct, effectiveSearch, snapshot.products, sortBy]);

  const openAddModal = (prefillBarcode = '') => {
    setEditingProduct(null);
    setFormError(null);
    setPName('');
    setPSku(`TZ-${Math.floor(100 + Math.random() * 900)}`);
    setPBarcode(prefillBarcode);
    setPCategory('Beverages');
    setPSupplier(snapshot.suppliers?.[0]?.name || '');
    setPCost('');
    setPPrice('');
    setPStock('0');
    setPMinStock('10');
    setPUnit('packs');
    setPDesc('');
    setPStorage('');
    setPBatchNo(`B-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}`);
    setPPurchaseDate(new Date().toISOString().slice(0, 10));
    setPExpiryDate('');
    setShowProductModal(true);
  };

  const openEditModal = (prod: Product) => {
    setEditingProduct(prod);
    setFormError(null);
    setPName(prod.name);
    setPSku(prod.sku);
    setPBarcode(prod.barcode || '');
    setPCategory(prod.category);
    setPSupplier(prod.supplier);
    setPCost(String(prod.purchaseCost));
    setPPrice(String(prod.sellingPrice));
    setPStock(String(prod.currentStock));
    setPMinStock(String(prod.minStockLevel));
    setPUnit(prod.unit);
    setPDesc(prod.description || '');
    setPStorage(prod.storageInfo || '');
    setShowProductModal(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cost = Number(pCost);
    const price = Number(pPrice);
    const stock = Number(pStock);
    const minStock = Number(pMinStock);

    if (!pName.trim() || !pSku.trim() || !pSupplier.trim()) {
      setFormError('Product name, SKU, and supplier are required.');
      return;
    }
    if (Number.isNaN(cost) || cost < 0 || Number.isNaN(price) || price < 0) {
      setFormError('Purchase cost and selling price must be valid non-negative numbers.');
      return;
    }
    if (Number.isNaN(stock) || stock < 0 || Number.isNaN(minStock) || minStock < 0) {
      setFormError('Stock quantities must be valid non-negative numbers.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingProduct) {
        await onEditProduct(editingProduct.id, {
          name: pName.trim(),
          sku: pSku.trim(),
          barcode: pBarcode.trim() || undefined,
          category: pCategory.trim() || 'General',
          supplier: pSupplier.trim(),
          purchaseCost: cost,
          sellingPrice: price,
          minStockLevel: minStock,
          unit: pUnit.trim() || 'units',
          description: pDesc.trim() || undefined,
          storageInfo: pStorage.trim() || undefined,
        });
      } else {
        await onAddProduct(
          {
            name: pName.trim(),
            sku: pSku.trim(),
            barcode: pBarcode.trim() || undefined,
            category: pCategory.trim() || 'General',
            supplier: pSupplier.trim(),
            purchaseCost: cost,
            sellingPrice: price,
            currentStock: stock,
            minStockLevel: minStock,
            unit: pUnit.trim() || 'units',
            description: pDesc.trim() || undefined,
            storageInfo: pStorage.trim() || undefined,
          },
          stock > 0
            ? {
                batchNumber: pBatchNo.trim() || `LOT-${Date.now().toString().slice(-4)}`,
                purchaseDate: pPurchaseDate,
                expiryDate: pExpiryDate || undefined,
                notes: 'Initial opening batch',
              }
            : undefined
        );
      }
      setShowProductModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchModalProduct) return;
    const qty = Number(bQty);
    if (!bNumber.trim() || Number.isNaN(qty) || qty <= 0) {
      setFormError('Enter a valid batch number and quantity greater than 0.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await onAddBatch(batchModalProduct.id, {
        batchNumber: bNumber.trim(),
        quantity: qty,
        purchaseDate: bPurchaseDate,
        expiryDate: bExpiryDate || undefined,
        notes: bNotes.trim() || undefined,
      });
      setBatchModalProduct(null);
      setBNumber('');
      setBQty('');
      setBExpiryDate('');
      setBNotes('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to add stock batch.');
    } finally {
      setSubmitting(false);
    }
  };

  const runInvoiceOcr = async (base64Data: string, mimeType: string) => {
    setOcrLoading(true);
    setOcrError(null);
    setImportSuccess(null);
    try {
      const res = await fetch('/api/ai/parse-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64Data, mimeType }),
      });
      const rawText = await res.text();
      let data: Partial<ExtractedInvoice> & { error?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        throw new Error(data.error || `Invoice parsing returned HTTP ${res.status}.`);
      }
      setExtractedInvoice({
        ...(data as ExtractedInvoice),
        items: (data.items || []).map((it: Omit<ExtractedInvoiceItem, 'selected'>) => ({
          ...it,
          selected: true,
        })),
      });
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'Failed to extract invoice.');
    } finally {
      setOcrLoading(false);
    }
  };

  const handleInvoiceUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type)) {
      setOcrError('Unsupported file format. Please upload PNG, JPG, WEBP, or PDF.');
      return;
    }
    if (file.size > 7 * 1024 * 1024) {
      setOcrError('Invoice file exceeds 7 MB limit. Please upload a smaller image or PDF.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      setInvoicePreview(file.type.startsWith('image/') ? result : null);
      void runInvoiceOcr(result, file.type);
    };
    reader.readAsDataURL(file);
  };

  const handleUseSampleInvoice = async () => {
    const sampleUrl = '/src/assets/images/sample_grocery_invoice_1797271310143.jpg';
    setInvoicePreview(sampleUrl);
    setOcrLoading(true);
    setOcrError(null);
    try {
      const resp = await fetch(sampleUrl);
      const blob = await resp.blob();
      const reader = new FileReader();
      reader.onloadend = () => {
        void runInvoiceOcr(String(reader.result || ''), 'image/jpeg');
      };
      reader.readAsDataURL(blob);
    } catch {
      setOcrLoading(false);
      setOcrError('Could not load sample invoice image.');
    }
  };

  const handleConfirmInvoiceImport = async () => {
    if (!extractedInvoice) return;
    const chosen = extractedInvoice.items.filter((i) => i.selected && i.quantity > 0);
    if (chosen.length === 0) return;

    setSubmitting(true);
    try {
      let restocked = 0;
      let created = 0;
      for (const item of chosen) {
        const existing = snapshot.products.find(
          (p) =>
            p.name.toLowerCase().includes(item.productName.toLowerCase().slice(0, 12)) ||
            item.productName.toLowerCase().includes(p.name.toLowerCase().split(' ')[0])
        );
        if (existing) {
          await onAddBatch(existing.id, {
            batchNumber: `${extractedInvoice.invoiceNumber || 'INV'}-${restocked + 1}`,
            quantity: item.quantity,
            purchaseDate: extractedInvoice.invoiceDate || new Date().toISOString().slice(0, 10),
            notes: `Imported from invoice ${extractedInvoice.invoiceNumber} (${extractedInvoice.supplierName})`,
          });
          restocked += 1;
        } else {
          await onAddProduct(
            {
              name: item.productName,
              sku: `TZ-IMP-${Math.floor(100 + Math.random() * 900)}`,
              category: 'Groceries',
              supplier: extractedInvoice.supplierName || 'Wholesale Supplier',
              purchaseCost: item.unitPrice || 10,
              sellingPrice: Number(((item.unitPrice || 10) * 1.25).toFixed(2)),
              currentStock: item.quantity,
              minStockLevel: 10,
              unit: item.unit || 'units',
              description: `Imported after verification from invoice ${extractedInvoice.invoiceNumber}`,
            },
            {
              batchNumber: `${extractedInvoice.invoiceNumber || 'INV'}-${created + 1}`,
              purchaseDate: extractedInvoice.invoiceDate || new Date().toISOString().slice(0, 10),
            }
          );
          created += 1;
        }
      }
      setImportSuccess(
        `Verified import complete: added ${restocked} restock batch(es) and ${created} new catalog product(s).`
      );
      setExtractedInvoice(null);
    } catch (err) {
      setOcrError(
        err instanceof Error ? err.message : 'Unable to save imported invoice items to inventory.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const productBatches: StockBatch[] = useMemo(() => {
    if (!selectedProduct) return [];
    return snapshot.batches
      .filter((b) => b.productId === selectedProduct.id)
      .sort((a, b) => (a.expiryDate || '9999-12-31').localeCompare(b.expiryDate || '9999-12-31'));
  }, [selectedProduct, snapshot.batches]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Inventory &amp; Batch Management
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Track product pricing, multiple supplier batches, storage requirements, and stock thresholds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('catalog')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'catalog'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Product Catalog
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('movements')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'movements'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Stock Movements ({snapshot.stockMovements.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('invoice')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'invoice'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Invoice OCR Scan
            </button>
          </div>
          <button
            type="button"
            onClick={() => setVisionOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#064E3B] bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            Vision Photo Scan
          </button>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#064E3B] bg-white border border-slate-200 rounded-lg hover:bg-emerald-50 hover:border-emerald-200 transition-colors whitespace-nowrap"
          >
            <ScanBarcode className="w-3.5 h-3.5" />
            Scan Barcode
          </button>
          <button
            type="button"
            onClick={() => openAddModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] shadow-xs transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Product
          </button>
        </div>
      </div>

      {activeTab === 'movements' ? (
        <div className="bg-white border border-slate-200/80 shadow-xs rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-emerald-50 text-[#064E3B] flex items-center justify-center">
                <History className="w-4 h-4" />
              </div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Stock Movement &amp; Batch Audit Log
              </h2>
            </div>
            <span className="font-mono-num text-xs text-slate-500">
              {snapshot.stockMovements.length} recorded movement(s)
            </span>
          </div>
          {snapshot.stockMovements.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No stock movements logged yet. Restocks, FEFO sales, and damage removals appear here automatically.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4 text-right">Qty Change</th>
                    <th className="py-3 px-4">Reason / Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {snapshot.stockMovements.slice(0, 100).map((mov) => {
                    const prod = snapshot.products.find((p) => p.id === mov.productId);
                    return (
                      <tr key={mov.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-2.5 px-4 font-mono-num text-slate-500 whitespace-nowrap">
                          {mov.createdAt.slice(0, 10)}
                        </td>
                        <td className="py-2.5 px-4 font-semibold text-slate-900">
                          {prod?.name || mov.productId}
                        </td>
                        <td className="py-2.5 px-4 uppercase font-medium text-slate-700">
                          {mov.type}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono-num font-bold whitespace-nowrap ${
                            mov.quantityDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {mov.quantityDelta >= 0 ? `+${mov.quantityDelta}` : mov.quantityDelta}{' '}
                          {prod?.unit || ''}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">{mov.reason}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : activeTab === 'invoice' ? (
        <div className="bg-white border border-slate-200/80 shadow-xs rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Supplier Invoice Reader (Review Required)
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Upload a wholesale invoice photo or PDF. Extracted lines require manual verification before saving to inventory.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleUseSampleInvoice}
                disabled={ocrLoading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#064E3B] bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                Scan Sample Invoice
              </button>
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] cursor-pointer shadow-xs transition-colors whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                Upload Invoice
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={handleInvoiceUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {importSuccess && (
            <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900">
              {importSuccess}
            </div>
          )}
          {ocrError && (
            <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {ocrError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 border border-dashed border-slate-300 rounded-xl p-4 bg-slate-50 flex flex-col items-center justify-center min-h-[280px]">
              {invoicePreview ? (
                <img
                  src={invoicePreview}
                  alt="Uploaded supplier invoice preview"
                  referrerPolicy="no-referrer"
                  className="max-h-80 w-auto rounded-lg border border-slate-200 object-contain"
                />
              ) : (
                <div className="text-center space-y-2">
                  <FileText className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-xs font-medium text-slate-700">
                    Upload a JPG, PNG, or PDF invoice, or click &ldquo;Scan Sample Invoice&rdquo;.
                  </p>
                </div>
              )}
            </div>

            <div className="lg:col-span-8">
              {ocrLoading ? (
                <div className="space-y-3 py-8">
                  <div className="h-6 w-48 bg-slate-200/70 rounded animate-pulse" />
                  <div className="h-32 bg-slate-100 rounded-lg animate-pulse" />
                </div>
              ) : extractedInvoice ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                      <span className="text-slate-500">Supplier</span>
                      <p className="mt-0.5 font-semibold text-slate-900">
                        {extractedInvoice.supplierName || 'Not detected'}
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                      <span className="text-slate-500">Invoice # &amp; Date</span>
                      <p className="mt-0.5 font-mono-num font-semibold text-slate-900">
                        {extractedInvoice.invoiceNumber || '—'} · {extractedInvoice.invoiceDate || '—'}
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                      <span className="text-slate-500">Extracted Total</span>
                      <p className="mt-0.5 font-mono-num font-semibold text-[#064E3B]">
                        {extractedInvoice.currencySymbol || currency}
                        {extractedInvoice.grandTotal}
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    Verification notice: {extractedInvoice.confidenceNote}
                  </p>

                  <div className="overflow-x-auto border border-slate-200/80 rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3">Import</th>
                          <th className="py-2.5 px-3">Product Name</th>
                          <th className="py-2.5 px-3 text-right">Qty</th>
                          <th className="py-2.5 px-3">Unit</th>
                          <th className="py-2.5 px-3 text-right">Unit Cost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {extractedInvoice.items.map((item, idx) => (
                          <tr key={idx}>
                            <td className="py-2 px-3">
                              <input
                                type="checkbox"
                                checked={item.selected}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setExtractedInvoice((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          items: prev.items.map((it, i) =>
                                            i === idx ? { ...it, selected: checked } : it
                                          ),
                                        }
                                      : null
                                  );
                                }}
                              />
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                value={item.productName}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setExtractedInvoice((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          items: prev.items.map((it, i) =>
                                            i === idx ? { ...it, productName: val } : it
                                          ),
                                        }
                                      : null
                                  );
                                }}
                                className="w-full px-2 py-1 border border-slate-200 rounded bg-white text-xs focus:outline-none focus:border-[#064E3B]"
                              />
                            </td>
                            <td className="py-2 px-3 text-right">
                              <input
                                type="number"
                                min="0"
                                value={item.quantity}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  setExtractedInvoice((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          items: prev.items.map((it, i) =>
                                            i === idx ? { ...it, quantity: val } : it
                                          ),
                                        }
                                      : null
                                  );
                                }}
                                className="w-20 px-2 py-1 border border-slate-200 rounded bg-white text-right font-mono-num text-xs focus:outline-none focus:border-[#064E3B]"
                              />
                            </td>
                            <td className="py-2 px-3">{item.unit || 'units'}</td>
                            <td className="py-2 px-3 text-right font-mono-num">
                              {item.unitPrice}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setExtractedInvoice(null)}
                      className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                    >
                      Discard
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleConfirmInvoiceImport}
                      className="px-4 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] disabled:opacity-50 transition-colors"
                    >
                      {submitting ? 'Importing...' : 'Verify & Add Selected to Inventory'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="h-full flex items-center justify-center p-8 text-center border border-slate-200/80 rounded-xl">
                  <div className="max-w-sm">
                    <p className="text-sm font-semibold text-slate-900">
                      Human-in-the-loop Invoice Verification
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Gemini extracts supplier name, invoice date, quantities, and unit prices into an editable staging table. Nothing is written to stock until you review and approve.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Filter & Search Bar */}
          <div className="bg-white border border-slate-200/80 shadow-xs rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by product name, SKU, or supplier..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#064E3B]"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'all' ? 'All Categories' : cat}
                  </option>
                ))}
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'name' | 'quantity' | 'expiry')}
                aria-label="Sort inventory"
                className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#064E3B]"
              >
                <option value="name">Sort: Product Name</option>
                <option value="quantity">Sort: Stock Quantity (Low First)</option>
                <option value="expiry">Sort: Earliest Expiry</option>
              </select>
            </div>
          </div>

          {/* Inventory Table */}
          <div className="bg-white border border-slate-200/80 shadow-xs rounded-xl overflow-hidden">
            {filteredProducts.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-slate-900">No matching products</p>
                <p className="mt-1 text-xs text-slate-500">
                  Adjust your search/category filter or add a new product to the catalog.
                </p>
                <button
                  type="button"
                  onClick={() => openAddModal()}
                  className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] transition-colors"
                >
                  Add First Product
                </button>
              </div>
            ) : (
              <>
                {/* Mobile Card List */}
                <div className="md:hidden divide-y divide-slate-100">
                  {filteredProducts.map((p) => {
                    const isLow = p.currentStock <= p.minStockLevel;
                    const nextExp = earliestExpiryByProduct.get(p.id);
                    const daysExp = getDaysUntil(nextExp);
                    return (
                      <div key={`m-${p.id}`} className="p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedProductId(p.id)}
                            className="text-left min-w-0"
                          >
                            <p className="font-semibold text-sm text-slate-900">{p.name}</p>
                            <p className="text-xs font-mono-num text-slate-500">
                              {p.sku} · {p.category} · {p.supplier}
                            </p>
                          </button>
                          <span
                            className={`font-mono-num text-xs font-bold whitespace-nowrap ${
                              isLow ? 'text-rose-700' : 'text-[#064E3B]'
                            }`}
                          >
                            {p.currentStock} {p.unit}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num text-slate-600">
                          <span>
                            Sell {currency}{p.sellingPrice} · Cost {currency}{p.purchaseCost}
                          </span>
                          <span
                            className={
                              nextExp && daysExp !== null && daysExp <= snapshot.business.expiryCriticalDays
                                ? 'text-rose-700 font-semibold'
                                : nextExp && daysExp !== null && daysExp <= snapshot.business.expiryWarningDays
                                  ? 'text-amber-700 font-semibold'
                                  : 'text-slate-500'
                            }
                          >
                            {nextExp ? `Exp ${nextExp}` : 'No expiry'}
                          </span>
                        </div>
                        <div className="flex items-center justify-end gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setFormError(null);
                              setBNumber(`LOT-${new Date().toISOString().slice(5, 10).replace('-', '')}`);
                              setBatchModalProduct(p);
                            }}
                            className="px-2.5 py-1.5 text-xs font-medium text-[#064E3B] bg-slate-50 border border-slate-200 rounded-lg"
                          >
                            + Batch
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setConfirmDelete(p);
                            }}
                            className="px-2.5 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 rounded-lg"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="py-3 px-4">Product &amp; SKU</th>
                        <th className="py-3 px-4">Category · Supplier</th>
                        <th className="py-3 px-4 text-right">Cost / Price</th>
                        <th className="py-3 px-4 text-right">Stock</th>
                        <th className="py-3 px-4 text-right">Cost Value</th>
                        <th className="py-3 px-4">Next Expiry</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredProducts.map((p) => {
                        const isLow = p.currentStock <= p.minStockLevel;
                        const nextExp = earliestExpiryByProduct.get(p.id);
                        const daysExp = getDaysUntil(nextExp);
                        const invValue = p.currentStock * p.purchaseCost;

                        return (
                          <tr
                            key={p.id}
                            className="hover:bg-slate-50/70 transition-colors"
                          >
                            <td className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() => setSelectedProductId(p.id)}
                                className="text-left group"
                              >
                                <p className="font-semibold text-slate-900 group-hover:text-[#064E3B] group-hover:underline">
                                  {p.name}
                                </p>
                                <p className="text-xs font-mono-num text-slate-500">
                                  {p.sku}{p.barcode ? ` · ${p.barcode}` : ''}
                                </p>
                              </button>
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-600">
                              <span className="font-medium text-slate-800">{p.category}</span>
                              <span className="mx-1.5 text-slate-300">·</span>
                              <span>{p.supplier}</span>
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num text-xs">
                              <p className="font-semibold text-slate-900">
                                {currency}{p.sellingPrice}
                              </p>
                              <p className="text-slate-500">Cost {currency}{p.purchaseCost}</p>
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num">
                              <p className={`text-sm font-semibold ${isLow ? 'text-rose-700' : 'text-slate-900'}`}>
                                {p.currentStock} {p.unit}
                              </p>
                              <p className="text-xs text-slate-500">
                                {isLow ? `Low (Min ${p.minStockLevel})` : `Min ${p.minStockLevel}`}
                              </p>
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num text-xs font-semibold text-[#064E3B]">
                              {currency}{invValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                            </td>
                            <td className="py-3 px-4 font-mono-num text-xs">
                              {nextExp ? (
                                <span
                                  className={
                                    daysExp !== null && daysExp < 0
                                      ? 'font-semibold text-rose-700'
                                      : daysExp !== null && daysExp <= snapshot.business.expiryCriticalDays
                                        ? 'font-semibold text-rose-600'
                                        : daysExp !== null && daysExp <= snapshot.business.expiryWarningDays
                                          ? 'font-semibold text-amber-700'
                                          : 'text-slate-600'
                                  }
                                >
                                  {nextExp}
                                </span>
                              ) : (
                                <span className="text-slate-400">No expiry</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFormError(null);
                                    setBNumber(`LOT-${new Date().toISOString().slice(5, 10).replace('-', '')}`);
                                    setBatchModalProduct(p);
                                  }}
                                  title="Add Stock Batch"
                                  className="px-2.5 py-1 text-xs font-medium text-[#064E3B] hover:bg-emerald-50 rounded-md transition-colors"
                                >
                                  + Batch
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(p)}
                                  title="Edit product"
                                  className="p-1.5 text-slate-500 hover:text-[#064E3B] hover:bg-emerald-50 rounded-md transition-colors"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteError(null);
                                    setConfirmDelete(p);
                                  }}
                                  title="Delete product"
                                  className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-md transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </>
      )}

      {/* Product Detail Drawer */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white h-full border-l border-slate-200 flex flex-col shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <p className="text-xs font-mono-num text-slate-500">{selectedProduct.sku}</p>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {selectedProduct.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProductId(null)}
                className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 flex-1 overflow-y-auto space-y-5">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <span className="text-slate-500">Category</span>
                  <p className="mt-0.5 font-semibold text-slate-900">{selectedProduct.category}</p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <span className="text-slate-500">Supplier</span>
                  <p className="mt-0.5 font-semibold text-slate-900">{selectedProduct.supplier}</p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <span className="text-slate-500">Purchase Cost / Selling Price</span>
                  <p className="mt-0.5 font-mono-num font-semibold text-slate-900">
                    {currency}{selectedProduct.purchaseCost} / {currency}{selectedProduct.sellingPrice}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <span className="text-slate-500">Current Stock / Min Level</span>
                  <p className="mt-0.5 font-mono-num font-semibold text-slate-900">
                    {selectedProduct.currentStock} / {selectedProduct.minStockLevel} {selectedProduct.unit}
                  </p>
                </div>
              </div>

              {selectedProduct.description && (
                <div>
                  <h3 className="text-xs font-semibold text-slate-500">Description</h3>
                  <p className="mt-1 text-sm text-slate-700">{selectedProduct.description}</p>
                </div>
              )}
              {selectedProduct.storageInfo && (
                <div>
                  <h3 className="text-xs font-semibold text-slate-500">Storage Guidance</h3>
                  <p className="mt-1 text-sm text-slate-700">{selectedProduct.storageInfo}</p>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                    <Layers className="w-4 h-4 text-[#064E3B]" />
                    Stock Batches (FEFO Order)
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setBNumber(`LOT-${new Date().toISOString().slice(5, 10).replace('-', '')}`);
                      setBatchModalProduct(selectedProduct);
                    }}
                    className="text-xs font-semibold text-[#064E3B] hover:underline"
                  >
                    + Add Batch
                  </button>
                </div>
                <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-lg">
                  {productBatches.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">No batches logged for this product.</p>
                  ) : (
                    productBatches.map((b) => (
                      <div key={b.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <p className="font-mono-num font-semibold text-slate-900">
                            {b.batchNumber} · {b.status.toUpperCase()}
                          </p>
                          <p className="text-slate-500">
                            Purchased {b.purchaseDate} · {b.expiryDate ? `Exp ${b.expiryDate}` : 'No expiry'}
                          </p>
                          {b.notes && <p className="text-slate-600 mt-0.5">{b.notes}</p>}
                        </div>
                        <span className="font-mono-num font-semibold text-[#064E3B] whitespace-nowrap">
                          {b.quantity} {selectedProduct.unit}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {showProductModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {editingProduct ? 'Edit Product' : 'Add New Product'}
              </h2>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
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

            <form onSubmit={handleSaveProduct} className="space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Product Name</label>
                  <input
                    required
                    value={pName}
                    onChange={(e) => setPName(e.target.value)}
                    placeholder="e.g. Organic Honey (500g)"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">SKU / Code</label>
                  <input
                    required
                    value={pSku}
                    onChange={(e) => setPSku(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Barcode (EAN-13 / UPC)
                  </label>
                  <input
                    value={pBarcode}
                    onChange={(e) => setPBarcode(e.target.value)}
                    placeholder="e.g. 8901425001011"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Category</label>
                  <input
                    required
                    value={pCategory}
                    onChange={(e) => setPCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Supplier</label>
                  <input
                    required
                    list="taaza-suppliers-list"
                    value={pSupplier}
                    onChange={(e) => setPSupplier(e.target.value)}
                    placeholder="Select or enter supplier name"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                  />
                  <datalist id="taaza-suppliers-list">
                    {(snapshot.suppliers || []).map((s) => (
                      <option key={s.id} value={s.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Purchase Cost ({currency})
                  </label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0"
                    value={pCost}
                    onChange={(e) => setPCost(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Selling Price ({currency})
                  </label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0"
                    value={pPrice}
                    onChange={(e) => setPPrice(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                  />
                </div>
                {!editingProduct && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Opening Stock</label>
                    <input
                      required
                      type="number"
                      min="0"
                      value={pStock}
                      onChange={(e) => setPStock(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Minimum Stock Alert</label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={pMinStock}
                    onChange={(e) => setPMinStock(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Unit</label>
                  <input
                    required
                    value={pUnit}
                    onChange={(e) => setPUnit(e.target.value)}
                    placeholder="packs, bottles, kg..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Storage Guidance</label>
                  <input
                    value={pStorage}
                    onChange={(e) => setPStorage(e.target.value)}
                    placeholder="e.g. Chiller 2-4°C"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={pDesc}
                  onChange={(e) => setPDesc(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
                />
              </div>

              {!editingProduct && Number(pStock) > 0 && (
                <div className="pt-3 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Initial Batch #</label>
                    <input
                      value={pBatchNo}
                      onChange={(e) => setPBatchNo(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Purchase Date</label>
                    <input
                      type="date"
                      value={pPurchaseDate}
                      onChange={(e) => setPPurchaseDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Expiry Date (optional)</label>
                    <input
                      type="date"
                      value={pExpiryDate}
                      onChange={(e) => setPExpiryDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B]"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowProductModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] disabled:opacity-50 transition-colors"
                >
                  {submitting ? 'Saving...' : editingProduct ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Batch Modal */}
      {batchModalProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-base font-bold text-slate-900">
                Add Stock Batch · {batchModalProduct.name}
              </h2>
              <button
                type="button"
                onClick={() => setBatchModalProduct(null)}
                className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {formError && (
              <div className="mb-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {formError}
              </div>
            )}
            <form onSubmit={handleSaveBatch} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Batch Number</label>
                <input
                  required
                  value={bNumber}
                  onChange={(e) => setBNumber(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Quantity ({batchModalProduct.unit})
                </label>
                <input
                  required
                  type="number"
                  min="1"
                  value={bQty}
                  onChange={(e) => setBQty(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Purchase Date</label>
                  <input
                    required
                    type="date"
                    value={bPurchaseDate}
                    onChange={(e) => setBPurchaseDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Expiry Date</label>
                  <input
                    type="date"
                    value={bExpiryDate}
                    onChange={(e) => setBExpiryDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Inspection / Storage Notes</label>
                <input
                  value={bNotes}
                  onChange={(e) => setBNotes(e.target.value)}
                  placeholder="Optional receiving notes"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#064E3B]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBatchModalProduct(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] transition-colors"
                >
                  {submitting ? 'Adding...' : 'Add Batch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6 shadow-2xl">
            <h2 className="font-display text-base font-bold text-slate-900">
              Delete {confirmDelete.name}?
            </h2>
            <p className="mt-2 text-xs text-slate-600">
              This will permanently remove the product and its associated stock batches from your active catalog. Past sales invoices remain preserved.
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
                    await onDeleteProduct(confirmDelete.id);
                    if (selectedProductId === confirmDelete.id) setSelectedProductId(null);
                    setConfirmDelete(null);
                  } catch (err) {
                    setDeleteError(err instanceof Error ? err.message : 'Unable to delete product.');
                  } finally {
                    setDeleting(false);
                  }
                }}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-50 transition-colors"
              >
                {deleting ? 'Deleting...' : 'Delete Product'}
              </button>
            </div>
          </div>
        </div>
      )}
      <BarcodeScannerModal
        open={scannerOpen}
        mode="inventory"
        currency={currency}
        products={snapshot.products}
        onClose={() => setScannerOpen(false)}
        onAddBatchForProduct={(prod) => {
          setFormError(null);
          setBNumber(`LOT-${new Date().toISOString().slice(5, 10).replace('-', '')}`);
          setBatchModalProduct(prod);
        }}
        onEditProduct={(prod) => openEditModal(prod)}
        onCreateNewFromBarcode={(barcode) => openAddModal(barcode)}
      />
      <ProductVisionModal
        open={visionOpen}
        currency={currency}
        products={snapshot.products}
        suppliers={(snapshot.suppliers || []).map((s) => s.name)}
        onClose={() => setVisionOpen(false)}
        onSaveNewProduct={onAddProduct}
        onAddBatchToExisting={onAddBatch}
      />
    </div>
  );
};
