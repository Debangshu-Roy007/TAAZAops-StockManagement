export type UserRole = 'owner' | 'manager' | 'staff';

export interface BusinessSettings {
  id: string;
  name: string;
  tagline: string;
  ownerId: string;
  currency: string;
  expiryWarningDays: number;
  expiryCriticalDays: number;
  slowMovingDays: number;
  excessCoverageDays: number;
  minGrossMarginPct: number;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ShopSummary {
  id: string;
  name: string;
  tagline: string;
  currency: string;
  isDemo: boolean;
}

export interface Supplier {
  id: string;
  businessId: string;
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  paymentTerms?: string;
  contactNote?: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  businessId: string;
  name: string;
  sku: string;
  barcode?: string;
  category: string;
  supplier: string;
  purchaseCost: number;
  sellingPrice: number;
  currentStock: number;
  minStockLevel: number;
  unit: string;
  description?: string;
  storageInfo?: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export type BatchStatus = 'active' | 'expired' | 'damaged' | 'depleted';

export interface StockBatch {
  id: string;
  businessId: string;
  productId: string;
  batchNumber: string;
  quantity: number;
  initialQuantity: number;
  purchaseDate: string;
  expiryDate?: string;
  notes?: string;
  status: BatchStatus;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export type MovementType = 'sale' | 'restock' | 'damage' | 'adjustment';

export interface StockMovement {
  id: string;
  businessId: string;
  productId: string;
  batchId: string;
  type: MovementType;
  quantityDelta: number;
  reason: string;
  referenceId?: string;
  createdBy: string;
  isDemo: boolean;
  createdAt: string;
}

export type PaymentMethod = 'cash' | 'card' | 'upi' | 'other';

export interface Sale {
  id: string;
  businessId: string;
  invoiceNumber: string;
  itemsCount: number;
  subtotal: number;
  discountAmount: number;
  totalRevenue: number;
  totalCost: number;
  grossProfit: number;
  grossMarginPct: number;
  paymentMethod: PaymentMethod;
  notes?: string;
  createdBy: string;
  isDemo: boolean;
  createdAt: string;
}

export interface SaleItem {
  id: string;
  businessId: string;
  saleId: string;
  productId: string;
  productName: string;
  batchId: string;
  batchNumber: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
  discount: number;
  lineTotal: number;
  lineProfit: number;
  isDemo: boolean;
  createdAt: string;
}

export type DamageReason = 'expired' | 'damaged' | 'spoiled' | 'recalled';

export interface DamageRecord {
  id: string;
  businessId: string;
  productId: string;
  productName: string;
  batchId: string;
  batchNumber: string;
  quantity: number;
  reason: DamageReason;
  estimatedLoss: number;
  reviewedBy: string;
  conditionNotes: string;
  isDemo: boolean;
  createdAt: string;
}

export type ComboStatus = 'suggested' | 'approved' | 'rejected';

export interface ComboOffer {
  id: string;
  businessId: string;
  name: string;
  status: ComboStatus;
  productIds: string[];
  itemsSummary: string;
  originalPrice: number;
  comboPrice: number;
  discountPct: number;
  combinedCost: number;
  estimatedProfit: number;
  estimatedMarginPct: number;
  reason: string;
  startDate?: string;
  endDate?: string;
  belowMarginApproved: boolean;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export type NotificationType =
  | 'expiry'
  | 'overdue'
  | 'low_stock'
  | 'slow_moving'
  | 'excess_stock'
  | 'combo';

export type PriorityLevel = 'high' | 'medium' | 'low';
export type NotificationStatus = 'open' | 'acknowledged' | 'resolved';

export interface NotificationItem {
  id: string;
  businessId: string;
  type: NotificationType;
  priority: PriorityLevel;
  title: string;
  message: string;
  relatedEntityId?: string;
  read: boolean;
  status: NotificationStatus;
  acknowledgedAt?: string;
  resolvedAt?: string;
  isDemo: boolean;
  createdAt: string;
}

export interface WorkspaceSnapshot {
  business: BusinessSettings;
  suppliers: Supplier[];
  products: Product[];
  batches: StockBatch[];
  stockMovements: StockMovement[];
  sales: Sale[];
  saleItems: SaleItem[];
  damageRecords: DamageRecord[];
  combos: ComboOffer[];
  notifications: NotificationItem[];
}

export type NavSection =
  | 'dashboard'
  | 'intelligence'
  | 'inventory'
  | 'suppliers'
  | 'expiry'
  | 'sales'
  | 'combos'
  | 'forecast'
  | 'assistant'
  | 'reports'
  | 'settings';
