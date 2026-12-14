import type {
  BusinessSettings,
  ComboOffer,
  NavSection,
  NotificationItem,
  Product,
  Sale,
  SaleItem,
  StockBatch,
  StockMovement,
  Supplier,
  WorkspaceSnapshot,
} from '../types/taaza';

export type ExpirySeverity = 'overdue' | 'critical' | 'warning' | 'healthy';

export interface ExpiryBatchAnalysis {
  batch: StockBatch;
  product: Product | undefined;
  daysRemaining: number | null;
  severity: ExpirySeverity;
  recommendedAction: string;
}

export type VelocityClass = 'fast' | 'normal' | 'slow' | 'excess';

export interface VelocityAnalysis {
  product: Product;
  unitsSoldInPeriod: number;
  recent7DaysUnits: number;
  priorPeriodUnits: number;
  trend: 'rising' | 'steady' | 'declining' | 'none';
  dailyRate: number;
  oldestBatchAgeDays: number;
  daysOfCoverage: number | null;
  classification: VelocityClass;
  explanation: string;
}

export interface FefoAllocationSlice {
  batch: StockBatch;
  quantityAllocated: number;
}

export interface FefoAllocationResult {
  ok: boolean;
  error?: string;
  slices: FefoAllocationSlice[];
  availableSellableStock: number;
}

export interface DemandForecastItem {
  product: Product;
  historicalUnits30d: number;
  recent7dUnits: number;
  saleCount: number;
  hasSufficientHistory: boolean;
  isDemoBaseline: boolean;
  predicted7dDemand: number | null;
  predicted14dDemand: number | null;
  confidence: 'high' | 'medium' | 'low' | 'insufficient';
  suggestedRestockQty: number;
  explanation: string;
}

export function getDaysBetween(fromIso: string, toIso: string): number {
  const start = new Date(fromIso);
  const end = new Date(toIso);
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
}

export function getDaysUntil(dateStr?: string): number | null {
  if (!dateStr || !dateStr.trim()) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(dateStr);
  if (Number.isNaN(target.getTime())) return null;
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function isBatchSellable(batch: StockBatch): boolean {
  if (batch.status !== 'active' || batch.quantity <= 0) return false;
  const days = getDaysUntil(batch.expiryDate);
  if (days !== null && days < 0) return false;
  return true;
}

export function allocateFefoBatches(
  product: Product,
  batches: StockBatch[],
  requestedQty: number
): FefoAllocationResult {
  if (requestedQty <= 0) {
    return { ok: false, error: 'Quantity must be greater than zero.', slices: [], availableSellableStock: 0 };
  }

  const eligible = batches
    .filter((b) => b.productId === product.id && isBatchSellable(b))
    .sort((a, b) => {
      if (a.expiryDate && b.expiryDate) {
        const diff = a.expiryDate.localeCompare(b.expiryDate);
        if (diff !== 0) return diff;
      } else if (a.expiryDate && !b.expiryDate) {
        return -1;
      } else if (!a.expiryDate && b.expiryDate) {
        return 1;
      }
      return a.purchaseDate.localeCompare(b.purchaseDate);
    });

  const availableSellableStock = eligible.reduce((sum, b) => sum + b.quantity, 0);

  if (requestedQty > availableSellableStock) {
    return {
      ok: false,
      error: `Only ${availableSellableStock} ${product.unit} of non-expired, undamaged stock available for ${product.name}.`,
      slices: [],
      availableSellableStock,
    };
  }

  let remaining = requestedQty;
  const slices: FefoAllocationSlice[] = [];

  for (const batch of eligible) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, batch.quantity);
    if (take > 0) {
      slices.push({ batch, quantityAllocated: take });
      remaining -= take;
    }
  }

  return { ok: true, slices, availableSellableStock };
}

export function analyzeExpiryBatches(
  batches: StockBatch[],
  products: Product[],
  settings: BusinessSettings
): ExpiryBatchAnalysis[] {
  const productMap = new Map(products.map((p) => [p.id, p]));

  return batches
    .filter((b) => b.quantity > 0 && b.status !== 'depleted' && b.status !== 'damaged')
    .map((batch): ExpiryBatchAnalysis => {
      const product = productMap.get(batch.productId);
      const daysRemaining = getDaysUntil(batch.expiryDate);

      let severity: ExpirySeverity = 'healthy';
      let recommendedAction = 'Normal shelf monitoring; follow FEFO dispatch order.';

      if (batch.status === 'expired' || (daysRemaining !== null && daysRemaining < 0)) {
        severity = 'overdue';
        recommendedAction =
          'Do NOT sell. Quarantine batch immediately, inspect physical condition, and log a waste/expired removal.';
      } else if (daysRemaining !== null && daysRemaining <= settings.expiryCriticalDays) {
        severity = 'critical';
        recommendedAction =
          `High-priority human inspection required (${daysRemaining === 0 ? 'expires today' : `${daysRemaining}d left`}). Verify seal, freshness, and storage temperature before prioritizing FEFO sale or markdown.`;
      } else if (daysRemaining !== null && daysRemaining <= settings.expiryWarningDays) {
        severity = 'warning';
        recommendedAction =
          `Approaching expiry (${daysRemaining}d left). Inspect condition, keep at front of display, and consider pairing in a combo if slow-moving.`;
      }

      return {
        batch,
        product,
        daysRemaining,
        severity,
        recommendedAction,
      };
    })
    .sort((a, b) => {
      if (a.daysRemaining === null && b.daysRemaining === null) return 0;
      if (a.daysRemaining === null) return 1;
      if (b.daysRemaining === null) return -1;
      return a.daysRemaining - b.daysRemaining;
    });
}

