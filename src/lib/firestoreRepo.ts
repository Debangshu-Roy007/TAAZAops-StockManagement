import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import { createDemoWorkspace } from './demoData';
import type {
  BusinessSettings,
  ComboOffer,
  DamageRecord,
  NotificationItem,
  Product,
  Sale,
  SaleItem,
  ShopSummary,
  StockBatch,
  StockMovement,
  Supplier,
  WorkspaceSnapshot,
} from '../types/taaza';

function tsToIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof (val as Timestamp)?.toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

function cleanId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '-');
}

function omitUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

export async function ensureUserAndBusiness(user: User): Promise<string> {
  const userRef = doc(db, 'users', user.uid);
  let activeBusinessId = '';

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const batch = writeBatch(db);
      batch.set(
        userRef,
        omitUndefined({
          uid: user.uid,
          displayName: (user.displayName || user.email?.split('@')[0] || 'Shop Owner').slice(0, 120),
          photoURL: user.photoURL ? user.photoURL.slice(0, 500) : undefined,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      batch.set(doc(db, 'users', user.uid, 'private', 'info'), {
        uid: user.uid,
        email: user.email || 'owner@taazaops.app',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      activeBusinessId = (snap.data()?.activeBusinessId as string) || '';
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }

  if (activeBusinessId) {
    try {
      const bizDoc = await getDoc(doc(db, 'businesses', activeBusinessId));
      if (bizDoc.exists()) return activeBusinessId;
    } catch {
      // Fallback to query owned businesses
    }
  }

  try {
    const bizQuery = query(
      collection(db, 'businesses'),
      where('ownerId', '==', user.uid),
      limit(5)
    );
    const bizSnap = await getDocs(bizQuery);
    if (!bizSnap.empty) {
      const firstId = bizSnap.docs[0].id;
      await updateDoc(userRef, { activeBusinessId: firstId, updatedAt: serverTimestamp() });
      return firstId;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'businesses');
  }

  // Create initial cloud business + owner membership atomically and seed demo workspace
  const newBizId = `biz-${user.uid.slice(0, 12)}-${Date.now().toString(36)}`.replace(/[^a-zA-Z0-9_\-]/g, '-');
  try {
    const batch = writeBatch(db);
    const demo = createDemoWorkspace(newBizId, user.uid);
    batch.set(doc(db, 'businesses', newBizId), {
      id: newBizId,
      name: `${(user.displayName || 'My').split(' ')[0]}'s Fresh Mart`,
      tagline: 'Smarter Stock. Fresher Business.',
      ownerId: user.uid,
      currency: demo.business.currency,
      expiryWarningDays: demo.business.expiryWarningDays,
      expiryCriticalDays: demo.business.expiryCriticalDays,
      slowMovingDays: demo.business.slowMovingDays,
      excessCoverageDays: demo.business.excessCoverageDays,
      minGrossMarginPct: demo.business.minGrossMarginPct,
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'businesses', newBizId, 'members', user.uid), {
      userId: user.uid,
      businessId: newBizId,
      role: 'owner',
      displayName: (user.displayName || 'Shop Owner').slice(0, 120),
      joinedAt: serverTimestamp(),
    });
    batch.update(userRef, { activeBusinessId: newBizId, updatedAt: serverTimestamp() });
    await batch.commit();

    await seedDemoIntoBusiness(newBizId, user.uid);
    return newBizId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `businesses/${newBizId}`);
  }
}

export async function seedDemoIntoBusiness(businessId: string, uid: string): Promise<void> {
  const demo = createDemoWorkspace(businessId, uid);
  try {
    const batch = writeBatch(db);

    for (const sup of demo.suppliers) {
      const { id, ...rest } = sup;
      batch.set(
        doc(db, 'businesses', businessId, 'suppliers', id),
        omitUndefined({
          ...rest,
          businessId,
          isDemo: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }

    for (const p of demo.products) {
      const { id, ...rest } = p;
      batch.set(
        doc(db, 'businesses', businessId, 'products', id),
        omitUndefined({
          ...rest,
          businessId,
          isDemo: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }

    for (const b of demo.batches) {
      const { id, ...rest } = b;
      batch.set(
        doc(db, 'businesses', businessId, 'batches', id),
        omitUndefined({
          ...rest,
          businessId,
          isDemo: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }

    for (const s of demo.sales) {
      const { id, ...rest } = s;
      batch.set(
        doc(db, 'businesses', businessId, 'sales', id),
        omitUndefined({
          ...rest,
          businessId,
          createdBy: uid,
          isDemo: true,
          createdAt: serverTimestamp(),
        })
      );
    }

    for (const item of demo.saleItems) {
      const { id, ...rest } = item;
      batch.set(
        doc(db, 'businesses', businessId, 'saleItems', id),
        omitUndefined({
          ...rest,
          businessId,
          isDemo: true,
          createdAt: serverTimestamp(),
        })
      );
    }

    for (const mov of demo.stockMovements) {
      const { id, ...rest } = mov;
      batch.set(
        doc(db, 'businesses', businessId, 'stockMovements', id),
        omitUndefined({
          ...rest,
          businessId,
          createdBy: uid,
          isDemo: true,
          createdAt: serverTimestamp(),
        })
      );
    }

    for (const dmg of demo.damageRecords) {
      const { id, ...rest } = dmg;
      batch.set(
        doc(db, 'businesses', businessId, 'damageRecords', id),
        omitUndefined({
          ...rest,
          businessId,
          reviewedBy: uid,
          isDemo: true,
          createdAt: serverTimestamp(),
        })
      );
    }

    for (const combo of demo.combos) {
      const { id, ...rest } = combo;
      batch.set(
        doc(db, 'businesses', businessId, 'combos', id),
        omitUndefined({
          ...rest,
          businessId,
          isDemo: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }

    for (const notif of demo.notifications) {
      const { id, ...rest } = notif;
      batch.set(
        doc(db, 'businesses', businessId, 'notifications', id),
        omitUndefined({
          ...rest,
          businessId,
          isDemo: true,
          createdAt: serverTimestamp(),
        })
      );
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${businessId}`);
  }
}

export async function clearBusinessSubcollections(businessId: string): Promise<void> {
  const subcols = [
    'suppliers',
    'products',
    'batches',
    'stockMovements',
    'sales',
    'saleItems',
    'damageRecords',
    'combos',
    'notifications',
  ];
  try {
    let batch = writeBatch(db);
    let opCount = 0;

    for (const sub of subcols) {
      const snap = await getDocs(query(collection(db, 'businesses', businessId, sub), limit(150)));
      for (const docSnap of snap.docs) {
        batch.delete(docSnap.ref);
        opCount += 1;
        if (opCount >= 400) {
          await batch.commit();
          batch = writeBatch(db);
          opCount = 0;
        }
      }
    }

    if (opCount > 0) {
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `businesses/${businessId}`);
  }
}

export async function loadBusinessSnapshot(businessId: string): Promise<WorkspaceSnapshot> {
  try {
    const [
      bizSnap,
      supSnap,
      prodSnap,
      batchSnap,
      movSnap,
      saleSnap,
      saleItemSnap,
      dmgSnap,
      comboSnap,
      notifSnap,
    ] = await Promise.all([
      getDoc(doc(db, 'businesses', businessId)),
      getDocs(query(collection(db, 'businesses', businessId, 'suppliers'), limit(100))),
      getDocs(query(collection(db, 'businesses', businessId, 'products'), limit(150))),
      getDocs(query(collection(db, 'businesses', businessId, 'batches'), limit(250))),
      getDocs(query(collection(db, 'businesses', businessId, 'stockMovements'), limit(200))),
      getDocs(query(collection(db, 'businesses', businessId, 'sales'), limit(150))),
      getDocs(query(collection(db, 'businesses', businessId, 'saleItems'), limit(300))),
      getDocs(query(collection(db, 'businesses', businessId, 'damageRecords'), limit(100))),
      getDocs(query(collection(db, 'businesses', businessId, 'combos'), limit(100))),
      getDocs(query(collection(db, 'businesses', businessId, 'notifications'), limit(100))),
    ]);

    if (!bizSnap.exists()) {
      throw new Error('Business workspace not found.');
    }

    const bd = bizSnap.data();
    const business: BusinessSettings = {
      id: bizSnap.id,
      name: String(bd.name || 'TaazaOps Store'),
      tagline: String(bd.tagline || ''),
      ownerId: String(bd.ownerId || ''),
      currency: String(bd.currency || '₹'),
      expiryWarningDays: Number(bd.expiryWarningDays ?? 14),
      expiryCriticalDays: Number(bd.expiryCriticalDays ?? 3),
      slowMovingDays: Number(bd.slowMovingDays ?? 30),
      excessCoverageDays: Number(bd.excessCoverageDays ?? 45),
      minGrossMarginPct: Number(bd.minGrossMarginPct ?? 18),
      isDemo: Boolean(bd.isDemo),
      createdAt: tsToIso(bd.createdAt),
      updatedAt: tsToIso(bd.updatedAt),
    };

    const suppliers: Supplier[] = supSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        businessId,
        name: String(data.name),
        contactPerson: data.contactPerson ? String(data.contactPerson) : undefined,
        phone: data.phone ? String(data.phone) : undefined,
        email: data.email ? String(data.email) : undefined,
        address: data.address ? String(data.address) : undefined,
        paymentTerms: data.paymentTerms ? String(data.paymentTerms) : undefined,
        contactNote: data.contactNote ? String(data.contactNote) : undefined,
        isDemo: Boolean(data.isDemo),
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };
    });

    const products: Product[] = prodSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        businessId,
        name: String(data.name),
        sku: String(data.sku),
        barcode: data.barcode ? String(data.barcode) : undefined,
        category: String(data.category),
        supplier: String(data.supplier),
        purchaseCost: Number(data.purchaseCost),
        sellingPrice: Number(data.sellingPrice),
        currentStock: Number(data.currentStock),
        minStockLevel: Number(data.minStockLevel),
        unit: String(data.unit),
        description: data.description ? String(data.description) : undefined,
        storageInfo: data.storageInfo ? String(data.storageInfo) : undefined,
        isDemo: Boolean(data.isDemo),
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };
    });

    const batches: StockBatch[] = batchSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        businessId,
        productId: String(data.productId),
        batchNumber: String(data.batchNumber),
        quantity: Number(data.quantity),
        initialQuantity: Number(data.initialQuantity),
        purchaseDate: String(data.purchaseDate),
        expiryDate: data.expiryDate ? String(data.expiryDate) : undefined,
        notes: data.notes ? String(data.notes) : undefined,
        status: data.status,
        isDemo: Boolean(data.isDemo),
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };
    });

    const stockMovements: StockMovement[] = movSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        businessId,
        productId: String(data.productId),
        batchId: String(data.batchId),
        type: data.type,
        quantityDelta: Number(data.quantityDelta),
        reason: String(data.reason),
        referenceId: data.referenceId ? String(data.referenceId) : undefined,
        createdBy: String(data.createdBy),
        isDemo: Boolean(data.isDemo),
        createdAt: tsToIso(data.createdAt),
      };
    });

    const sales: Sale[] = saleSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          businessId,
          invoiceNumber: String(data.invoiceNumber),
          itemsCount: Number(data.itemsCount),
          subtotal: Number(data.subtotal),
          discountAmount: Number(data.discountAmount),
          totalRevenue: Number(data.totalRevenue),
          totalCost: Number(data.totalCost),
          grossProfit: Number(data.grossProfit),
          grossMarginPct: Number(data.grossMarginPct),
          paymentMethod: data.paymentMethod,
          notes: data.notes ? String(data.notes) : undefined,
          createdBy: String(data.createdBy),
          isDemo: Boolean(data.isDemo),
          createdAt: tsToIso(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const saleItems: SaleItem[] = saleItemSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        businessId,
        saleId: String(data.saleId),
        productId: String(data.productId),
        productName: String(data.productName),
        batchId: String(data.batchId),
        batchNumber: String(data.batchNumber),
        quantity: Number(data.quantity),
        unitPrice: Number(data.unitPrice),
        unitCost: Number(data.unitCost),
        discount: Number(data.discount),
        lineTotal: Number(data.lineTotal),
        lineProfit: Number(data.lineProfit),
        isDemo: Boolean(data.isDemo),
        createdAt: tsToIso(data.createdAt),
      };
    });

    const damageRecords: DamageRecord[] = dmgSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        businessId,
        productId: String(data.productId),
        productName: String(data.productName),
        batchId: String(data.batchId),
        batchNumber: String(data.batchNumber),
        quantity: Number(data.quantity),
        reason: data.reason,
        estimatedLoss: Number(data.estimatedLoss),
        reviewedBy: String(data.reviewedBy),
        conditionNotes: String(data.conditionNotes),
        isDemo: Boolean(data.isDemo),
        createdAt: tsToIso(data.createdAt),
      };
    });

    const combos: ComboOffer[] = comboSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        businessId,
        name: String(data.name),
        status: data.status,
        productIds: Array.isArray(data.productIds) ? data.productIds.map(String) : [],
        itemsSummary: String(data.itemsSummary),
        originalPrice: Number(data.originalPrice),
        comboPrice: Number(data.comboPrice),
        discountPct: Number(data.discountPct),
        combinedCost: Number(data.combinedCost),
        estimatedProfit: Number(data.estimatedProfit),
        estimatedMarginPct: Number(data.estimatedMarginPct),
        reason: String(data.reason),
        startDate: data.startDate ? String(data.startDate) : undefined,
        endDate: data.endDate ? String(data.endDate) : undefined,
        belowMarginApproved: Boolean(data.belowMarginApproved),
        isDemo: Boolean(data.isDemo),
        createdAt: tsToIso(data.createdAt),
        updatedAt: tsToIso(data.updatedAt),
      };
    });

    const notifications: NotificationItem[] = notifSnap.docs.map((d) => {
      const data = d.data();
      const rawStatus = data.status;
      const status: NotificationItem['status'] =
        rawStatus === 'acknowledged' || rawStatus === 'resolved' ? rawStatus : 'open';
      return {
        id: d.id,
        businessId,
        type: data.type,
        priority: data.priority,
        title: String(data.title),
        message: String(data.message),
        relatedEntityId: data.relatedEntityId ? String(data.relatedEntityId) : undefined,
        read: Boolean(data.read),
        status,
        acknowledgedAt: data.acknowledgedAt ? String(data.acknowledgedAt) : undefined,
        resolvedAt: data.resolvedAt ? String(data.resolvedAt) : undefined,
        isDemo: Boolean(data.isDemo),
        createdAt: tsToIso(data.createdAt),
      };
    });

    return {
      business,
      suppliers,
      products,
      batches,
      stockMovements,
      sales,
      saleItems,
      damageRecords,
      combos,
      notifications,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `businesses/${businessId}`);
  }
}

export async function createProductWithOptionalBatch(
  businessId: string,
  uid: string,
  productInput: Omit<Product, 'id' | 'businessId' | 'createdAt' | 'updatedAt'>,
  initialBatch?: {
    batchNumber: string;
    purchaseDate: string;
    expiryDate?: string;
    notes?: string;
  }
): Promise<void> {
  const prodId = cleanId('prod');
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'businesses', businessId, 'products', prodId),
      omitUndefined({
        ...productInput,
        businessId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    if (initialBatch && productInput.currentStock > 0) {
      const batchId = cleanId('batch');
      batch.set(
        doc(db, 'businesses', businessId, 'batches', batchId),
        omitUndefined({
          businessId,
          productId: prodId,
          batchNumber: initialBatch.batchNumber,
          quantity: productInput.currentStock,
          initialQuantity: productInput.currentStock,
          purchaseDate: initialBatch.purchaseDate,
          expiryDate: initialBatch.expiryDate || undefined,
          notes: initialBatch.notes || undefined,
          status: 'active',
          isDemo: productInput.isDemo,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      const movId = cleanId('mov');
      batch.set(doc(db, 'businesses', businessId, 'stockMovements', movId), {
        businessId,
        productId: prodId,
        batchId,
        type: 'restock',
        quantityDelta: productInput.currentStock,
        reason: `Initial batch ${initialBatch.batchNumber} created`,
        createdBy: uid,
        isDemo: productInput.isDemo,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/products/${prodId}`);
  }
}

export async function updateProductInFirestore(
  businessId: string,
  productId: string,
  updates: Partial<Product>
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'businesses', businessId, 'products', productId),
      omitUndefined({
        name: updates.name,
        sku: updates.sku,
        barcode: updates.barcode,
        category: updates.category,
        supplier: updates.supplier,
        purchaseCost: updates.purchaseCost,
        sellingPrice: updates.sellingPrice,
        currentStock: updates.currentStock,
        minStockLevel: updates.minStockLevel,
        unit: updates.unit,
        description: updates.description,
        storageInfo: updates.storageInfo,
        isDemo: updates.isDemo,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/products/${productId}`);
  }
}

export async function deleteProductFromFirestore(
  businessId: string,
  productId: string,
  batchIds: string[]
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'businesses', businessId, 'products', productId));
    for (const bId of batchIds) {
      batch.delete(doc(db, 'businesses', businessId, 'batches', bId));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `businesses/${businessId}/products/${productId}`);
  }
}

export async function addBatchToFirestore(
  businessId: string,
  uid: string,
  product: Product,
  batchInput: {
    batchNumber: string;
    quantity: number;
    purchaseDate: string;
    expiryDate?: string;
    notes?: string;
  }
): Promise<void> {
  const batchId = cleanId('batch');
  const movId = cleanId('mov');
  try {
    const wb = writeBatch(db);
    wb.set(
      doc(db, 'businesses', businessId, 'batches', batchId),
      omitUndefined({
        businessId,
        productId: product.id,
        batchNumber: batchInput.batchNumber,
        quantity: batchInput.quantity,
        initialQuantity: batchInput.quantity,
        purchaseDate: batchInput.purchaseDate,
        expiryDate: batchInput.expiryDate || undefined,
        notes: batchInput.notes || undefined,
        status: 'active',
        isDemo: product.isDemo,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    wb.update(doc(db, 'businesses', businessId, 'products', product.id), {
      currentStock: product.currentStock + batchInput.quantity,
      updatedAt: serverTimestamp(),
    });

    wb.set(doc(db, 'businesses', businessId, 'stockMovements', movId), {
      businessId,
      productId: product.id,
      batchId,
      type: 'restock',
      quantityDelta: batchInput.quantity,
      reason: `Restock batch ${batchInput.batchNumber}`,
      createdBy: uid,
      isDemo: product.isDemo,
      createdAt: serverTimestamp(),
    });

    await wb.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/batches/${batchId}`);
  }
}

export async function recordDamageInFirestore(
  businessId: string,
  uid: string,
  product: Product,
  targetBatch: StockBatch,
  qty: number,
  reason: DamageRecord['reason'],
  conditionNotes: string
): Promise<void> {
  const dmgId = cleanId('dmg');
  const movId = cleanId('mov');
  const newBatchQty = Math.max(0, targetBatch.quantity - qty);
  const newProdStock = Math.max(0, product.currentStock - qty);
  const newStatus =
    newBatchQty === 0
      ? reason === 'expired'
        ? 'expired'
        : 'damaged'
      : targetBatch.status;

  try {
    const wb = writeBatch(db);
    wb.set(doc(db, 'businesses', businessId, 'damageRecords', dmgId), {
      businessId,
      productId: product.id,
      productName: product.name,
      batchId: targetBatch.id,
      batchNumber: targetBatch.batchNumber,
      quantity: qty,
      reason,
      estimatedLoss: Number((qty * product.purchaseCost).toFixed(2)),
      reviewedBy: uid,
      conditionNotes,
      isDemo: product.isDemo,
      createdAt: serverTimestamp(),
    });

    wb.update(doc(db, 'businesses', businessId, 'batches', targetBatch.id), {
      quantity: newBatchQty,
      status: newStatus,
      updatedAt: serverTimestamp(),
    });

    wb.update(doc(db, 'businesses', businessId, 'products', product.id), {
      currentStock: newProdStock,
      updatedAt: serverTimestamp(),
    });

    wb.set(doc(db, 'businesses', businessId, 'stockMovements', movId), {
      businessId,
      productId: product.id,
      batchId: targetBatch.id,
      type: 'damage',
      quantityDelta: -qty,
      reason: `${reason}: ${conditionNotes}`.slice(0, 300),
      referenceId: dmgId,
      createdBy: uid,
      isDemo: product.isDemo,
      createdAt: serverTimestamp(),
    });

    await wb.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${businessId}/damageRecords/${dmgId}`);
  }
}

export async function recordSaleTransactionInFirestore(
  businessId: string,
  uid: string,
  salePayload: Omit<Sale, 'id' | 'businessId' | 'createdBy' | 'createdAt'>,
  allocations: Array<{
    product: Product;
    batch: StockBatch;
    quantity: number;
    unitPrice: number;
    unitCost: number;
    discount: number;
    lineTotal: number;
    lineProfit: number;
  }>
): Promise<void> {
  const saleId = cleanId('sale');
  try {
    const wb = writeBatch(db);
    wb.set(
      doc(db, 'businesses', businessId, 'sales', saleId),
      omitUndefined({
        ...salePayload,
        businessId,
        createdBy: uid,
        createdAt: serverTimestamp(),
      })
    );

    const productDeltas = new Map<string, { currentStock: number; delta: number }>();
    const batchDeltas = new Map<string, { batch: StockBatch; delta: number }>();

    allocations.forEach((alloc, idx) => {
      const itemId = cleanId(`si${idx}`);
      const movId = cleanId(`mov${idx}`);

      wb.set(doc(db, 'businesses', businessId, 'saleItems', itemId), {
        businessId,
        saleId,
        productId: alloc.product.id,
        productName: alloc.product.name,
        batchId: alloc.batch.id,
        batchNumber: alloc.batch.batchNumber,
        quantity: alloc.quantity,
        unitPrice: alloc.unitPrice,
        unitCost: alloc.unitCost,
        discount: alloc.discount,
        lineTotal: alloc.lineTotal,
        lineProfit: alloc.lineProfit,
        isDemo: salePayload.isDemo,
        createdAt: serverTimestamp(),
      });

      wb.set(doc(db, 'businesses', businessId, 'stockMovements', movId), {
        businessId,
        productId: alloc.product.id,
        batchId: alloc.batch.id,
        type: 'sale',
        quantityDelta: -alloc.quantity,
        reason: `Sale ${salePayload.invoiceNumber} (FEFO ${alloc.batch.batchNumber})`,
        referenceId: saleId,
        createdBy: uid,
        isDemo: salePayload.isDemo,
        createdAt: serverTimestamp(),
      });

      const pPrev = productDeltas.get(alloc.product.id) || {
        currentStock: alloc.product.currentStock,
        delta: 0,
      };
      pPrev.delta += alloc.quantity;
      productDeltas.set(alloc.product.id, pPrev);

      const bPrev = batchDeltas.get(alloc.batch.id) || { batch: alloc.batch, delta: 0 };
      bPrev.delta += alloc.quantity;
      batchDeltas.set(alloc.batch.id, bPrev);
    });

    productDeltas.forEach((info, prodId) => {
      wb.update(doc(db, 'businesses', businessId, 'products', prodId), {
        currentStock: Math.max(0, info.currentStock - info.delta),
        updatedAt: serverTimestamp(),
      });
    });

    batchDeltas.forEach((info, batchId) => {
      const nextQty = Math.max(0, info.batch.quantity - info.delta);
      wb.update(doc(db, 'businesses', businessId, 'batches', batchId), {
        quantity: nextQty,
        status: nextQty === 0 ? 'depleted' : info.batch.status,
        updatedAt: serverTimestamp(),
      });
    });

    await wb.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/sales/${saleId}`);
  }
}

export async function saveComboToFirestore(
  businessId: string,
  combo: ComboOffer
): Promise<void> {
  const ref = doc(db, 'businesses', businessId, 'combos', combo.id);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(
        ref,
        omitUndefined({
          name: combo.name,
          status: combo.status,
          comboPrice: combo.comboPrice,
          discountPct: combo.discountPct,
          estimatedProfit: combo.estimatedProfit,
          estimatedMarginPct: combo.estimatedMarginPct,
          startDate: combo.startDate,
          endDate: combo.endDate,
          belowMarginApproved: combo.belowMarginApproved,
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = combo;
      await setDoc(
        ref,
        omitUndefined({
          ...rest,
          businessId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${businessId}/combos/${combo.id}`);
  }
}

export async function updateBusinessSettingsInFirestore(
  businessId: string,
  updates: Partial<BusinessSettings>
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'businesses', businessId),
      omitUndefined({
        name: updates.name,
        tagline: updates.tagline,
        currency: updates.currency,
        expiryWarningDays: updates.expiryWarningDays,
        expiryCriticalDays: updates.expiryCriticalDays,
        slowMovingDays: updates.slowMovingDays,
        excessCoverageDays: updates.excessCoverageDays,
        minGrossMarginPct: updates.minGrossMarginPct,
        isDemo: updates.isDemo,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}`);
  }
}

export async function createSupplierInFirestore(
  businessId: string,
  input: Omit<Supplier, 'id' | 'businessId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const supId = cleanId('sup');
  try {
    await setDoc(
      doc(db, 'businesses', businessId, 'suppliers', supId),
      omitUndefined({
        businessId,
        name: input.name.trim(),
        contactPerson: input.contactPerson?.trim() || undefined,
        phone: input.phone?.trim() || undefined,
        email: input.email?.trim() || undefined,
        address: input.address?.trim() || undefined,
        paymentTerms: input.paymentTerms?.trim() || undefined,
        contactNote: input.contactNote?.trim() || undefined,
        isDemo: input.isDemo,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/suppliers/${supId}`);
  }
}

export async function updateSupplierInFirestore(
  businessId: string,
  supplierId: string,
  updates: Partial<Supplier>
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'businesses', businessId, 'suppliers', supplierId),
      omitUndefined({
        name: updates.name !== undefined ? updates.name.trim() : undefined,
        contactPerson: updates.contactPerson !== undefined ? updates.contactPerson.trim() : undefined,
        phone: updates.phone !== undefined ? updates.phone.trim() : undefined,
        email: updates.email !== undefined ? updates.email.trim() : undefined,
        address: updates.address !== undefined ? updates.address.trim() : undefined,
        paymentTerms: updates.paymentTerms !== undefined ? updates.paymentTerms.trim() : undefined,
        contactNote: updates.contactNote !== undefined ? updates.contactNote.trim() : undefined,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/suppliers/${supplierId}`);
  }
}

export async function deleteSupplierFromFirestore(
  businessId: string,
  supplierId: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'businesses', businessId, 'suppliers', supplierId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `businesses/${businessId}/suppliers/${supplierId}`);
  }
}

export async function saveNotificationStateInFirestore(
  businessId: string,
  notif: NotificationItem
): Promise<void> {
  const ref = doc(db, 'businesses', businessId, 'notifications', notif.id);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(
        ref,
        omitUndefined({
          read: notif.read,
          status: notif.status,
          acknowledgedAt: notif.acknowledgedAt,
          resolvedAt: notif.resolvedAt,
        })
      );
    } else {
      const { id: _id, createdAt: _c, ...rest } = notif;
      await setDoc(
        ref,
        omitUndefined({
          ...rest,
          businessId,
          createdAt: serverTimestamp(),
        })
      );
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${businessId}/notifications/${notif.id}`);
  }
}

export async function listUserBusinesses(uid: string): Promise<ShopSummary[]> {
  try {
    const q = query(collection(db, 'businesses'), where('ownerId', '==', uid), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name || 'TaazaOps Store'),
        tagline: String(data.tagline || ''),
        currency: String(data.currency || '₹'),
        isDemo: Boolean(data.isDemo),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'businesses');
  }
}

export async function createNewShopBusiness(
  user: User,
  input: { name: string; tagline?: string; currency: string; seedDemo: boolean }
): Promise<string> {
  const newBizId = `biz-${user.uid.slice(0, 10)}-${Date.now().toString(36)}`.replace(/[^a-zA-Z0-9_\-]/g, '-');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'businesses', newBizId), {
      id: newBizId,
      name: input.name.trim().slice(0, 120),
      tagline: (input.tagline?.trim() || 'Smarter Stock. Fresher Business.').slice(0, 200),
      ownerId: user.uid,
      currency: input.currency.trim() || '₹',
      expiryWarningDays: 14,
      expiryCriticalDays: 3,
      slowMovingDays: 30,
      excessCoverageDays: 45,
      minGrossMarginPct: 18,
      isDemo: input.seedDemo,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'businesses', newBizId, 'members', user.uid), {
      userId: user.uid,
      businessId: newBizId,
      role: 'owner',
      displayName: (user.displayName || user.email?.split('@')[0] || 'Shop Owner').slice(0, 120),
      joinedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', user.uid), {
      activeBusinessId: newBizId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    if (input.seedDemo) {
      await seedDemoIntoBusiness(newBizId, user.uid);
    }
    return newBizId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `businesses/${newBizId}`);
  }
}

export async function switchActiveBusinessInFirestore(
  uid: string,
  businessId: string
): Promise<void> {
  try {
    const bizSnap = await getDoc(doc(db, 'businesses', businessId));
    if (!bizSnap.exists()) {
      throw new Error('Selected shop location was not found or access is denied.');
    }
    await updateDoc(doc(db, 'users', uid), {
      activeBusinessId: businessId,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}
