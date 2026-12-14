# TaazaOps Firestore Security Specification

## 1. Data Invariants
1. **Tenant Isolation**: Every business record (`products`, `batches`, `stockMovements`, `sales`, `saleItems`, `damageRecords`, `combos`, `notifications`, `categories`, `suppliers`) lives under `/businesses/{businessId}/...` and requires active membership in `/businesses/{businessId}/members/{request.auth.uid}`.
2. **PII Isolation**: User email and phone are isolated in `/users/{userId}/private/info` and are strictly readable/writable only by `request.auth.uid == userId`.
3. **Immutable Audit Trails**: `stockMovements`, `sales`, `saleItems`, and `damageRecords` cannot be modified or deleted by standard members once recorded; only business owners can clear demo/reset data or delete catalog products.
4. **Identity & Timestamp Integrity**: `ownerId`, `createdBy`, `reviewedBy` must equal `request.auth.uid` on creation; `createdAt` must equal `request.time` and remain immutable on update.
5. **Verified Auth Gate**: All writes require `request.auth != null && request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Cross-Tenant Read**: User B attempts `get` on `/businesses/bizA/products/prod1` without membership in `bizA`.
2. **Cross-Tenant List**: User B attempts `list` on `/businesses/bizA/sales` without membership in `bizA`.
3. **PII Leak**: User B attempts `get` on `/users/userA/private/info`.
4. **Self-Assigned Role Escalation**: User B attempts to create `/businesses/bizA/members/userB` with `role: "owner"` when `bizA.ownerId == "userA"`.
5. **Shadow Field Injection**: Member A attempts to create a `Product` with an extra shadow field `isVerified: true`.
6. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to write a `Product`.
7. **Timestamp Forgery**: Member A creates a `Sale` with backdated `createdAt` not equal to `request.time`.
8. **ID Poisoning**: Attacker attempts `create` on `/businesses/bizA/products/${'a'.repeat(500)}`.
9. **Mutation of Immutable Audit Log**: Member A attempts `update` on `/businesses/bizA/stockMovements/mov1` to alter `quantityDelta`.
10. **Owner Hijack**: Manager attempts `update` on `/businesses/bizA` changing `ownerId` to their own `uid`.
11. **Negative Stock / Invalid Value Poisoning**: Member A sets `purchaseCost: -10` or `currentStock: -5` on a `Product`.
12. **Combo Status Bypass with Empty Product Array**: Member A creates a `ComboOffer` with `productIds: []` or invalid `status: "published"`.