export function analyzeProductVelocity(
  products: Product[],
  batches: StockBatch[],
  saleItems: SaleItem[],
  settings: BusinessSettings,
  periodDays = settings.slowMovingDays
): VelocityAnalysis[] {
  const nowIso = new Date().toISOString();
  const cutoffMs = Date.now() - periodDays * 86400000;
  const recent7Ms = Date.now() - 7 * 86400000;

  return products.map((product): VelocityAnalysis => {
    const prodSales = saleItems.filter(
      (item) => item.productId === product.id && new Date(item.createdAt).getTime() >= cutoffMs
    );

    const unitsSoldInPeriod = prodSales.reduce((s, item) => s + item.quantity, 0);
    const recent7DaysUnits = prodSales
      .filter((item) => new Date(item.createdAt).getTime() >= recent7Ms)
      .reduce((s, item) => s + item.quantity, 0);
    const priorPeriodUnits = Math.max(0, unitsSoldInPeriod - recent7DaysUnits);

    const dailyRate = periodDays > 0 ? unitsSoldInPeriod / periodDays : 0;
    const daysOfCoverage = dailyRate > 0 ? Math.round(product.currentStock / dailyRate) : null;

    const prodBatches = batches.filter((b) => b.productId === product.id && b.quantity > 0 && b.status === 'active');
    const oldestBatchAgeDays = prodBatches.reduce((maxAge, b) => {
      const age = Math.max(0, getDaysBetween(b.purchaseDate, nowIso));
      return Math.max(maxAge, age);
    }, 0);

    const recentRate = recent7DaysUnits / 7;
    const priorDays = Math.max(1, periodDays - 7);
    const priorRate = priorPeriodUnits / priorDays;

    let trend: VelocityAnalysis['trend'] = 'none';
    if (unitsSoldInPeriod > 0) {
      if (recentRate > priorRate * 1.2) trend = 'rising';
      else if (recentRate < priorRate * 0.75) trend = 'declining';
      else trend = 'steady';
    }

    let classification: VelocityClass = 'normal';
    let explanation = '';

    if (
      product.currentStock > 0 &&
      ((daysOfCoverage !== null && daysOfCoverage >= settings.excessCoverageDays) ||
        (unitsSoldInPeriod === 0 && oldestBatchAgeDays >= 14 && product.currentStock >= product.minStockLevel * 2) ||
        (dailyRate < 0.15 && product.currentStock >= product.minStockLevel * 3))
    ) {
      classification = 'excess';
      explanation =
        unitsSoldInPeriod === 0
          ? `0 units sold in ${periodDays} days while holding ${product.currentStock} ${product.unit} (oldest batch ${oldestBatchAgeDays}d old, ${Math.round(product.currentStock / Math.max(1, product.minStockLevel))}x min stock).`
          : `Estimated ${daysOfCoverage} days of stock coverage at ${dailyRate.toFixed(2)} ${product.unit}/day (${unitsSoldInPeriod} sold in ${periodDays}d vs ${product.currentStock} in stock), exceeding ${settings.excessCoverageDays}-day threshold.`;
    } else if (
      product.currentStock > 0 &&
      ((daysOfCoverage !== null && daysOfCoverage > settings.slowMovingDays) ||
        (dailyRate < 0.35 && product.currentStock > product.minStockLevel) ||
        (unitsSoldInPeriod === 0 && oldestBatchAgeDays >= 10))
    ) {
      classification = 'slow';
      explanation =
        unitsSoldInPeriod === 0
          ? `No sales recorded in the past ${periodDays} days; ${product.currentStock} ${product.unit} on hand (oldest batch ${oldestBatchAgeDays}d old).`
          : `Low turnover rate (${dailyRate.toFixed(2)} ${product.unit}/day, ${unitsSoldInPeriod} sold in ${periodDays}d) leaves ~${daysOfCoverage} days of stock coverage.`;
    } else if (dailyRate >= 0.75 || (daysOfCoverage !== null && daysOfCoverage <= 12 && unitsSoldInPeriod >= 6)) {
      classification = 'fast';
      explanation = `High velocity at ${dailyRate.toFixed(2)} ${product.unit}/day (${unitsSoldInPeriod} sold in ${periodDays}d; ${recent7DaysUnits} in last 7d). Current stock covers ~${daysOfCoverage ?? 0} days.`;
    } else {
      classification = 'normal';
      explanation =
        unitsSoldInPeriod > 0
          ? `Balanced turnover of ${unitsSoldInPeriod} ${product.unit} in ${periodDays}d (${dailyRate.toFixed(2)}/day) with ~${daysOfCoverage ?? 0} days of coverage.`
          : `Recently stocked or low-volume staple (${product.currentStock} ${product.unit} on hand; batch age ${oldestBatchAgeDays}d) within normal holding limits.`;
    }

    return {
      product,
      unitsSoldInPeriod,
      recent7DaysUnits,
      priorPeriodUnits,
      trend,
      dailyRate,
      oldestBatchAgeDays,
      daysOfCoverage,
      classification,
      explanation,
    };
  });
}

export interface PurchasePattern {
  pairKey: string;
  productA: Product;
  productB: Product;
  coOccurrenceCount: number;
  totalTransactions: number;
  supportPct: number;
  confidenceAToBPct: number;
  confidenceBToAPct: number;
  lift: number;
  evidenceSummary: string;
}

export function analyzePurchasePatterns(
  sales: Sale[],
  saleItems: SaleItem[],
  products: Product[]
): PurchasePattern[] {
  const productMap = new Map(products.map((p) => [p.id, p]));
  const basketsBySale = new Map<string, Set<string>>();

  for (const s of sales) {
    basketsBySale.set(s.id, new Set<string>());
  }
  for (const item of saleItems) {
    if (!productMap.has(item.productId)) continue;
    const basket = basketsBySale.get(item.saleId) || new Set<string>();
    basket.add(item.productId);
    basketsBySale.set(item.saleId, basket);
  }

  const nonEmptyBaskets = Array.from(basketsBySale.values()).filter((set) => set.size > 0);
  const totalTransactions = nonEmptyBaskets.length;
  if (totalTransactions < 2) {
    return [];
  }

  const singleCounts = new Map<string, number>();
  const pairCounts = new Map<string, { idA: string; idB: string; count: number }>();

  for (const basket of nonEmptyBaskets) {
    const ids = Array.from(basket).sort();
    for (const id of ids) {
      singleCounts.set(id, (singleCounts.get(id) || 0) + 1);
    }
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const idA = ids[i];
        const idB = ids[j];
        const key = `${idA}|${idB}`;
        const prev = pairCounts.get(key) || { idA, idB, count: 0 };
        prev.count += 1;
        pairCounts.set(key, prev);
      }
    }
  }

  const patterns: PurchasePattern[] = [];

  for (const [pairKey, entry] of pairCounts.entries()) {
    if (entry.count < 2) continue;
    const productA = productMap.get(entry.idA);
    const productB = productMap.get(entry.idB);
    if (!productA || !productB) continue;

    const countA = singleCounts.get(entry.idA) || 1;
    const countB = singleCounts.get(entry.idB) || 1;
    const pAB = entry.count / totalTransactions;
    const pA = countA / totalTransactions;
    const pB = countB / totalTransactions;

    const supportPct = Number((pAB * 100).toFixed(1));
    const confidenceAToBPct = Number(((entry.count / countA) * 100).toFixed(1));
    const confidenceBToAPct = Number(((entry.count / countB) * 100).toFixed(1));
    const lift = pA * pB > 0 ? Number((pAB / (pA * pB)).toFixed(2)) : 1;

    patterns.push({
      pairKey,
      productA,
      productB,
      coOccurrenceCount: entry.count,
      totalTransactions,
      supportPct,
      confidenceAToBPct,
      confidenceBToAPct,
      lift,
      evidenceSummary: `Purchased together in ${entry.count} of ${totalTransactions} invoices (${supportPct}% support, ${lift}x lift).`,
    });
  }

  return patterns.sort((a, b) => {
    if (b.coOccurrenceCount !== a.coOccurrenceCount) {
      return b.coOccurrenceCount - a.coOccurrenceCount;
    }
    return b.lift - a.lift;
  });
}

