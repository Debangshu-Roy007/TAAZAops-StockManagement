import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Image as ImageIcon,
  ShieldAlert,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type { Product } from '../types/taaza';

interface ProductVisionModalProps {
  open: boolean;
  currency: string;
  products: Product[];
  suppliers: string[];
  onClose: () => void;
  onSaveNewProduct: (
    product: Omit<Product, 'id' | 'businessId' | 'createdAt' | 'updatedAt' | 'isDemo'>,
    initialBatch?: {
      batchNumber: string;
      purchaseDate: string;
      expiryDate?: string;
      notes?: string;
    }
  ) => Promise<void>;
  onAddBatchToExisting: (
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

interface VisionScanResult {
  productName: string;
  brand: string;
  category: string;
  packageSizeOrQty: string;
  unit: string;
  batchNumber: string;
  manufacturingDate: string;
  expiryDate: string;
  barcode: string;
  damageObserved: boolean;
  damageWarning: string;
  uncertainFields: string[];
  confidenceNote: string;
}

const SAMPLE_PRODUCT_URL = '/src/assets/images/sample_product_label_1797273544118.jpg';

export const ProductVisionModal: React.FC<ProductVisionModalProps> = ({
  open,
  currency,
  products,
  suppliers,
  onClose,
  onSaveNewProduct,
  onAddBatchToExisting,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<VisionScanResult | null>(null);

  // Editable review form state
  const [saveMode, setSaveMode] = useState<'new' | 'batch'>('new');
  const [matchedProductId, setMatchedProductId] = useState('');
  const [productName, setProductName] = useState('');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState('Groceries');
  const [packageSize, setPackageSize] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [supplier, setSupplier] = useState('');
  const [purchaseCost, setPurchaseCost] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [stockQty, setStockQty] = useState('12');
  const [unit, setUnit] = useState('packs');
  const [batchNumber, setBatchNumber] = useState('');
  const [mfgDate, setMfgDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [damageInspectedAck, setDamageInspectedAck] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const cameraSupported =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setPreviewUrl(null);
      setScanResult(null);
      setScanError(null);
      setCameraError(null);
      setSaveError(null);
      setDamageInspectedAck(false);
    }
    return () => stopCamera();
  }, [open, stopCamera]);

  const populateEditableForm = (data: VisionScanResult) => {
    const cleanName = data.productName?.trim() || '';
    const sizeText = data.packageSizeOrQty?.trim() || '';
    const displayName =
      cleanName && sizeText && !cleanName.toLowerCase().includes(sizeText.toLowerCase())
        ? `${cleanName} (${sizeText})`
        : cleanName;

    setProductName(displayName);
    setBrand(data.brand || '');
    setCategory(data.category || 'Groceries');
    setPackageSize(sizeText);
    setUnit(data.unit || 'packs');
    setBatchNumber(data.batchNumber || `LOT-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}`);
    setMfgDate(/^\d{4}-\d{2}-\d{2}$/.test(data.manufacturingDate || '') ? data.manufacturingDate : '');
    setExpiryDate(/^\d{4}-\d{2}-\d{2}$/.test(data.expiryDate || '') ? data.expiryDate : '');
    setBarcode(data.barcode || '');
    setSku(`TZ-VIS-${Math.floor(100 + Math.random() * 900)}`);
    setSupplier(suppliers[0] || '');
    setPurchaseCost('');
    setSellingPrice('');
    setStockQty('12');
    setDamageInspectedAck(false);
    setSaveError(null);

    // Check if scanned product matches an existing catalog item
    const normName = cleanName.toLowerCase();
    const matched = products.find(
      (p) =>
        (data.barcode && p.barcode && p.barcode.trim() === data.barcode.trim()) ||
        (normName.length >= 4 &&
          (p.name.toLowerCase().includes(normName.slice(0, 12)) ||
            normName.includes(p.name.toLowerCase().split(' ').slice(0, 2).join(' '))))
    );

    if (matched) {
      setMatchedProductId(matched.id);
      setSaveMode('batch');
      setPurchaseCost(String(matched.purchaseCost));
      setSellingPrice(String(matched.sellingPrice));
      setSupplier(matched.supplier);
      setUnit(matched.unit);
    } else {
      setMatchedProductId('');
      setSaveMode('new');
    }
  };

  const runVisionScan = async (dataUrl: string, mimeType: string) => {
    setAnalyzing(true);
    setScanError(null);
    setSaveError(null);
    try {
      const res = await fetch('/api/ai/scan-product', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: dataUrl, mimeType }),
      });
      const rawText = await res.text();
      let data: Partial<VisionScanResult> & { error?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        throw new Error(data.error || `Gemini Vision scan returned HTTP ${res.status}.`);
      }
      const typed = data as VisionScanResult;
      setScanResult(typed);
      populateEditableForm(typed);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Unable to analyze product photo.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setScanError('Unsupported image format. Please select a JPG, PNG, or WEBP photo.');
      return;
    }
    if (file.size > 7 * 1024 * 1024) {
      setScanError('Image file is larger than 7 MB. Please choose a smaller photo.');
      return;
    }
    stopCamera();
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      setPreviewUrl(result);
      void runVisionScan(result, file.type);
    };
    reader.readAsDataURL(file);
  };

  const handleScanSample = async () => {
    stopCamera();
    setPreviewUrl(SAMPLE_PRODUCT_URL);
    setAnalyzing(true);
    setScanError(null);
    try {
      const resp = await fetch(SAMPLE_PRODUCT_URL);
      const blob = await resp.blob();
      const reader = new FileReader();
      reader.onloadend = () => {
        void runVisionScan(String(reader.result || ''), 'image/jpeg');
      };
      reader.readAsDataURL(blob);
    } catch {
      setAnalyzing(false);
      setScanError('Unable to load sample product image.');
    }
  };

  const startCamera = async () => {
    setCameraError(null);
    if (!cameraSupported) {
      setCameraError(
        'Device camera API is unavailable in this browser or context. Upload a product photo instead.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(async () => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      });
    } catch (err) {
      stopCamera();
      setCameraError(
        err instanceof Error
          ? `Camera permission denied or unavailable (${err.message}). Upload a product photo instead.`
          : 'Unable to access camera. Upload a product photo instead.'
      );
    }
  };

  const captureCameraFrame = () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) {
      setCameraError('Camera stream is not ready yet. Wait a moment and try again.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 960;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    stopCamera();
    setPreviewUrl(dataUrl);
    void runVisionScan(dataUrl, 'image/jpeg');
  };

  const handleSaveReviewed = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);

    if (scanResult?.damageObserved && !damageInspectedAck) {
      setSaveError(
        'Packaging wear or damage was flagged. Confirm physical human inspection before saving.'
      );
      return;
    }

    const qty = Number(stockQty);
    if (Number.isNaN(qty) || qty <= 0) {
      setSaveError('Quantity must be greater than zero.');
      return;
    }

    setSaving(true);
    try {
      const purchaseDate = mfgDate || new Date().toISOString().slice(0, 10);
      const batchNoteParts = [
        brand ? `Brand: ${brand}` : '',
        packageSize ? `Size: ${packageSize}` : '',
        mfgDate ? `MFG: ${mfgDate}` : '',
        scanResult?.damageObserved ? 'Human physical inspection confirmed' : '',
      ].filter(Boolean);

      if (saveMode === 'batch' && matchedProductId) {
        await onAddBatchToExisting(matchedProductId, {
          batchNumber: batchNumber.trim() || `VIS-${Date.now().toString().slice(-4)}`,
          quantity: qty,
          purchaseDate,
          expiryDate: expiryDate || undefined,
          notes: batchNoteParts.join(' · ') || 'Added via Gemini Vision scan',
        });
      } else {
        const cost = Number(purchaseCost);
        const price = Number(sellingPrice);
        if (!productName.trim() || !sku.trim() || !supplier.trim()) {
          setSaveError('Product name, SKU, and supplier are required.');
          setSaving(false);
          return;
        }
        if (Number.isNaN(cost) || cost < 0 || Number.isNaN(price) || price < 0) {
          setSaveError('Enter valid non-negative purchase cost and selling price.');
          setSaving(false);
          return;
        }

        await onSaveNewProduct(
          {
            name: productName.trim(),
            sku: sku.trim(),
            barcode: barcode.trim() || undefined,
            category: category.trim() || 'Groceries',
            supplier: supplier.trim(),
            purchaseCost: cost,
            sellingPrice: price,
            currentStock: qty,
            minStockLevel: 10,
            unit: unit.trim() || 'packs',
            description: [brand ? `Brand: ${brand}` : '', packageSize ? `Package: ${packageSize}` : '']
              .filter(Boolean)
              .join(' · ') || undefined,
            storageInfo: undefined,
          },
          {
            batchNumber: batchNumber.trim() || `VIS-${Date.now().toString().slice(-4)}`,
            purchaseDate,
            expiryDate: expiryDate || undefined,
            notes: batchNoteParts.join(' · ') || 'Onboarded via Gemini Vision scan',
          }
        );
      }
      onClose();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save scanned product.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
      <div className="bg-white rounded-2xl border border-slate-200 max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-[#064E3B] flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-[#059669]" />
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Gemini Vision Product &amp; Label Scanner
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product vision scanner"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Capture / Upload Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600 max-w-xl">
              Capture or upload a packaged product photo. Gemini extracts readable name, brand, category, weight, manufacturing &amp; expiry dates, and flags any physical packaging wear for human inspection.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleScanSample}
                disabled={analyzing}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#064E3B] bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap transition-colors"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                Scan Sample Tea Packet
              </button>
              <button
                type="button"
                onClick={cameraActive ? stopCamera : startCamera}
                disabled={analyzing}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap transition-colors"
              >
                {cameraActive ? <CameraOff className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
                {cameraActive ? 'Close Camera' : 'Use Camera'}
              </button>
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] cursor-pointer whitespace-nowrap shadow-xs transition-colors">
                <Upload className="w-3.5 h-3.5" />
                Upload Photo
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {cameraError && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              {cameraError}
            </div>
          )}
          {scanError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {scanError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Camera or Image Preview */}
            <div className="lg:col-span-5">
              <div className="border border-slate-200 rounded-xl bg-slate-50 overflow-hidden min-h-[260px] flex flex-col justify-center">
                {cameraActive ? (
                  <div>
                    <video
                      ref={videoRef}
                      muted
                      playsInline
                      className="w-full h-64 object-cover bg-slate-950"
                    />
                    <div className="p-3 bg-white border-t border-slate-200 flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-600">Hold label clearly in frame</span>
                      <button
                        type="button"
                        onClick={captureCameraFrame}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] transition-colors"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        Capture &amp; Analyze
                      </button>
                    </div>
                  </div>
                ) : previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Captured grocery product packaging"
                    referrerPolicy="no-referrer"
                    className="w-full max-h-80 object-contain p-3"
                  />
                ) : (
                  <div className="p-6 text-center space-y-2">
                    <ImageIcon className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-xs font-semibold text-slate-900">
                      No product image selected
                    </p>
                    <p className="text-xs text-slate-500">
                      Upload a photo, capture from camera, or click &ldquo;Scan Sample Tea Packet&rdquo;.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Right: Extracted & Editable Form */}
            <div className="lg:col-span-7">
              {analyzing ? (
                <div className="space-y-3 py-8">
                  <div className="h-6 w-52 bg-slate-200/70 rounded animate-pulse" />
                  <div className="h-44 bg-slate-100 rounded-xl animate-pulse" />
                </div>
              ) : scanResult ? (
                <form onSubmit={handleSaveReviewed} className="space-y-4 text-sm">
                  {/* Uncertainty / Readability Warning */}
                  {(scanResult.uncertainFields?.length > 0 || scanResult.confidenceNote) && (
                    <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
                      <p className="font-semibold flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        Review &amp; Uncertainty Notice
                      </p>
                      <p>{scanResult.confidenceNote}</p>
                      {scanResult.uncertainFields?.length > 0 && (
                        <p className="font-mono-num text-[11px] text-amber-900">
                          Unreadable / verify manually: {scanResult.uncertainFields.join(', ')}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Damage Inspection Warning */}
                  {scanResult.damageObserved ? (
                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-2">
                      <p className="font-semibold flex items-center gap-1.5">
                        <ShieldAlert className="w-4 h-4 text-rose-700 shrink-0" />
                        Packaging Damage Warning (Human Inspection Required)
                      </p>
                      <p>{scanResult.damageWarning}</p>
                      <label className="flex items-start gap-2 font-medium cursor-pointer pt-1">
                        <input
                          type="checkbox"
                          checked={damageInspectedAck}
                          onChange={(e) => setDamageInspectedAck(e.target.checked)}
                          className="mt-0.5 accent-[#064E3B]"
                        />
                        <span>
                          I have physically inspected the seal and packaging condition and verified it is fit to log.
                        </span>
                      </label>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>
                        No obvious external packaging damage detected in photo; always verify physical seal before shelf display.
                      </span>
                    </div>
                  )}

                  {saveError && (
                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                      {saveError}
                    </div>
                  )}

                  {/* Existing Match Selector */}
                  {matchedProductId && (
                    <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200/70 rounded-lg text-xs">
                      <button
                        type="button"
                        onClick={() => setSaveMode('batch')}
                        className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                          saveMode === 'batch'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Add Batch to Matched Product
                      </button>
                      <button
                        type="button"
                        onClick={() => setSaveMode('new')}
                        className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                          saveMode === 'new'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Create New Product Entry
                      </button>
                    </div>
                  )}

                  {saveMode === 'batch' && matchedProductId && (
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Matched Catalog Product
                      </label>
                      <select
                        value={matchedProductId}
                        onChange={(e) => setMatchedProductId(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white text-xs font-semibold focus:outline-none focus:border-[#064E3B]"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.sku})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {saveMode === 'new' && (
                      <>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Product Name *</label>
                          <input
                            required
                            value={productName}
                            onChange={(e) => setProductName(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-[#064E3B]"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Brand</label>
                          <input
                            value={brand}
                            onChange={(e) => setBrand(e.target.value)}
                            placeholder="Optional brand"
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-[#064E3B]"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Category *</label>
                          <input
                            required
                            value={category}
                            onChange={(e) => setCategory(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-[#064E3B]"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Package Size</label>
                          <input
                            value={packageSize}
                            onChange={(e) => setPackageSize(e.target.value)}
                            placeholder="e.g. 500g, 1L"
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-[#064E3B]"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">SKU *</label>
                          <input
                            required
                            value={sku}
                            onChange={(e) => setSku(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num text-sm focus:outline-none focus:border-[#064E3B]"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Barcode</label>
                          <input
                            value={barcode}
                            onChange={(e) => setBarcode(e.target.value)}
                            placeholder="If visible on pack"
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num text-sm focus:outline-none focus:border-[#064E3B]"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-600 mb-1">Supplier *</label>
                          <input
                            required
                            list="vision-suppliers-list"
                            value={supplier}
                            onChange={(e) => setSupplier(e.target.value)}
                            placeholder="Supplier name"
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-[#064E3B]"
                          />
                          <datalist id="vision-suppliers-list">
                            {suppliers.map((s) => (
                              <option key={s} value={s} />
                            ))}
                          </datalist>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block font-medium text-slate-600 mb-1">
                              Cost ({currency}) *
                            </label>
                            <input
                              required
                              type="number"
                              min="0"
                              step="0.01"
                              value={purchaseCost}
                              onChange={(e) => setPurchaseCost(e.target.value)}
                              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num text-sm focus:outline-none focus:border-[#064E3B]"
                            />
                          </div>
                          <div>
                            <label className="block font-medium text-slate-600 mb-1">
                              Price ({currency}) *
                            </label>
                            <input
                              required
                              type="number"
                              min="0"
                              step="0.01"
                              value={sellingPrice}
                              onChange={(e) => setSellingPrice(e.target.value)}
                              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num text-sm focus:outline-none focus:border-[#064E3B]"
                            />
                          </div>
                        </div>
                      </>
                    )}

                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Batch Number *</label>
                      <input
                        required
                        value={batchNumber}
                        onChange={(e) => setBatchNumber(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num text-sm focus:outline-none focus:border-[#064E3B]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Quantity *</label>
                        <input
                          required
                          type="number"
                          min="1"
                          value={stockQty}
                          onChange={(e) => setStockQty(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num text-sm focus:outline-none focus:border-[#064E3B]"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Unit</label>
                        <input
                          value={unit}
                          onChange={(e) => setUnit(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-[#064E3B]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">
                        Manufacturing Date (when readable)
                      </label>
                      <input
                        type="date"
                        value={mfgDate}
                        onChange={(e) => setMfgDate(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num text-sm focus:outline-none focus:border-[#064E3B]"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">
                        Expiry Date (when readable)
                      </label>
                      <input
                        type="date"
                        value={expiryDate}
                        onChange={(e) => setExpiryDate(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-num text-sm focus:outline-none focus:border-[#064E3B]"
                      />
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-4 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] disabled:opacity-50 transition-colors"
                    >
                      {saving
                        ? 'Saving...'
                        : saveMode === 'batch'
                          ? 'Confirm & Add Batch'
                          : 'Confirm & Save Product'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="h-full min-h-[260px] flex items-center justify-center p-6 text-center border border-slate-200/80 rounded-xl">
                  <div className="max-w-sm space-y-1.5">
                    <p className="text-sm font-semibold text-slate-900">
                      Editable Review Before Saving
                    </p>
                    <p className="text-xs text-slate-500">
                      After scanning a product image, extracted brand, weight, manufacturing/expiry dates, and packaging condition warnings appear here for verification.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
