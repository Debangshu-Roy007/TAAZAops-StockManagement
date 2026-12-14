import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Keyboard,
  PackagePlus,
  ScanBarcode,
  ShoppingCart,
  X,
} from 'lucide-react';
import type { Product } from '../types/taaza';

interface BarcodeScannerModalProps {
  open: boolean;
  mode: 'inventory' | 'sales';
  currency: string;
  products: Product[];
  onClose: () => void;
  onSelectForSale?: (product: Product, quantity: number) => void;
  onAddBatchForProduct?: (product: Product) => void;
  onEditProduct?: (product: Product) => void;
  onCreateNewFromBarcode?: (barcode: string) => void;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  open,
  mode,
  currency,
  products,
  onClose,
  onSelectForSale,
  onAddBatchForProduct,
  onEditProduct,
  onCreateNewFromBarcode,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [scannedCode, setScannedCode] = useState<string | null>(null);
  const [saleQty, setSaleQty] = useState('1');

  const barcodeDetectorSupported =
    typeof window !== 'undefined' && typeof window.BarcodeDetector === 'function';
  const cameraSupported =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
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
      setScannedCode(null);
      setManualCode('');
      setCameraError(null);
      setSaleQty('1');
    }
    return () => {
      stopCamera();
    };
  }, [open, stopCamera]);

  const startCameraScan = async () => {
    setCameraError(null);
    if (!cameraSupported) {
      setCameraError(
        'Camera capture API is unavailable in this browser or context. Enter the barcode manually below.'
      );
      return;
    }
    if (!barcodeDetectorSupported) {
      setCameraError(
        'This browser does not support native BarcodeDetector live decoding. Use manual barcode entry below.'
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

      // Attach stream once video element mounts
      requestAnimationFrame(async () => {
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});

        const DetectorCtor = window.BarcodeDetector!;
        const detector = new DetectorCtor({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'],
        });

        scanTimerRef.current = window.setInterval(async () => {
          const video = videoRef.current;
          if (!video || video.readyState < 2) return;
          try {
            const barcodes = await detector.detect(video);
            const first = barcodes.find((b) => b.rawValue && b.rawValue.trim().length > 0);
            if (first?.rawValue) {
              const code = first.rawValue.trim();
              setScannedCode(code);
              setManualCode(code);
              stopCamera();
            }
          } catch {
            // Frame decode skipped; keep scanning
          }
        }, 350);
      });
    } catch (err) {
      stopCamera();
      setCameraError(
        err instanceof Error
          ? `Camera access denied or unavailable (${err.message}). Enter the barcode manually below.`
          : 'Unable to access camera. Enter the barcode manually below.'
      );
    }
  };

  if (!open) return null;

  const activeQuery = (scannedCode ?? '').trim();
  const matchedProduct = activeQuery
    ? products.find(
        (p) =>
          (p.barcode && p.barcode.trim().toLowerCase() === activeQuery.toLowerCase()) ||
          p.sku.trim().toLowerCase() === activeQuery.toLowerCase()
      )
    : undefined;

  const handleManualLookup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    setScannedCode(manualCode.trim());
  };

  const sampleBarcodes = products
    .filter((p) => Boolean(p.barcode))
    .slice(0, 3)
    .map((p) => ({ name: p.name.split(' ').slice(0, 2).join(' '), code: p.barcode! }));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
      <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-[#064E3B] flex items-center justify-center">
              <ScanBarcode className="w-4 h-4" />
            </div>
            <h2 className="font-display text-base font-bold text-slate-900">
              {mode === 'sales' ? 'Scan Barcode to Add to Bill' : 'Barcode Scanner & Catalog Lookup'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Camera Preview Area */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
            {cameraActive ? (
              <div className="relative">
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  className="w-full h-56 object-cover bg-slate-950"
                />
                <div className="p-3 flex items-center justify-between bg-white border-t border-slate-200 text-xs">
                  <span className="text-emerald-700 font-medium">
                    Point camera steady at EAN/UPC/Code-128 barcode...
                  </span>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-rose-700 border border-rose-200 rounded-md hover:bg-rose-50 transition-colors"
                  >
                    <CameraOff className="w-3.5 h-3.5" />
                    Stop Camera
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-5 text-center space-y-2.5">
                <Camera className="w-7 h-7 text-[#064E3B] mx-auto" />
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    Device Camera Barcode Detection
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {barcodeDetectorSupported && cameraSupported
                      ? 'Camera and native BarcodeDetector are available in this browser.'
                      : 'Live camera barcode detection is limited in this browser/session; manual entry below works in all environments.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={startCameraScan}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] transition-colors shadow-xs"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Start Camera Scan
                </button>
              </div>
            )}
          </div>

          {cameraError && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              {cameraError}
            </div>
          )}

          {/* Manual Entry Fallback */}
          <form onSubmit={handleManualLookup} className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Keyboard className="w-3.5 h-3.5 text-slate-500" />
              Manual Barcode or SKU Entry
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Enter EAN-13, UPC, or SKU (e.g. 8901425001011)"
                className="flex-1 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B] focus:ring-2 focus:ring-[#064E3B]/10"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-[#064E3B] bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap transition-colors"
              >
                Lookup Code
              </button>
            </div>
            {sampleBarcodes.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-slate-500">
                <span>Quick test:</span>
                {sampleBarcodes.map((sample) => (
                  <button
                    key={sample.code}
                    type="button"
                    onClick={() => {
                      setManualCode(sample.code);
                      setScannedCode(sample.code);
                    }}
                    className="px-2 py-0.5 font-mono-num text-[#064E3B] bg-slate-50 border border-slate-200 rounded hover:bg-emerald-50 hover:border-emerald-200 transition-colors"
                  >
                    {sample.name} ({sample.code})
                  </button>
                ))}
              </div>
            )}
          </form>

          {/* Lookup Result Panel */}
          {activeQuery && (
            <div className="pt-3 border-t border-slate-200">
              {matchedProduct ? (
                <div className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Matched Existing Product
                      </p>
                      <h3 className="mt-1 font-display text-base font-bold text-slate-900">
                        {matchedProduct.name}
                      </h3>
                      <p className="text-xs font-mono-num text-slate-600 mt-0.5">
                        SKU {matchedProduct.sku} · Barcode {matchedProduct.barcode || '—'}
                      </p>
                    </div>
                    <div className="text-right font-mono-num">
                      <p className="text-sm font-bold text-[#064E3B]">
                        {currency}{matchedProduct.sellingPrice}
                      </p>
                      <p className="text-xs text-slate-600">
                        Stock: {matchedProduct.currentStock} {matchedProduct.unit}
                      </p>
                    </div>
                  </div>

                  {mode === 'sales' && onSelectForSale && (
                    <div className="flex items-center gap-2 pt-2 border-t border-emerald-200/70">
                      <input
                        type="number"
                        min="1"
                        value={saleQty}
                        onChange={(e) => setSaleQty(e.target.value)}
                        aria-label="Sale quantity"
                        className="w-20 px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:border-[#064E3B]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const qty = Math.max(1, Number(saleQty) || 1);
                          onSelectForSale(matchedProduct, qty);
                          onClose();
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] transition-colors"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        Add {saleQty || 1} {matchedProduct.unit} to Bill
                      </button>
                    </div>
                  )}

                  {mode === 'inventory' && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-emerald-200/70">
                      {onAddBatchForProduct && (
                        <button
                          type="button"
                          onClick={() => {
                            onAddBatchForProduct(matchedProduct);
                            onClose();
                          }}
                          className="px-3.5 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] transition-colors"
                        >
                          + Add Restock Batch
                        </button>
                      )}
                      {onEditProduct && (
                        <button
                          type="button"
                          onClick={() => {
                            onEditProduct(matchedProduct);
                            onClose();
                          }}
                          className="px-3.5 py-2 text-xs font-medium text-[#064E3B] bg-white border border-slate-200 rounded-lg hover:bg-emerald-50 transition-colors"
                        >
                          Review / Edit Product Details
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
                  <div>
                    <p className="text-xs font-semibold text-amber-800">Unrecognized Barcode</p>
                    <p className="text-sm font-bold font-mono-num text-slate-900 mt-0.5">
                      {activeQuery}
                    </p>
                    <p className="text-xs text-slate-600 mt-1">
                      No product in this shop matches this barcode. Review and complete the new product details before saving to the catalog.
                    </p>
                  </div>
                  {onCreateNewFromBarcode && (
                    <button
                      type="button"
                      onClick={() => {
                        onCreateNewFromBarcode(activeQuery);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#064E3B] rounded-lg hover:bg-[#065F46] transition-colors"
                    >
                      <PackagePlus className="w-3.5 h-3.5" />
                      Review &amp; Create New Product
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