const COMPATIBLE_PAIRINGS: Array<{
  keywordsA: string[];
  keywordsB: string[];
  title: string;
  synergyNote: string;
}> = [
  {
    keywordsA: ['tea', 'coffee'],
    keywordsB: ['biscuit', 'bread', 'cookie', 'rusk'],
    title: 'Tea & Bakery Pairing Bundle',
    synergyNote: 'Classic tea-time basket pairing boosts slow bakery/snack sell-through.',
  },
  {
    keywordsA: ['rice', 'flour', 'atta'],
    keywordsB: ['spice', 'masala', 'oil', 'turmeric'],
    title: 'Everyday Kitchen Essentials Combo',
    synergyNote: 'Customers buying staple grains frequently restock cooking oils and spices together.',
  },
  {
    keywordsA: ['milk', 'curd', 'yogurt'],
    keywordsB: ['bread', 'juice', 'honey', 'biscuit'],
    title: 'Breakfast & Chilled Value Pack',
    synergyNote: 'Morning dairy shoppers pair well with bread or juice on the same trip.',
  },
  {
    keywordsA: ['oil', 'cooking'],
    keywordsB: ['spice', 'masala', 'rice'],
    title: 'Pantry Flavor & Cooking Combo',
    synergyNote: 'Bundles high-demand cooking oil with slow-moving spice blends.',
  },
];

function matchKeywords(name: string, category: string, keywords: string[]): boolean {
  const hay = `${name} ${category}`.toLowerCase();
  return keywords.some((k) => hay.includes(k));
}

