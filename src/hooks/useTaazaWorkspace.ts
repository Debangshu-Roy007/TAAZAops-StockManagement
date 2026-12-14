import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signInWithGoogle, signOutAccount, testConnection } from '../lib/firebase';
import { createDemoWorkspace, createSecondaryDemoShop } from '../lib/demoData';
import {
  allocateFefoBatches,
  deriveLiveNotifications,
  generateSmartComboRecommendations,
} from '../lib/analytics';
import {
  addBatchToFirestore,
  clearBusinessSubcollections,
  createNewShopBusiness,
  createProductWithOptionalBatch,
  createSupplierInFirestore,
  deleteProductFromFirestore,
  deleteSupplierFromFirestore,
  ensureUserAndBusiness,
  listUserBusinesses,
  loadBusinessSnapshot,
  recordDamageInFirestore,
  recordSaleTransactionInFirestore,
  saveComboToFirestore,
  saveNotificationStateInFirestore,
  seedDemoIntoBusiness,
  switchActiveBusinessInFirestore,
  updateBusinessSettingsInFirestore,
  updateProductInFirestore,
  updateSupplierInFirestore,
} from '../lib/firestoreRepo';
import type {
  BusinessSettings,
  ComboOffer,
  DamageRecord,
  NotificationItem,
  NotificationStatus,
  PaymentMethod,
  Product,
  Sale,
  SaleItem,
  ShopSummary,
  StockBatch,
  StockMovement,
  Supplier,
  WorkspaceSnapshot,
} from '../types/taaza';

const DEMO_SHOPS_STORAGE_KEY = 'taazaops_demo_shops_v2';
const LEGACY_DEMO_KEY = 'taazaops_demo_workspace_v1';
const NOTIF_STATE_STORAGE_KEY = 'taazaops_notif_states_v1';

interface LocalDemoStore {
  activeShopId: string;
  shops: Record<string, WorkspaceSnapshot>;
}

interface StoredNotifState {
  read: boolean;
  status: NotificationStatus;
  acknowledgedAt?: string;
  resolvedAt?: string;
}

function buildDefaultDemoStore(): LocalDemoStore {
  const main = createDemoWorkspace();
  const kiosk = createSecondaryDemoShop();
  return {
    activeShopId: main.business.id,
    shops: {
      [main.business.id]: main,
      [kiosk.business.id]: kiosk,
    },
  };
}

function loadLocalDemoStore(): LocalDemoStore {
  try {
    const raw = localStorage.getItem(DEMO_SHOPS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalDemoStore;
      if (parsed?.activeShopId && parsed?.shops && parsed.shops[parsed.activeShopId]) {
        // Ensure suppliers array exists and starter demo additions (Soap, Snacks, Today sale) are available
        const freshMain = createDemoWorkspace();
        for (const key of Object.keys(parsed.shops)) {
          if (!Array.isArray(parsed.shops[key].suppliers)) {
            parsed.shops[key].suppliers = [];
          }
        }
        const mainShop = parsed.shops['demo-taaza-mart'];
        if (mainShop && mainShop.business.isDemo) {
          const existingProdIds = new Set(mainShop.products.map((p) => p.id));
          const existingSupIds = new Set(mainShop.suppliers.map((s) => s.id));
          const existingBatchIds = new Set(mainShop.batches.map((b) => b.id));
          const existingSaleIds = new Set(mainShop.sales.map((s) => s.id));

          for (const sup of freshMain.suppliers) {
            if (!existingSupIds.has(sup.id)) mainShop.suppliers.push(sup);
          }
          for (const prod of freshMain.products) {
            if (!existingProdIds.has(prod.id)) mainShop.products.push(prod);
          }
          for (const b of freshMain.batches) {
            if (!existingBatchIds.has(b.id)) mainShop.batches.push(b);
          }
          for (const s of freshMain.sales) {
            if (!existingSaleIds.has(s.id)) {
              mainShop.sales.unshift(s);
              const items = freshMain.saleItems.filter((si) => si.saleId === s.id);
              mainShop.saleItems.unshift(...items);
              const movs = freshMain.stockMovements.filter((m) => m.referenceId === s.id);
              mainShop.stockMovements.unshift(...movs);
            }
          }
        }
        return parsed;
      }
    }

    // Migrate legacy single-shop workspace if found
    const legacyRaw = localStorage.getItem(LEGACY_DEMO_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as WorkspaceSnapshot;
      if (legacy?.business && Array.isArray(legacy?.products)) {
        const defaultMain = createDemoWorkspace();
        const migratedMain: WorkspaceSnapshot = {
          ...legacy,
          suppliers: Array.isArray(legacy.suppliers) ? legacy.suppliers : defaultMain.suppliers,
        };
        const kiosk = createSecondaryDemoShop();
        const store: LocalDemoStore = {
          activeShopId: migratedMain.business.id,
          shops: {
            [migratedMain.business.id]: migratedMain,
            [kiosk.business.id]: kiosk,
          },
        };
        localStorage.setItem(DEMO_SHOPS_STORAGE_KEY, JSON.stringify(store));
        return store;
      }
    }
  } catch {
    // fallback to fresh store
  }

  const fresh = buildDefaultDemoStore();
  localStorage.setItem(DEMO_SHOPS_STORAGE_KEY, JSON.stringify(fresh));
  return fresh;
}

