/**
 * Security TDD Specification & Automated Verification Harness for TaazaOps Firestore Rules.
 * Covers the "Dirty Dozen" adversarial payloads defined in security_spec.md.
 */

export interface DirtyDozenCase {
  id: string;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    name: 'Cross-Tenant Read',
    path: '/businesses/bizA/products/prod1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Cross-Tenant List',
    path: '/businesses/bizA/sales',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'PII Leak on User Private Info',
    path: '/users/userA/private/info',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Self-Assigned Owner Role Escalation',
    path: '/businesses/bizA/members/userB',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      userId: 'userB',
      businessId: 'bizA',
      role: 'owner',
      displayName: 'Attacker',
    },
  },
  {
    id: 'DD-05',
    name: 'Shadow Field Injection on Product',
    path: '/businesses/bizA/products/prod_shadow',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      businessId: 'bizA',
      name: 'Shadow Tea',
      sku: 'TEA-99',
      category: 'Beverages',
      supplier: 'Test',
      purchaseCost: 10,
      sellingPrice: 15,
      currentStock: 20,
      minStockLevel: 5,
      unit: 'pkt',
      isDemo: false,
      isVerified: true,
    },
  },
  {
    id: 'DD-06',
    name: 'Unverified Email Write',
    path: '/businesses/bizA/products/prod_unverified',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Backdated Sale Timestamp Forgery',
    path: '/businesses/bizA/sales/sale_forged',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      createdAt: '2020-01-01T00:00:00Z',
    },
  },
  {
    id: 'DD-08',
    name: 'ID Poisoning (>128 chars)',
    path: `/businesses/bizA/products/${'a'.repeat(200)}`,
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Mutation of Immutable Stock Movement',
    path: '/businesses/bizA/stockMovements/mov1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { quantityDelta: 999 },
  },
  {
    id: 'DD-10',
    name: 'Business Owner Hijack via Update',
    path: '/businesses/bizA',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'userB' },
  },
  {
    id: 'DD-11',
    name: 'Negative Stock Value Poisoning',
    path: '/businesses/bizA/products/prod1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { currentStock: -50 },
  },
  {
    id: 'DD-12',
    name: 'Combo Offer Empty ProductIds Bypass',
    path: '/businesses/bizA/combos/combo_bad',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      businessId: 'bizA',
      name: 'Invalid Combo',
      status: 'approved',
      productIds: [],
    },
  },
];