function buildComboCandidate(
  business: BusinessSettings,
  prodA: Product,
  prodB: Product,
  name: string,
  reason: string,
  nowIso: string
): ComboOffer | null {
  const originalPrice = Number((prodA.sellingPrice + prodB.sellingPrice).toFixed(2));
  const combinedCost = Number((prodA.purchaseCost + prodB.purchaseCost).toFixed(2));
  if (originalPrice <= 0) return null;

  const maxDiscountPriceForMinMargin =
    business.minGrossMarginPct < 100
      ? combinedCost / (1 - business.minGrossMarginPct / 100)
      : originalPrice;

  let proposedPrice = Math.round(originalPrice * 0.9);
  if (proposedPrice < maxDiscountPriceForMinMargin && maxDiscountPriceForMinMargin < originalPrice) {
    proposedPrice = Math.ceil(maxDiscountPriceForMinMargin);
  }
  if (proposedPrice >= originalPrice) {
    proposedPrice = Math.max(combinedCost + 1, Math.round(originalPrice * 0.94));
  }

  const estimatedProfit = Number((proposedPrice - combinedCost).toFixed(2));
  const estimatedMarginPct =
    proposedPrice > 0 ? Number(((estimatedProfit / proposedPrice) * 100).toFixed(1)) : 0;
  const discountPct = Number((((originalPrice - proposedPrice) / originalPrice) * 100).toFixed(1));

  return {
    id: `combo-gen-${prodA.id}-${prodB.id}`.replace(/[^a-zA-Z0-9_\-]/g, '-'),
    businessId: business.id,
    name,
    status: 'suggested',
    productIds: [prodA.id, prodB.id],
    itemsSummary: `${prodA.name} + ${prodB.name}`,
    originalPrice,
    comboPrice: proposedPrice,
    discountPct,
    combinedCost,
    estimatedProfit,
    estimatedMarginPct,
    reason,
    belowMarginApproved: false,
    isDemo: business.isDemo,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function generateSmartComboRecommendations(
  snapshot: WorkspaceSnapshot
): ComboOffer[] {
  const { business, products, batches, sales, saleItems, combos } = snapshot;
  const velocities = analyzeProductVelocity(products, batches, saleItems, business);
  const velocityMap = new Map(velocities.map((v) => [v.product.id, v]));
  const expiryList = analyzeExpiryBatches(batches, products, business);
  const patterns = analyzePurchasePatterns(sales, saleItems, products);

  const approachingExpiryProductIds = new Set(
    expiryList
      .filter((e) => e.severity === 'critical' || e.severity === 'warning')
      .map((e) => e.batch.productId)
  );

  const existingPairKeys = new Set(
    combos.map((c) => [...c.productIds].sort().join('|'))
  );

  const suggestions: ComboOffer[] = [];
  const nowIso = new Date().toISOString();

  // Priority 1: Co-occurrence patterns verified from actual invoices
  for (const pattern of patterns) {
    if (existingPairKeys.has(pattern.pairKey)) continue;
    if (pattern.productA.currentStock <= 0 || pattern.productB.currentStock <= 0) continue;

    const velA = velocityMap.get(pattern.productA.id);
    const velB = velocityMap.get(pattern.productB.id);
    const hasSlowOrExpiring =
      velA?.classification === 'slow' ||
      velA?.classification === 'excess' ||
      velB?.classification === 'slow' ||
      velB?.classification === 'excess' ||
      approachingExpiryProductIds.has(pattern.productA.id) ||
      approachingExpiryProductIds.has(pattern.productB.id);

    if (!hasSlowOrExpiring && pattern.lift < 1.0) continue;

    const combo = buildComboCandidate(
      business,
      pattern.productA,
      pattern.productB,
      `${pattern.productA.name.split(' ')[0]} & ${pattern.productB.name.split(' ')[0]} Basket Pair`,
      `${pattern.evidenceSummary} ${hasSlowOrExpiring ? 'Includes slow/expiring stock to accelerate sell-through.' : 'High customer co-purchase affinity.'} Estimate only — verify margin before publishing.`,
      nowIso
    );

    if (combo) {
      existingPairKeys.add(pattern.pairKey);
      suggestions.push(combo);
      if (suggestions.length >= 4) return suggestions;
    }
  }

  // Priority 2: Velocity & expiry complementary pairings
  const anchors = velocities.filter(
    (v) => (v.classification === 'fast' || v.classification === 'normal') && v.product.currentStock > 0
  );
  const targets = velocities.filter(
    (v) =>
      (v.classification === 'slow' ||
        v.classification === 'excess' ||
        approachingExpiryProductIds.has(v.product.id)) &&
      v.product.currentStock > 0
  );

  for (const anchor of anchors) {
    for (const target of targets) {
      if (anchor.product.id === target.product.id) continue;
      const pairKey = [anchor.product.id, target.product.id].sort().join('|');
      if (existingPairKeys.has(pairKey)) continue;

      const matchedRule = COMPATIBLE_PAIRINGS.find(
        (rule) =>
          (matchKeywords(anchor.product.name, anchor.product.category, rule.keywordsA) &&
            matchKeywords(target.product.name, target.product.category, rule.keywordsB)) ||
          (matchKeywords(target.product.name, target.product.category, rule.keywordsA) &&
            matchKeywords(anchor.product.name, anchor.product.category, rule.keywordsB))
      );

      if (!matchedRule && anchor.product.category !== target.product.category) {
        continue;
      }

      const targetReason = approachingExpiryProductIds.has(target.product.id)
        ? 'has stock approaching expiry (safe & inspected condition required)'
        : target.classification === 'excess'
          ? `carries excess stock (${target.product.currentStock} ${target.product.unit})`
          : `is slow-moving (${target.unitsSoldInPeriod} sold in ${business.slowMovingDays}d)`;

      const name = matchedRule
        ? `${matchedRule.title}: ${anchor.product.name.split(' ')[0]} + ${target.product.name.split(' ')[0]}`
        : `${anchor.product.name.split(' ')[0]} & ${target.product.name.split(' ')[0]} Saver Combo`;

      const combo = buildComboCandidate(
        business,
        anchor.product,
        target.product,
        name,
        `${matchedRule?.synergyNote || 'Complementary grocery pairing.'} Pairs ${anchor.product.name} (${anchor.unitsSoldInPeriod} sold/${business.slowMovingDays}d) with ${target.product.name}, which ${targetReason}. Estimate only — not guaranteed sales.`,
        nowIso
      );

      if (combo) {
        existingPairKeys.add(pairKey);
        suggestions.push(combo);
        if (suggestions.length >= 4) return suggestions;
      }
    }
  }

  return suggestions;
}

export function generateDemandForecasts(
  products: Product[],
  saleItems: SaleItem[],
  isDemo: boolean
): DemandForecastItem[] {
  const cutoff30 = Date.now() - 30 * 86400000;
  const cutoff7 = Date.now() - 7 * 86400000;

  return products.map((product): DemandForecastItem => {
    const items = saleItems.filter(
      (s) => s.productId === product.id && new Date(s.createdAt).getTime() >= cutoff30
    );
    const historicalUnits30d = items.reduce((sum, s) => sum + s.quantity, 0);
    const recent7dUnits = items
      .filter((s) => new Date(s.createdAt).getTime() >= cutoff7)
      .reduce((sum, s) => sum + s.quantity, 0);
    const saleCount = items.length;

    const hasSufficientHistory = saleCount >= 2 && historicalUnits30d > 0;

    if (!hasSufficientHistory) {
      if (isDemo && historicalUnits30d === 0) {
        const baseline7d = Math.max(2, Math.round(product.minStockLevel * 0.25));
        const baseline14d = baseline7d * 2;
        const suggestedRestockQty = Math.max(0, Math.ceil(baseline14d + product.minStockLevel - product.currentStock));
        return {
          product,
          historicalUnits30d,
          recent7dUnits,
          saleCount,
          hasSufficientHistory: false,
          isDemoBaseline: true,
          predicted7dDemand: baseline7d,
          predicted14dDemand: baseline14d,
          confidence: 'insufficient',
          suggestedRestockQty,
          explanation:
            'Insufficient sales history. Showing a labelled demo baseline estimate derived from minimum stock level until real transactions accumulate.',
        };
      }

      return {
        product,
        historicalUnits30d,
        recent7dUnits,
        saleCount,
        hasSufficientHistory: false,
        isDemoBaseline: false,
        predicted7dDemand: null,
        predicted14dDemand: null,
        confidence: 'insufficient',
        suggestedRestockQty: Math.max(0, product.minStockLevel - product.currentStock),
        explanation:
          'Insufficient sales history (fewer than 2 recorded transactions in the last 30 days). Record more sales to unlock demand projections.',
      };
    }

    // Weighted baseline: 60% recent 7-day weekly pace + 40% 30-day weekly average
    const avgWeekly30d = (historicalUnits30d / 30) * 7;
    const weightedWeekly = recent7dUnits > 0 ? recent7dUnits * 0.6 + avgWeekly30d * 0.4 : avgWeekly30d;

    const predicted7dDemand = Math.max(1, Math.round(weightedWeekly));
    const predicted14dDemand = Math.max(2, Math.round(weightedWeekly * 2));
    const suggestedRestockQty = Math.max(
      0,
      Math.ceil(predicted14dDemand + product.minStockLevel - product.currentStock)
    );

    const confidence: DemandForecastItem['confidence'] =
      saleCount >= 4 ? 'high' : saleCount >= 2 ? 'medium' : 'low';

    return {
      product,
      historicalUnits30d,
      recent7dUnits,
      saleCount,
      hasSufficientHistory: true,
      isDemoBaseline: false,
      predicted7dDemand,
      predicted14dDemand,
      confidence,
      suggestedRestockQty,
      explanation: `Weighted baseline from ${saleCount} transactions (${historicalUnits30d} units/30d, ${recent7dUnits} units in last 7d). Target buffer covers 14-day demand (${predicted14dDemand}) plus minimum stock (${product.minStockLevel}).`,
    };
  });
}

export function deriveLiveNotifications(snapshot: WorkspaceSnapshot): NotificationItem[] {
  const { business, products, batches, combos } = snapshot;
  const expiryList = analyzeExpiryBatches(batches, products, business);
  const velocities = analyzeProductVelocity(products, batches, snapshot.saleItems, business);
  const items: NotificationItem[] = [];
  const nowIso = new Date().toISOString();

  for (const e of expiryList) {
    if (e.severity === 'overdue') {
      items.push({
        id: `live-overdue-${e.batch.id}`,
        businessId: business.id,
        type: 'overdue',
        priority: 'high',
        title: `Overdue batch: ${e.product?.name ?? 'Product'} (${e.batch.batchNumber})`,
        message: `${e.batch.quantity} ${e.product?.unit ?? 'units'} past expiry date (${e.batch.expiryDate}). Quarantine and inspect before write-off.`,
        relatedEntityId: e.batch.id,
        read: false,
        status: 'open',
        isDemo: business.isDemo,
        createdAt: nowIso,
      });
    } else if (e.severity === 'critical') {
      items.push({
        id: `live-critical-${e.batch.id}`,
        businessId: business.id,
        type: 'expiry',
        priority: 'high',
        title: `Critical expiry (${e.daysRemaining}d): ${e.product?.name ?? 'Product'}`,
        message: `Batch ${e.batch.batchNumber} (${e.batch.quantity} ${e.product?.unit ?? 'units'}) expires in ${e.daysRemaining} day(s). Human condition review required.`,
        relatedEntityId: e.batch.id,
        read: false,
        status: 'open',
        isDemo: business.isDemo,
        createdAt: nowIso,
      });
    }
  }

  for (const p of products) {
    if (p.currentStock <= p.minStockLevel) {
      items.push({
        id: `live-low-${p.id}`,
        businessId: business.id,
        type: 'low_stock',
        priority: p.currentStock === 0 ? 'high' : 'medium',
        title: `Low stock: ${p.name}`,
        message: `${p.currentStock} ${p.unit} remaining (minimum threshold: ${p.minStockLevel} ${p.unit}).`,
        relatedEntityId: p.id,
        read: false,
        status: 'open',
        isDemo: business.isDemo,
        createdAt: nowIso,
      });
    }
  }

  for (const v of velocities) {
    if (v.classification === 'excess') {
      items.push({
        id: `live-excess-${v.product.id}`,
        businessId: business.id,
        type: 'excess_stock',
        priority: 'medium',
        title: `Excess stock: ${v.product.name}`,
        message: v.explanation,
        relatedEntityId: v.product.id,
        read: false,
        status: 'open',
        isDemo: business.isDemo,
        createdAt: nowIso,
      });
    } else if (v.classification === 'slow') {
      items.push({
        id: `live-slow-${v.product.id}`,
        businessId: business.id,
        type: 'slow_moving',
        priority: 'low',
        title: `Slow-moving item: ${v.product.name}`,
        message: v.explanation,
        relatedEntityId: v.product.id,
        read: false,
        status: 'open',
        isDemo: business.isDemo,
        createdAt: nowIso,
      });
    }
  }

  const pendingCombos = combos.filter((c) => c.status === 'suggested');
  if (pendingCombos.length > 0) {
    items.push({
      id: `live-combos-pending`,
      businessId: business.id,
      type: 'combo',
      priority: 'low',
      title: `${pendingCombos.length} smart combo offer(s) awaiting review`,
      message: `Review estimated gross profit and approve or customize combo dates before publishing.`,
      relatedEntityId: pendingCombos[0].id,
      read: false,
      status: 'open',
      isDemo: business.isDemo,
      createdAt: nowIso,
    });
  }

  return items;
}

export interface SupplierPurchaseEvent {
  batchId: string;
  batchNumber: string;
  productId: string;
  productName: string;
  unit: string;
  quantity: number;
  unitCost: number;
  estimatedCost: number;
  purchaseDate: string;
  expiryDate?: string;
  status: StockBatch['status'];
}

export interface SupplierMetrics {
  supplier: Supplier;
  suppliedProducts: Product[];
  totalSkus: number;
  totalUnitsOnHand: number;
  stockCostValue: number;
  purchaseHistory: SupplierPurchaseEvent[];
  totalPurchasedUnits: number;
  totalPurchaseSpend: number;
  avgUnitCost: number;
  lastPurchaseDate: string | null;
}

export function analyzeSupplierMetrics(
  suppliers: Supplier[],
  products: Product[],
  batches: StockBatch[],
  _stockMovements?: StockMovement[]
): SupplierMetrics[] {
  const productMap = new Map(products.map((p) => [p.id, p]));

  return suppliers.map((supplier) => {
    const normalizedName = supplier.name.trim().toLowerCase();
    const suppliedProducts = products.filter(
      (p) => p.supplier.trim().toLowerCase() === normalizedName
    );
    const productIds = new Set(suppliedProducts.map((p) => p.id));

    const totalUnitsOnHand = suppliedProducts.reduce((sum, p) => sum + p.currentStock, 0);
    const stockCostValue = Number(
      suppliedProducts.reduce((sum, p) => sum + p.currentStock * p.purchaseCost, 0).toFixed(2)
    );

    const purchaseHistory: SupplierPurchaseEvent[] = batches
      .filter((b) => productIds.has(b.productId))
      .map((b) => {
        const prod = productMap.get(b.productId)!;
        const unitCost = prod?.purchaseCost ?? 0;
        const estimatedCost = Number((b.initialQuantity * unitCost).toFixed(2));
        return {
          batchId: b.id,
          batchNumber: b.batchNumber,
          productId: b.productId,
          productName: prod?.name ?? 'Unknown Product',
          unit: prod?.unit ?? 'units',
          quantity: b.initialQuantity,
          unitCost,
          estimatedCost,
          purchaseDate: b.purchaseDate,
          expiryDate: b.expiryDate,
          status: b.status,
        };
      })
      .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));

    const totalPurchasedUnits = purchaseHistory.reduce((sum, e) => sum + e.quantity, 0);
    const totalPurchaseSpend = Number(
      purchaseHistory.reduce((sum, e) => sum + e.estimatedCost, 0).toFixed(2)
    );
    const avgUnitCost =
      totalPurchasedUnits > 0
        ? Number((totalPurchaseSpend / totalPurchasedUnits).toFixed(2))
        : 0;
    const lastPurchaseDate = purchaseHistory.length > 0 ? purchaseHistory[0].purchaseDate : null;

    return {
      supplier,
      suppliedProducts,
      totalSkus: suppliedProducts.length,
      totalUnitsOnHand,
      stockCostValue,
      purchaseHistory,
      totalPurchasedUnits,
      totalPurchaseSpend,
      avgUnitCost,
      lastPurchaseDate,
    };
  });
}