function loadLocalNotifStates(): Record<string, Record<string, StoredNotifState>> {
  try {
    const raw = localStorage.getItem(NOTIF_STATE_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as Record<string, Record<string, StoredNotifState>>;
    }
  } catch {
    // ignore
  }
  return {};
}

export interface SaleCartLineInput {
  productId: string;
  quantity: number;
  discount: number;
}

export function useTaazaWorkspace() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [activeBusinessId, setActiveBusinessId] = useState<string | null>(null);
  const [demoStore, setDemoStore] = useState<LocalDemoStore>(() => loadLocalDemoStore());
  const [cloudSnapshot, setCloudSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [cloudShops, setCloudShops] = useState<ShopSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [localNotifStates, setLocalNotifStates] = useState<
    Record<string, Record<string, StoredNotifState>>
  >(() => loadLocalNotifStates());

  useEffect(() => {
    void testConnection();
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      setSyncError(null);

      if (!firebaseUser) {
        setActiveBusinessId(null);
        setCloudSnapshot(null);
        setCloudShops([]);
        setDemoStore(loadLocalDemoStore());
        return;
      }

      setLoading(true);
      try {
        const bizId = await ensureUserAndBusiness(firebaseUser);
        setActiveBusinessId(bizId);
        const [snap, ownedShops] = await Promise.all([
          loadBusinessSnapshot(bizId),
          listUserBusinesses(firebaseUser.uid),
        ]);
        setCloudSnapshot(snap);
        setCloudShops(ownedShops);
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Unable to load cloud workspace.');
      } finally {
        setLoading(false);
      }
    });
    return unsub;
  }, []);

  const isCloudMode = Boolean(authReady && user && activeBusinessId && cloudSnapshot);

  const snapshot: WorkspaceSnapshot = useMemo(() => {
    if (isCloudMode && cloudSnapshot) return cloudSnapshot;
    return (
      demoStore.shops[demoStore.activeShopId] ||
      Object.values(demoStore.shops)[0] ||
      createDemoWorkspace()
    );
  }, [cloudSnapshot, demoStore, isCloudMode]);

  const shops: ShopSummary[] = useMemo(() => {
    if (isCloudMode) {
      if (cloudShops.length > 0) return cloudShops;
      if (cloudSnapshot) {
        return [
          {
            id: cloudSnapshot.business.id,
            name: cloudSnapshot.business.name,
            tagline: cloudSnapshot.business.tagline,
            currency: cloudSnapshot.business.currency,
            isDemo: cloudSnapshot.business.isDemo,
          },
        ];
      }
      return [];
    }

    return Object.values(demoStore.shops).map((s) => ({
      id: s.business.id,
      name: s.business.name,
      tagline: s.business.tagline,
      currency: s.business.currency,
      isDemo: s.business.isDemo,
    }));
  }, [cloudShops, cloudSnapshot, demoStore.shops, isCloudMode]);

  const commitLocal = useCallback((updater: (prev: WorkspaceSnapshot) => WorkspaceSnapshot) => {
    setDemoStore((prevStore) => {
      const current = prevStore.shops[prevStore.activeShopId] || createDemoWorkspace();
      const updatedShop = updater(current);
      const nextStore: LocalDemoStore = {
        ...prevStore,
        shops: {
          ...prevStore.shops,
          [prevStore.activeShopId]: updatedShop,
        },
      };
      localStorage.setItem(DEMO_SHOPS_STORAGE_KEY, JSON.stringify(nextStore));
      return nextStore;
    });
  }, []);

  const refreshCloud = useCallback(async () => {
    if (!activeBusinessId || !user) return;
    const [snap, ownedShops] = await Promise.all([
      loadBusinessSnapshot(activeBusinessId),
      listUserBusinesses(user.uid),
    ]);
    setCloudSnapshot(snap);
    setCloudShops(ownedShops);
  }, [activeBusinessId, user]);

  const switchShop = useCallback(
    async (targetShopId: string) => {
      if (targetShopId === snapshot.business.id) return;
      setSyncError(null);

      if (isCloudMode && user) {
        setLoading(true);
        try {
          await switchActiveBusinessInFirestore(user.uid, targetShopId);
          setActiveBusinessId(targetShopId);
          const [snap, ownedShops] = await Promise.all([
            loadBusinessSnapshot(targetShopId),
            listUserBusinesses(user.uid),
          ]);
          setCloudSnapshot(snap);
          setCloudShops(ownedShops);
        } catch (err) {
          setSyncError(err instanceof Error ? err.message : 'Unable to switch shop location.');
          throw err;
        } finally {
          setLoading(false);
        }
        return;
      }

      setDemoStore((prev) => {
        if (!prev.shops[targetShopId]) return prev;
        const nextStore: LocalDemoStore = { ...prev, activeShopId: targetShopId };
        localStorage.setItem(DEMO_SHOPS_STORAGE_KEY, JSON.stringify(nextStore));
        return nextStore;
      });
    },
    [isCloudMode, snapshot.business.id, user]
  );

  const createShop = useCallback(
    async (input: { name: string; tagline?: string; currency: string; seedDemo: boolean }) => {
      if (!input.name.trim()) throw new Error('Shop name is required.');
      setSyncError(null);

      if (isCloudMode && user) {
        setLoading(true);
        try {
          const newBizId = await createNewShopBusiness(user, input);
          setActiveBusinessId(newBizId);
          const [snap, ownedShops] = await Promise.all([
            loadBusinessSnapshot(newBizId),
            listUserBusinesses(user.uid),
          ]);
          setCloudSnapshot(snap);
          setCloudShops(ownedShops);
          return newBizId;
        } finally {
          setLoading(false);
        }
      }

      const newShopId = `demo-shop-${Date.now().toString(36)}`;
      const now = new Date().toISOString();
      const newWorkspace: WorkspaceSnapshot = input.seedDemo
        ? createDemoWorkspace(newShopId, 'demo-owner', input.name.trim())
        : {
            business: {
              id: newShopId,
              name: input.name.trim(),
              tagline: input.tagline?.trim() || 'Fresh Grocery & Retail Operations',
              ownerId: 'demo-owner',
              currency: input.currency || '₹',
              expiryWarningDays: 14,
              expiryCriticalDays: 3,
              slowMovingDays: 30,
              excessCoverageDays: 45,
              minGrossMarginPct: 18,
              isDemo: true,
              createdAt: now,
              updatedAt: now,
            },
            suppliers: [],
            products: [],
            batches: [],
            stockMovements: [],
            sales: [],
            saleItems: [],
            damageRecords: [],
            combos: [],
            notifications: [],
          };

      if (input.seedDemo) {
        newWorkspace.business.currency = input.currency || newWorkspace.business.currency;
        if (input.tagline?.trim()) newWorkspace.business.tagline = input.tagline.trim();
      }

      setDemoStore((prev) => {
        const nextStore: LocalDemoStore = {
          activeShopId: newShopId,
          shops: {
            ...prev.shops,
            [newShopId]: newWorkspace,
          },
        };
        localStorage.setItem(DEMO_SHOPS_STORAGE_KEY, JSON.stringify(nextStore));
        return nextStore;
      });
      return newShopId;
    },
    [isCloudMode, user]
  );

  const handleSignIn = useCallback(async () => {
    setSyncError(null);
    await signInWithGoogle();
  }, []);

  const handleSignOut = useCallback(async () => {
    setSyncError(null);
    await signOutAccount();
  }, []);

  const findProductByBarcode = useCallback(
    (code: string): Product | undefined => {
      const normalized = code.trim().toLowerCase();
      if (!normalized) return undefined;
      return snapshot.products.find(
        (p) =>
          (p.barcode && p.barcode.trim().toLowerCase() === normalized) ||
          p.sku.trim().toLowerCase() === normalized
      );
    },
    [snapshot.products]
  );

  const addProduct = useCallback(
    async (
      productInput: Omit<Product, 'id' | 'businessId' | 'createdAt' | 'updatedAt' | 'isDemo'>,
      initialBatch?: {
        batchNumber: string;
        purchaseDate: string;
        expiryDate?: string;
        notes?: string;
      }
    ) => {
      if (isCloudMode && activeBusinessId && user) {
        await createProductWithOptionalBatch(
          activeBusinessId,
          user.uid,
          { ...productInput, isDemo: false },
          initialBatch
        );
        await refreshCloud();
        return;
      }

      const now = new Date().toISOString();
      const prodId = `prod-${Date.now().toString(36)}`;
      const newProduct: Product = {
        ...productInput,
        id: prodId,
        businessId: snapshot.business.id,
        isDemo: snapshot.business.isDemo,
        createdAt: now,
        updatedAt: now,
      };

      commitLocal((prev) => {
        const batches = [...prev.batches];
        const movements = [...prev.stockMovements];
        if (initialBatch && productInput.currentStock > 0) {
          const batchId = `batch-${Date.now().toString(36)}`;
          batches.push({
            id: batchId,
            businessId: prev.business.id,
            productId: prodId,
            batchNumber: initialBatch.batchNumber,
            quantity: productInput.currentStock,
            initialQuantity: productInput.currentStock,
            purchaseDate: initialBatch.purchaseDate,
            expiryDate: initialBatch.expiryDate || undefined,
            notes: initialBatch.notes || undefined,
            status: 'active',
            isDemo: prev.business.isDemo,
            createdAt: now,
            updatedAt: now,
          });
          movements.unshift({
            id: `mov-${Date.now().toString(36)}`,
            businessId: prev.business.id,
            productId: prodId,
            batchId,
            type: 'restock',
            quantityDelta: productInput.currentStock,
            reason: `Initial batch ${initialBatch.batchNumber} created`,
            createdBy: prev.business.ownerId,
            isDemo: prev.business.isDemo,
            createdAt: now,
          });
        }
        return {
          ...prev,
          products: [newProduct, ...prev.products],
          batches,
          stockMovements: movements,
        };
      });
    },
    [activeBusinessId, commitLocal, isCloudMode, refreshCloud, snapshot.business.id, snapshot.business.isDemo, user]
  );

  const editProduct = useCallback(
    async (productId: string, updates: Partial<Product>) => {
      if (isCloudMode && activeBusinessId) {
        await updateProductInFirestore(activeBusinessId, productId, updates);
        await refreshCloud();
        return;
      }

      const now = new Date().toISOString();
      commitLocal((prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          p.id === productId ? { ...p, ...updates, updatedAt: now } : p
        ),
      }));
    },
    [activeBusinessId, commitLocal, isCloudMode, refreshCloud]
  );

  const deleteProduct = useCallback(
    async (productId: string) => {
      if (isCloudMode && activeBusinessId) {
        const batchIds = snapshot.batches.filter((b) => b.productId === productId).map((b) => b.id);
        await deleteProductFromFirestore(activeBusinessId, productId, batchIds);
        await refreshCloud();
        return;
      }

      commitLocal((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== productId),
        batches: prev.batches.filter((b) => b.productId !== productId),
      }));
    },
    [activeBusinessId, commitLocal, isCloudMode, refreshCloud, snapshot.batches]
  );

  const addSupplier = useCallback(
    async (input: Omit<Supplier, 'id' | 'businessId' | 'createdAt' | 'updatedAt' | 'isDemo'>) => {
      if (!input.name.trim()) throw new Error('Supplier name is required.');
      if (isCloudMode && activeBusinessId) {
        await createSupplierInFirestore(activeBusinessId, { ...input, isDemo: false });
        await refreshCloud();
        return;
      }

      const now = new Date().toISOString();
      const newSup: Supplier = {
        ...input,
        name: input.name.trim(),
        id: `sup-${Date.now().toString(36)}`,
        businessId: snapshot.business.id,
        isDemo: snapshot.business.isDemo,
        createdAt: now,
        updatedAt: now,
      };
      commitLocal((prev) => ({
        ...prev,
        suppliers: [newSup, ...(prev.suppliers || [])],
      }));
    },
    [activeBusinessId, commitLocal, isCloudMode, refreshCloud, snapshot.business.id, snapshot.business.isDemo]
  );

  const editSupplier = useCallback(
    async (supplierId: string, updates: Partial<Supplier>) => {
      if (isCloudMode && activeBusinessId) {
        await updateSupplierInFirestore(activeBusinessId, supplierId, updates);
        await refreshCloud();
        return;
      }

      const now = new Date().toISOString();
      commitLocal((prev) => ({
        ...prev,
        suppliers: (prev.suppliers || []).map((s) =>
          s.id === supplierId ? { ...s, ...updates, updatedAt: now } : s
        ),
      }));
    },
    [activeBusinessId, commitLocal, isCloudMode, refreshCloud]
  );

  const deleteSupplier = useCallback(
    async (supplierId: string) => {
      if (isCloudMode && activeBusinessId) {
        await deleteSupplierFromFirestore(activeBusinessId, supplierId);
        await refreshCloud();
        return;
      }

      commitLocal((prev) => ({
        ...prev,
        suppliers: (prev.suppliers || []).filter((s) => s.id !== supplierId),
      }));
    },
    [activeBusinessId, commitLocal, isCloudMode, refreshCloud]
  );

  const addBatch = useCallback(
    async (
      productId: string,
      batchInput: {
        batchNumber: string;
        quantity: number;
        purchaseDate: string;
        expiryDate?: string;
        notes?: string;
      }
    ) => {
      const product = snapshot.products.find((p) => p.id === productId);
      if (!product) throw new Error('Product not found.');

      if (isCloudMode && activeBusinessId && user) {
        await addBatchToFirestore(activeBusinessId, user.uid, product, batchInput);
        await refreshCloud();
        return;
      }

      const now = new Date().toISOString();
      const batchId = `batch-${Date.now().toString(36)}`;
      commitLocal((prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          p.id === productId
            ? { ...p, currentStock: p.currentStock + batchInput.quantity, updatedAt: now }
            : p
        ),
        batches: [
          ...prev.batches,
          {
            id: batchId,
            businessId: prev.business.id,
            productId,
            batchNumber: batchInput.batchNumber,
            quantity: batchInput.quantity,
            initialQuantity: batchInput.quantity,
            purchaseDate: batchInput.purchaseDate,
            expiryDate: batchInput.expiryDate || undefined,
            notes: batchInput.notes || undefined,
            status: 'active',
            isDemo: prev.business.isDemo,
            createdAt: now,
            updatedAt: now,
          },
        ],
        stockMovements: [
          {
            id: `mov-${Date.now().toString(36)}`,
            businessId: prev.business.id,
            productId,
            batchId,
            type: 'restock',
            quantityDelta: batchInput.quantity,
            reason: `Restock batch ${batchInput.batchNumber}`,
            createdBy: prev.business.ownerId,
            isDemo: prev.business.isDemo,
            createdAt: now,
          },
          ...prev.stockMovements,
        ],
      }));
    },
    [activeBusinessId, commitLocal, isCloudMode, refreshCloud, snapshot.products, user]
  );

  const recordDamage = useCallback(
    async (
      batchId: string,
      quantity: number,
      reason: DamageRecord['reason'],
      conditionNotes: string
    ) => {
      const targetBatch = snapshot.batches.find((b) => b.id === batchId);
      if (!targetBatch) throw new Error('Batch not found.');
      const product = snapshot.products.find((p) => p.id === targetBatch.productId);
      if (!product) throw new Error('Product not found.');
      if (quantity <= 0 || quantity > targetBatch.quantity) {
        throw new Error(
          `Invalid removal quantity. Batch currently holds ${targetBatch.quantity} ${product.unit}.`
        );
      }
      if (!conditionNotes.trim()) {
        throw new Error('Human inspection notes are required before removing stock.');
      }

      if (isCloudMode && activeBusinessId && user) {
        await recordDamageInFirestore(
          activeBusinessId,
          user.uid,
          product,
          targetBatch,
          quantity,
          reason,
          conditionNotes.trim()
        );
        await refreshCloud();
        return;
      }

      const now = new Date().toISOString();
      const dmgId = `dmg-${Date.now().toString(36)}`;
      const nextBatchQty = Math.max(0, targetBatch.quantity - quantity);
      const nextStatus: StockBatch['status'] =
        nextBatchQty === 0
          ? reason === 'expired'
            ? 'expired'
            : 'damaged'
          : targetBatch.status;

      commitLocal((prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          p.id === product.id
            ? { ...p, currentStock: Math.max(0, p.currentStock - quantity), updatedAt: now }
            : p
        ),
        batches: prev.batches.map((b) =>
          b.id === targetBatch.id
            ? { ...b, quantity: nextBatchQty, status: nextStatus, updatedAt: now }
            : b
        ),
        damageRecords: [
          {
            id: dmgId,
            businessId: prev.business.id,
            productId: product.id,
            productName: product.name,
            batchId: targetBatch.id,
            batchNumber: targetBatch.batchNumber,
            quantity,
            reason,
            estimatedLoss: Number((quantity * product.purchaseCost).toFixed(2)),
            reviewedBy: prev.business.ownerId,
            conditionNotes: conditionNotes.trim(),
            isDemo: prev.business.isDemo,
            createdAt: now,
          },
          ...prev.damageRecords,
        ],
        stockMovements: [
          {
            id: `mov-${Date.now().toString(36)}`,
            businessId: prev.business.id,
            productId: product.id,
            batchId: targetBatch.id,
            type: 'damage',
            quantityDelta: -quantity,
            reason: `${reason}: ${conditionNotes.trim()}`,
            referenceId: dmgId,
            createdBy: prev.business.ownerId,
            isDemo: prev.business.isDemo,
            createdAt: now,
          },
          ...prev.stockMovements,
        ],
      }));
    },
    [activeBusinessId, commitLocal, isCloudMode, refreshCloud, snapshot.batches, snapshot.products, user]
  );

  const recordSale = useCallback(
    async (
      lines: SaleCartLineInput[],
      paymentMethod: PaymentMethod,
      notes?: string
    ): Promise<Sale> => {
      if (lines.length === 0) throw new Error('Select at least one product to record a sale.');

      const allocations: Array<{
        product: Product;
        batch: StockBatch;
        quantity: number;
        unitPrice: number;
        unitCost: number;
        discount: number;
        lineTotal: number;
        lineProfit: number;
      }> = [];

      const workingBatches = snapshot.batches.map((b) => ({ ...b }));
      let subtotal = 0;
      let totalDiscount = 0;
      let totalCost = 0;
      let itemsCount = 0;

      for (const line of lines) {
        const product = snapshot.products.find((p) => p.id === line.productId);
        if (!product) throw new Error('Selected product no longer exists.');
        const allocResult = allocateFefoBatches(product, workingBatches, line.quantity);
        if (!allocResult.ok) {
          throw new Error(allocResult.error || `Insufficient safe stock for ${product.name}.`);
        }

        const lineGross = product.sellingPrice * line.quantity;
        const safeDiscount = Math.min(Math.max(0, line.discount), lineGross);
        subtotal += lineGross;
        totalDiscount += safeDiscount;
        itemsCount += line.quantity;

        allocResult.slices.forEach((slice, idx) => {
          const wb = workingBatches.find((b) => b.id === slice.batch.id)!;
          wb.quantity -= slice.quantityAllocated;

          const sliceDiscount = idx === 0 ? Number(safeDiscount.toFixed(2)) : 0;
          const sliceRevenue = Number(
            (product.sellingPrice * slice.quantityAllocated - sliceDiscount).toFixed(2)
          );
          const sliceCost = Number((product.purchaseCost * slice.quantityAllocated).toFixed(2));
          totalCost += sliceCost;

          allocations.push({
            product,
            batch: slice.batch,
            quantity: slice.quantityAllocated,
            unitPrice: product.sellingPrice,
            unitCost: product.purchaseCost,
            discount: sliceDiscount,
            lineTotal: sliceRevenue,
            lineProfit: Number((sliceRevenue - sliceCost).toFixed(2)),
          });
        });
      }

      const totalRevenue = Number((subtotal - totalDiscount).toFixed(2));
      const grossProfit = Number((totalRevenue - totalCost).toFixed(2));
      const grossMarginPct =
        totalRevenue > 0 ? Number(((grossProfit / totalRevenue) * 100).toFixed(1)) : 0;
      const maxExistingInv = snapshot.sales.reduce((max, s) => {
        const m = /^INV-(\d+)$/i.exec(s.invoiceNumber.trim());
        const num = m ? Number(m[1]) : 0;
        return Number.isFinite(num) && num > max ? num : max;
      }, 1009 + snapshot.sales.length);
      const invoiceNumber = `INV-${maxExistingInv + 1}`;

      if (isCloudMode && activeBusinessId && user) {
        await recordSaleTransactionInFirestore(
          activeBusinessId,
          user.uid,
          {
            invoiceNumber,
            itemsCount,
            subtotal: Number(subtotal.toFixed(2)),
            discountAmount: Number(totalDiscount.toFixed(2)),
            totalRevenue,
            totalCost: Number(totalCost.toFixed(2)),
            grossProfit,
            grossMarginPct,
            paymentMethod,
            notes: notes?.trim() || undefined,
            isDemo: false,
          },
          allocations
        );
        await refreshCloud();
        return {
          id: invoiceNumber,
          businessId: activeBusinessId,
          invoiceNumber,
          itemsCount,
          subtotal,
          discountAmount: totalDiscount,
          totalRevenue,
          totalCost,
          grossProfit,
          grossMarginPct,
          paymentMethod,
          notes,
          createdBy: user.uid,
          isDemo: false,
          createdAt: new Date().toISOString(),
        };
      }

      const now = new Date().toISOString();
      const saleId = `sale-${Date.now().toString(36)}`;
      const newSale: Sale = {
        id: saleId,
        businessId: snapshot.business.id,
        invoiceNumber,
        itemsCount,
        subtotal: Number(subtotal.toFixed(2)),
        discountAmount: Number(totalDiscount.toFixed(2)),
        totalRevenue,
        totalCost: Number(totalCost.toFixed(2)),
        grossProfit,
        grossMarginPct,
        paymentMethod,
        notes: notes?.trim() || undefined,
        createdBy: snapshot.business.ownerId,
        isDemo: snapshot.business.isDemo,
        createdAt: now,
      };

      const newSaleItems: SaleItem[] = allocations.map((a, idx) => ({
        id: `${saleId}-item-${idx + 1}`,
        businessId: snapshot.business.id,
        saleId,
        productId: a.product.id,
        productName: a.product.name,
        batchId: a.batch.id,
        batchNumber: a.batch.batchNumber,
        quantity: a.quantity,
        unitPrice: a.unitPrice,
        unitCost: a.unitCost,
        discount: a.discount,
        lineTotal: a.lineTotal,
        lineProfit: a.lineProfit,
        isDemo: snapshot.business.isDemo,
        createdAt: now,
      }));

      const newMovements: StockMovement[] = allocations.map((a, idx) => ({
        id: `mov-${saleId}-${idx + 1}`,
        businessId: snapshot.business.id,
        productId: a.product.id,
        batchId: a.batch.id,
        type: 'sale',
        quantityDelta: -a.quantity,
        reason: `Sale ${invoiceNumber} (FEFO batch ${a.batch.batchNumber})`,
        referenceId: saleId,
        createdBy: snapshot.business.ownerId,
        isDemo: snapshot.business.isDemo,
        createdAt: now,
      }));

      commitLocal((prev) => {
        const prodQtyMap = new Map<string, number>();
        const batchQtyMap = new Map<string, number>();
        allocations.forEach((a) => {
          prodQtyMap.set(a.product.id, (prodQtyMap.get(a.product.id) || 0) + a.quantity);
          batchQtyMap.set(a.batch.id, (batchQtyMap.get(a.batch.id) || 0) + a.quantity);
        });

        return {
          ...prev,
          products: prev.products.map((p) => {
            const delta = prodQtyMap.get(p.id) || 0;
            return delta > 0
              ? { ...p, currentStock: Math.max(0, p.currentStock - delta), updatedAt: now }
              : p;
          }),
          batches: prev.batches.map((b) => {
            const delta = batchQtyMap.get(b.id) || 0;
            if (delta <= 0) return b;
            const nextQty = Math.max(0, b.quantity - delta);
            return {
              ...b,
              quantity: nextQty,
              status: nextQty === 0 ? 'depleted' : b.status,
              updatedAt: now,
            };
          }),
          sales: [newSale, ...prev.sales],
          saleItems: [...newSaleItems, ...prev.saleItems],
          stockMovements: [...newMovements, ...prev.stockMovements],
        };
      });

      return newSale;
    },
    [activeBusinessId, commitLocal, isCloudMode, refreshCloud, snapshot, user]
  );

  const generateCombos = useCallback(async () => {
    const newSuggestions = generateSmartComboRecommendations(snapshot);
    if (newSuggestions.length === 0) return 0;

    if (isCloudMode && activeBusinessId) {
      for (const combo of newSuggestions) {
        await saveComboToFirestore(activeBusinessId, combo);
      }
      await refreshCloud();
      return newSuggestions.length;
    }

    commitLocal((prev) => ({
      ...prev,
      combos: [...newSuggestions, ...prev.combos],
    }));
    return newSuggestions.length;
  }, [activeBusinessId, commitLocal, isCloudMode, refreshCloud, snapshot]);

  const updateCombo = useCallback(
    async (combo: ComboOffer) => {
      const updated: ComboOffer = {
        ...combo,
        updatedAt: new Date().toISOString(),
      };
      if (isCloudMode && activeBusinessId) {
        await saveComboToFirestore(activeBusinessId, updated);
        await refreshCloud();
        return;
      }

      commitLocal((prev) => {
        const exists = prev.combos.some((c) => c.id === updated.id);
        return {
          ...prev,
          combos: exists
            ? prev.combos.map((c) => (c.id === updated.id ? updated : c))
            : [updated, ...prev.combos],
        };
      });
    },
    [activeBusinessId, commitLocal, isCloudMode, refreshCloud]
  );

  const updateSettings = useCallback(
    async (updates: Partial<BusinessSettings>) => {
      if (isCloudMode && activeBusinessId) {
        await updateBusinessSettingsInFirestore(activeBusinessId, updates);
        await refreshCloud();
        return;
      }

      const now = new Date().toISOString();
      commitLocal((prev) => ({
        ...prev,
        business: { ...prev.business, ...updates, updatedAt: now },
      }));
    },
    [activeBusinessId, commitLocal, isCloudMode, refreshCloud]
  );

  const resetDemoData = useCallback(async () => {
    if (isCloudMode && activeBusinessId && user) {
      setLoading(true);
      try {
        await clearBusinessSubcollections(activeBusinessId);
        await seedDemoIntoBusiness(activeBusinessId, user.uid);
        await updateBusinessSettingsInFirestore(activeBusinessId, { isDemo: true });
        await refreshCloud();
      } finally {
        setLoading(false);
      }
      return;
    }

    const freshStore = buildDefaultDemoStore();
    localStorage.setItem(DEMO_SHOPS_STORAGE_KEY, JSON.stringify(freshStore));
    localStorage.removeItem(NOTIF_STATE_STORAGE_KEY);
    setDemoStore(freshStore);
    setLocalNotifStates({});
  }, [activeBusinessId, isCloudMode, refreshCloud, user]);

  // Merge live derived alerts + saved Firestore/local status overrides (acknowledged / resolved)
  const liveNotifications: NotificationItem[] = useMemo(() => {
    const derived = deriveLiveNotifications(snapshot);
    const savedCloudMap = new Map(snapshot.notifications.map((n) => [n.id, n]));
    const shopNotifOverrides = localNotifStates[snapshot.business.id] || {};

    return derived.map((n) => {
      const cloudSaved = savedCloudMap.get(n.id);
      const localSaved = shopNotifOverrides[n.id];
      const status: NotificationStatus =
        localSaved?.status || cloudSaved?.status || n.status || 'open';
      const read = Boolean(localSaved?.read || cloudSaved?.read || status !== 'open' || n.read);
      return {
        ...n,
        read,
        status,
        acknowledgedAt: localSaved?.acknowledgedAt || cloudSaved?.acknowledgedAt,
        resolvedAt: localSaved?.resolvedAt || cloudSaved?.resolvedAt,
      };
    });
  }, [localNotifStates, snapshot]);

  const updateNotificationWorkflow = useCallback(
    async (id: string, nextStatus: NotificationStatus) => {
      const target = liveNotifications.find((n) => n.id === id);
      if (!target) return;

      const now = new Date().toISOString();
      const acknowledgedAt =
        nextStatus === 'acknowledged'
          ? target.acknowledgedAt || now
          : nextStatus === 'resolved'
            ? target.acknowledgedAt || now
            : undefined;
      const resolvedAt = nextStatus === 'resolved' ? now : undefined;

      const updatedNotif: NotificationItem = {
        ...target,
        read: nextStatus !== 'open' ? true : target.read,
        status: nextStatus,
        acknowledgedAt,
        resolvedAt,
      };

      // Update local state immediately for snappy UX
      setLocalNotifStates((prev) => {
        const shopMap = { ...(prev[snapshot.business.id] || {}) };
        shopMap[id] = {
          read: updatedNotif.read,
          status: updatedNotif.status,
          acknowledgedAt: updatedNotif.acknowledgedAt,
          resolvedAt: updatedNotif.resolvedAt,
        };
        const next = { ...prev, [snapshot.business.id]: shopMap };
        localStorage.setItem(NOTIF_STATE_STORAGE_KEY, JSON.stringify(next));
        return next;
      });

      if (isCloudMode && activeBusinessId) {
        await saveNotificationStateInFirestore(activeBusinessId, updatedNotif);
        await refreshCloud();
      }
    },
    [activeBusinessId, isCloudMode, liveNotifications, refreshCloud, snapshot.business.id]
  );

  const markNotificationRead = useCallback(
    (id: string) => {
      const target = liveNotifications.find((n) => n.id === id);
      if (!target) return;
      setLocalNotifStates((prev) => {
        const shopMap = { ...(prev[snapshot.business.id] || {}) };
        const existing = shopMap[id];
        shopMap[id] = {
          read: true,
          status: existing?.status || target.status,
          acknowledgedAt: existing?.acknowledgedAt || target.acknowledgedAt,
          resolvedAt: existing?.resolvedAt || target.resolvedAt,
        };
        const next = { ...prev, [snapshot.business.id]: shopMap };
        localStorage.setItem(NOTIF_STATE_STORAGE_KEY, JSON.stringify(next));
        return next;
      });
    },
    [liveNotifications, snapshot.business.id]
  );

  const markAllNotificationsRead = useCallback(() => {
    setLocalNotifStates((prev) => {
      const shopMap = { ...(prev[snapshot.business.id] || {}) };
      for (const n of liveNotifications) {
        shopMap[n.id] = {
          read: true,
          status: shopMap[n.id]?.status || n.status,
          acknowledgedAt: shopMap[n.id]?.acknowledgedAt || n.acknowledgedAt,
          resolvedAt: shopMap[n.id]?.resolvedAt || n.resolvedAt,
        };
      }
      const next = { ...prev, [snapshot.business.id]: shopMap };
      localStorage.setItem(NOTIF_STATE_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, [liveNotifications, snapshot.business.id]);

  return {
    user,
    authReady,
    isCloudMode,
    activeBusinessId,
    snapshot,
    shops,
    loading,
    syncError,
    liveNotifications,
    handleSignIn,
    handleSignOut,
    switchShop,
    createShop,
    findProductByBarcode,
    addProduct,
    editProduct,
    deleteProduct,
    addSupplier,
    editSupplier,
    deleteSupplier,
    addBatch,
    recordDamage,
    recordSale,
    generateCombos,
    updateCombo,
    updateSettings,
    resetDemoData,
    markNotificationRead,
    markAllNotificationsRead,
    acknowledgeNotification: (id: string) => updateNotificationWorkflow(id, 'acknowledged'),
    resolveNotification: (id: string) => updateNotificationWorkflow(id, 'resolved'),
    reopenNotification: (id: string) => updateNotificationWorkflow(id, 'open'),
  };
}