export interface DailyIntelligenceAction {
  id: string;
  priority: 'high' | 'medium' | 'low';
  category: 'expiry' | 'low_stock' | 'slow_moving' | 'excess_stock' | 'combos' | 'sales';
  title: string;
  actionText: string;
  evidence: string;
  targetSection: NavSection;
}

export interface DailyIntelligenceReport {
  generatedAt: string;
  shopName: string;
  currency: string;
  isDemo: boolean;
  expiryRisks: {
    overdueCount: number;
    criticalCount: number;
    warningCount: number;
    atRiskUnits: number;
    atRiskCostValue: number;
    items: ExpiryBatchAnalysis[];
  };
  slowMovingStock: {
    count: number;
    tiedUpCostValue: number;
    items: VelocityAnalysis[];
  };
  lowInventory: {
    count: number;
    outOfStockCount: number;
    items: Array<{ product: Product; deficit: number }>;
  };
  potentialExcessStock: {
    count: number;
    tiedUpCostValue: number;
    items: VelocityAnalysis[];
  };
  comboOpportunities: {
    pendingCount: number;
    approvedCount: number;
    topPatterns: PurchasePattern[];
    suggestedCombos: ComboOffer[];
  };
  salesPerformance: {
    totalRecordedSales: number;
    recent7dCount: number;
    recent7dRevenue: number;
    recent7dGrossProfit: number;
    prior7dCount: number;
    prior7dRevenue: number;
    revenueDeltaPct: number | null;
    overallGrossMarginPct: number | null;
    topProductByRevenue: { productName: string; units: number; revenue: number } | null;
  };
  suggestedActions: DailyIntelligenceAction[];
}

export function buildDailyIntelligenceReport(
  snapshot: WorkspaceSnapshot
): DailyIntelligenceReport {
  const { business, products, batches, sales, saleItems, combos } = snapshot;
  const nowIso = new Date().toISOString();
  const productMap = new Map(products.map((p) => [p.id, p]));

  const expiryAll = analyzeExpiryBatches(batches, products, business);
  const expiryRiskItems = expiryAll.filter((e) => e.severity !== 'healthy');
  const overdueCount = expiryRiskItems.filter((e) => e.severity === 'overdue').length;
  const criticalCount = expiryRiskItems.filter((e) => e.severity === 'critical').length;
  const warningCount = expiryRiskItems.filter((e) => e.severity === 'warning').length;
  const atRiskUnits = expiryRiskItems.reduce((sum, e) => sum + e.batch.quantity, 0);
  const atRiskCostValue = Number(
    expiryRiskItems
      .reduce((sum, e) => sum + e.batch.quantity * (e.product?.purchaseCost ?? 0), 0)
      .toFixed(2)
  );

  const velocities = analyzeProductVelocity(products, batches, saleItems, business);
  const slowItems = velocities.filter((v) => v.classification === 'slow');
  const excessItems = velocities.filter((v) => v.classification === 'excess');

  const slowCostValue = Number(
    slowItems
      .reduce((sum, v) => sum + v.product.currentStock * v.product.purchaseCost, 0)
      .toFixed(2)
  );
  const excessCostValue = Number(
    excessItems
      .reduce((sum, v) => sum + v.product.currentStock * v.product.purchaseCost, 0)
      .toFixed(2)
  );

  const lowInventoryItems = products
    .filter((p) => p.currentStock <= p.minStockLevel)
    .map((p) => ({
      product: p,
      deficit: Math.max(0, p.minStockLevel - p.currentStock),
    }))
    .sort((a, b) => a.product.currentStock - b.product.currentStock);

  const topPatterns = analyzePurchasePatterns(sales, saleItems, products);
  const suggestedCombos = combos.filter((c) => c.status === 'suggested');
  const approvedCombos = combos.filter((c) => c.status === 'approved');

  // Sales comparison: recent 7 days vs prior 7 days (day -14 to -7)
  const nowMs = Date.now();
  const cutoff7Ms = nowMs - 7 * 86400000;
  const cutoff14Ms = nowMs - 14 * 86400000;

  const recent7Sales = sales.filter((s) => new Date(s.createdAt).getTime() >= cutoff7Ms);
  const prior7Sales = sales.filter((s) => {
    const t = new Date(s.createdAt).getTime();
    return t >= cutoff14Ms && t < cutoff7Ms;
  });

  const recent7dRevenue = Number(recent7Sales.reduce((s, x) => s + x.totalRevenue, 0).toFixed(2));
  const recent7dGrossProfit = Number(recent7Sales.reduce((s, x) => s + x.grossProfit, 0).toFixed(2));
  const prior7dRevenue = Number(prior7Sales.reduce((s, x) => s + x.totalRevenue, 0).toFixed(2));
  const revenueDeltaPct =
    prior7dRevenue > 0
      ? Number((((recent7dRevenue - prior7dRevenue) / prior7dRevenue) * 100).toFixed(1))
      : null;

  const totalRevenueAll = sales.reduce((s, x) => s + x.totalRevenue, 0);
  const totalProfitAll = sales.reduce((s, x) => s + x.grossProfit, 0);
  const overallGrossMarginPct =
    totalRevenueAll > 0 ? Number(((totalProfitAll / totalRevenueAll) * 100).toFixed(1)) : null;

  const productRevMap = new Map<string, { productName: string; units: number; revenue: number }>();
  for (const item of saleItems) {
    const pName = productMap.get(item.productId)?.name ?? item.productName;
    const prev = productRevMap.get(item.productId) || { productName: pName, units: 0, revenue: 0 };
    prev.units += item.quantity;
    prev.revenue = Number((prev.revenue + item.lineTotal).toFixed(2));
    productRevMap.set(item.productId, prev);
  }
  const topProductByRevenue =
    Array.from(productRevMap.values()).sort((a, b) => b.revenue - a.revenue)[0] || null;

  const suggestedActions: DailyIntelligenceAction[] = [];

  if (overdueCount > 0) {
    const first = expiryRiskItems.find((e) => e.severity === 'overdue')!;
    suggestedActions.push({
      id: 'act-overdue',
      priority: 'high',
      category: 'expiry',
      title: `Quarantine ${overdueCount} overdue batch(es) immediately`,
      actionText: 'Inspect physical seals and record a verified waste/expired write-off so FEFO never sells expired stock.',
      evidence: `${overdueCount} overdue batch(es) holding ${expiryRiskItems.filter((e) => e.severity === 'overdue').reduce((s, e) => s + e.batch.quantity, 0)} units (e.g., ${first.product?.name ?? 'Item'} batch ${first.batch.batchNumber}, expired ${first.batch.expiryDate}).`,
      targetSection: 'expiry',
    });
  }

  if (criticalCount > 0) {
    const critUnits = expiryRiskItems
      .filter((e) => e.severity === 'critical')
      .reduce((s, e) => s + e.batch.quantity, 0);
    suggestedActions.push({
      id: 'act-critical-expiry',
      priority: 'high',
      category: 'expiry',
      title: `Inspect & prioritize ${criticalCount} critical-expiry batch(es)`,
      actionText: 'Verify freshness and move batches expiring within threshold to front-shelf display.',
      evidence: `${critUnits} units across ${criticalCount} batch(es) expire within ${business.expiryCriticalDays} day(s).`,
      targetSection: 'expiry',
    });
  }

  if (lowInventoryItems.length > 0) {
    const names = lowInventoryItems
      .slice(0, 3)
      .map((x) => `${x.product.name} (${x.product.currentStock}/${x.product.minStockLevel} ${x.product.unit})`)
      .join(', ');
    suggestedActions.push({
      id: 'act-low-stock',
      priority: lowInventoryItems.some((x) => x.product.currentStock === 0) ? 'high' : 'medium',
      category: 'low_stock',
      title: `Reorder ${lowInventoryItems.length} low-stock product(s)`,
      actionText: 'Contact assigned suppliers and log incoming restock batches to prevent stockouts.',
      evidence: `At or below min stock level: ${names}${lowInventoryItems.length > 3 ? ` (+${lowInventoryItems.length - 3} more)` : ''}.`,
      targetSection: 'suppliers',
    });
  }

  if (excessItems.length > 0) {
    const topEx = excessItems[0];
    suggestedActions.push({
      id: 'act-excess',
      priority: 'medium',
      category: 'excess_stock',
      title: `Reduce ${excessItems.length} excess-stock item(s) tying up ${business.currency}${excessCostValue.toFixed(0)}`,
      actionText: 'Pause reorders for overstocked items and pair them with fast-moving anchors.',
      evidence: `${topEx.product.name}: ${topEx.explanation}`,
      targetSection: 'combos',
    });
  }

  if (slowItems.length > 0) {
    const topSlow = slowItems[0];
    suggestedActions.push({
      id: 'act-slow',
      priority: 'low',
      category: 'slow_moving',
      title: `Accelerate ${slowItems.length} slow-moving SKU(s)`,
      actionText: 'Review shelf placement or include slow movers in promotional combo bundles.',
      evidence: `${topSlow.product.name} (${business.currency}${slowCostValue.toFixed(0)} slow stock cost): ${topSlow.explanation}`,
      targetSection: 'combos',
    });
  }

  if (suggestedCombos.length > 0 || topPatterns.length > 0) {
    suggestedActions.push({
      id: 'act-combos',
      priority: 'low',
      category: 'combos',
      title:
        suggestedCombos.length > 0
          ? `Review ${suggestedCombos.length} pending combo suggestion(s)`
          : `Leverage ${topPatterns.length} co-purchase basket pattern(s)`,
      actionText: 'Verify combo margins against minimum threshold and activate approved offers.',
      evidence:
        topPatterns.length > 0
          ? topPatterns[0].evidenceSummary
          : `${suggestedCombos.length} combo recommendation(s) generated from velocity and expiry records.`,
      targetSection: 'combos',
    });
  }

  if (sales.length === 0) {
    suggestedActions.push({
      id: 'act-no-sales',
      priority: 'low',
      category: 'sales',
      title: 'Record initial sales transactions',
      actionText: 'Use the POS screen (or barcode scanner) to record customer invoices for velocity and basket insights.',
      evidence: '0 sales recorded in this shop location so far.',
      targetSection: 'sales',
    });
  }

  return {
    generatedAt: nowIso,
    shopName: business.name,
    currency: business.currency,
    isDemo: business.isDemo,
    expiryRisks: {
      overdueCount,
      criticalCount,
      warningCount,
      atRiskUnits,
      atRiskCostValue,
      items: expiryRiskItems,
    },
    slowMovingStock: {
      count: slowItems.length,
      tiedUpCostValue: slowCostValue,
      items: slowItems,
    },
    lowInventory: {
      count: lowInventoryItems.length,
      outOfStockCount: lowInventoryItems.filter((x) => x.product.currentStock === 0).length,
      items: lowInventoryItems,
    },
    potentialExcessStock: {
      count: excessItems.length,
      tiedUpCostValue: excessCostValue,
      items: excessItems,
    },
    comboOpportunities: {
      pendingCount: suggestedCombos.length,
      approvedCount: approvedCombos.length,
      topPatterns,
      suggestedCombos,
    },
    salesPerformance: {
      totalRecordedSales: sales.length,
      recent7dCount: recent7Sales.length,
      recent7dRevenue,
      recent7dGrossProfit,
      prior7dCount: prior7Sales.length,
      prior7dRevenue,
      revenueDeltaPct,
      overallGrossMarginPct,
      topProductByRevenue,
    },
    suggestedActions,
  };
}

export function computeDashboardStats(snapshot: WorkspaceSnapshot) {
  const { products, batches, sales, saleItems, combos, damageRecords, business } = snapshot;

  const totalProducts = products.length;
  const totalStockQuantity = products.reduce((sum, p) => sum + p.currentStock, 0);
  const estimatedStockCostValue = products.reduce(
    (sum, p) => sum + p.currentStock * p.purchaseCost,
    0
  );
  const estimatedStockRetailValue = products.reduce(
    (sum, p) => sum + p.currentStock * p.sellingPrice,
    0
  );

  const expiryAnalysis = analyzeExpiryBatches(batches, products, business);
  const nearingExpiryList = expiryAnalysis.filter(
    (e) => e.severity === 'overdue' || e.severity === 'critical' || e.severity === 'warning'
  );
  const lowStockProducts = products.filter((p) => p.currentStock <= p.minStockLevel);

  const velocityList = analyzeProductVelocity(products, batches, saleItems, business);
  const slowMovingList = velocityList.filter(
    (v) => v.classification === 'slow' || v.classification === 'excess'
  );

  const totalSalesCount = sales.length;
  const totalRevenue = sales.reduce((sum, s) => sum + s.totalRevenue, 0);
  const totalGrossProfit = sales.reduce((sum, s) => sum + s.grossProfit, 0);
  const totalDamageLoss = damageRecords.reduce((sum, d) => sum + d.estimatedLoss, 0);

  // Build daily sales series sorted chronologically
  const byDayMap = new Map<string, { date: string; revenue: number; grossProfit: number; transactions: number }>();
  const sortedSales = [...sales].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const s of sortedSales) {
    const dayKey = s.createdAt.slice(0, 10);
    const label = new Date(dayKey).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const prev = byDayMap.get(dayKey) || { date: label, revenue: 0, grossProfit: 0, transactions: 0 };
    prev.revenue = Number((prev.revenue + s.totalRevenue).toFixed(2));
    prev.grossProfit = Number((prev.grossProfit + s.grossProfit).toFixed(2));
    prev.transactions += 1;
    byDayMap.set(dayKey, prev);
  }
  const salesChartData = Array.from(byDayMap.values());

  // Category inventory breakdown
  const catMap = new Map<string, { category: string; stockUnits: number; costValue: number; productCount: number }>();
  for (const p of products) {
    const prev = catMap.get(p.category) || {
      category: p.category,
      stockUnits: 0,
      costValue: 0,
      productCount: 0,
    };
    prev.stockUnits += p.currentStock;
    prev.costValue = Number((prev.costValue + p.currentStock * p.purchaseCost).toFixed(2));
    prev.productCount += 1;
    catMap.set(p.category, prev);
  }
  const categoryChartData = Array.from(catMap.values()).sort((a, b) => b.costValue - a.costValue);

  const recommendedCombos = combos.filter((c) => c.status === 'suggested' || c.status === 'approved');

  return {
    totalProducts,
    totalStockQuantity,
    nearingExpiryCount: nearingExpiryList.length,
    slowMovingCount: slowMovingList.length,
    estimatedStockCostValue,
    estimatedStockRetailValue,
    totalSalesCount,
    totalRevenue,
    totalGrossProfit,
    totalDamageLoss,
    salesChartData,
    categoryChartData,
    nearingExpiryList,
    lowStockProducts,
    slowMovingList,
    velocityList,
    recommendedCombos,
  };
}

export function buildAssistantBusinessContext(snapshot: WorkspaceSnapshot) {
  const stats = computeDashboardStats(snapshot);
  const forecasts = generateDemandForecasts(
    snapshot.products,
    snapshot.saleItems,
    snapshot.business.isDemo
  );
  const purchasePatterns = analyzePurchasePatterns(
    snapshot.sales,
    snapshot.saleItems,
    snapshot.products
  );
  const supplierMetrics = analyzeSupplierMetrics(
    snapshot.suppliers || [],
    snapshot.products,
    snapshot.batches,
    snapshot.stockMovements
  );
  const dailyReport = buildDailyIntelligenceReport(snapshot);
  const todayStr = new Date().toISOString().slice(0, 10);
  const todaySales = snapshot.sales.filter((s) => s.createdAt.slice(0, 10) === todayStr);

  return {
    business: {
      id: snapshot.business.id,
      name: snapshot.business.name,
      currency: snapshot.business.currency,
      isDemoData: snapshot.business.isDemo,
      todayDate: todayStr,
      thresholds: {
        expiryCriticalDays: snapshot.business.expiryCriticalDays,
        expiryWarningDays: snapshot.business.expiryWarningDays,
        slowMovingDays: snapshot.business.slowMovingDays,
        excessCoverageDays: snapshot.business.excessCoverageDays,
        minGrossMarginPct: snapshot.business.minGrossMarginPct,
      },
    },
    summaryKPIs: {
      totalProducts: stats.totalProducts,
      totalStockQuantity: stats.totalStockQuantity,
      estimatedStockCostValue: Number(stats.estimatedStockCostValue.toFixed(2)),
      estimatedStockRetailValue: Number(stats.estimatedStockRetailValue.toFixed(2)),
      salesRecordedCount: stats.totalSalesCount,
      totalRevenue: Number(stats.totalRevenue.toFixed(2)),
      totalGrossProfit: Number(stats.totalGrossProfit.toFixed(2)),
      totalDamageAndExpiryLoss: Number(stats.totalDamageLoss.toFixed(2)),
      nearingExpiryBatchesCount: stats.nearingExpiryCount,
      lowStockProductsCount: stats.lowStockProducts.length,
      slowOrExcessProductsCount: stats.slowMovingCount,
      suppliersCount: supplierMetrics.length,
    },
    todaySalesSummary: {
      date: todayStr,
      invoicesCount: todaySales.length,
      unitsSold: todaySales.reduce((s, x) => s + x.itemsCount, 0),
      totalRevenue: Number(todaySales.reduce((s, x) => s + x.totalRevenue, 0).toFixed(2)),
      totalGrossProfit: Number(todaySales.reduce((s, x) => s + x.grossProfit, 0).toFixed(2)),
      invoices: todaySales.map((s) => ({
        invoiceNumber: s.invoiceNumber,
        totalRevenue: s.totalRevenue,
        grossProfit: s.grossProfit,
        itemsCount: s.itemsCount,
        paymentMethod: s.paymentMethod,
      })),
    },
    salesPerformanceComparison: dailyReport.salesPerformance,
    products: snapshot.products.map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      barcode: p.barcode,
      category: p.category,
      supplier: p.supplier,
      purchaseCost: p.purchaseCost,
      sellingPrice: p.sellingPrice,
      currentStock: p.currentStock,
      minStockLevel: p.minStockLevel,
      unit: p.unit,
    })),
    batches: snapshot.batches.map((b) => ({
      id: b.id,
      productId: b.productId,
      batchNumber: b.batchNumber,
      quantity: b.quantity,
      purchaseDate: b.purchaseDate,
      expiryDate: b.expiryDate,
      status: b.status,
    })),
    suppliers: supplierMetrics.map((m) => ({
      name: m.supplier.name,
      contactPerson: m.supplier.contactPerson,
      phone: m.supplier.phone,
      email: m.supplier.email,
      paymentTerms: m.supplier.paymentTerms,
      totalSkus: m.totalSkus,
      totalUnitsOnHand: m.totalUnitsOnHand,
      stockCostValue: m.stockCostValue,
      totalPurchasedUnits: m.totalPurchasedUnits,
      totalPurchaseSpend: m.totalPurchaseSpend,
      lastPurchaseDate: m.lastPurchaseDate,
      suppliedProductNames: m.suppliedProducts.map((p) => p.name),
    })),
    expiryAlerts: stats.nearingExpiryList.map((e) => ({
      productName: e.product?.name ?? 'Unknown',
      batchNumber: e.batch.batchNumber,
      quantity: e.batch.quantity,
      expiryDate: e.batch.expiryDate,
      daysRemaining: e.daysRemaining,
      severity: e.severity,
      recommendedAction: e.recommendedAction,
    })),
    lowStockItems: dailyReport.lowInventory.items.map((x) => ({
      productName: x.product.name,
      currentStock: x.product.currentStock,
      minStockLevel: x.product.minStockLevel,
      deficit: x.deficit,
      unit: x.product.unit,
      supplier: x.product.supplier,
    })),
    slowMovingAndExcess: stats.slowMovingList.map((v) => ({
      productName: v.product.name,
      classification: v.classification,
      unitsSoldInPeriod: v.unitsSoldInPeriod,
      currentStock: v.product.currentStock,
      daysOfCoverage: v.daysOfCoverage,
      explanation: v.explanation,
    })),
    purchasePatterns: purchasePatterns.slice(0, 12).map((p) => ({
      productA: p.productA.name,
      productB: p.productB.name,
      coOccurrenceCount: p.coOccurrenceCount,
      totalTransactions: p.totalTransactions,
      supportPct: p.supportPct,
      confidenceAToBPct: p.confidenceAToBPct,
      confidenceBToAPct: p.confidenceBToAPct,
      lift: p.lift,
      evidenceSummary: p.evidenceSummary,
    })),
    combos: snapshot.combos.map((c) => ({
      name: c.name,
      status: c.status,
      itemsSummary: c.itemsSummary,
      originalPrice: c.originalPrice,
      comboPrice: c.comboPrice,
      discountPct: c.discountPct,
      combinedCost: c.combinedCost,
      estimatedProfit: c.estimatedProfit,
      estimatedMarginPct: c.estimatedMarginPct,
      reason: c.reason,
    })),
    forecasts: forecasts.map((f) => ({
      productName: f.product.name,
      historicalUnits30d: f.historicalUnits30d,
      predicted7dDemand: f.predicted7dDemand,
      predicted14dDemand: f.predicted14dDemand,
      suggestedRestockQty: f.suggestedRestockQty,
      confidence: f.confidence,
      hasSufficientHistory: f.hasSufficientHistory,
      isDemoBaseline: f.isDemoBaseline,
    })),
    recentSales: snapshot.sales.slice(0, 30).map((s) => ({
      invoiceNumber: s.invoiceNumber,
      totalRevenue: s.totalRevenue,
      totalCost: s.totalCost,
      grossProfit: s.grossProfit,
      grossMarginPct: s.grossMarginPct,
      itemsCount: s.itemsCount,
      paymentMethod: s.paymentMethod,
      createdAt: s.createdAt,
      date: s.createdAt.slice(0, 10),
    })),
    dailySuggestedActions: dailyReport.suggestedActions,
  };
}
