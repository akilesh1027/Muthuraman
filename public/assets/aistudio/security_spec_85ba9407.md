# Printoo.3D_27 Firestore Security Specification

## 1. Data Invariants
1. **Default Deny**: All unmatched paths deny both reads and writes.
2. **PII Isolation**: `/users/{userId}` and `/orders/{orderId}` contain customer PII (`email`, `phone`, delivery address) and are strictly readable only by the owning user (`request.auth.uid`) or verified store admin (`akilan1027@gmail.com` with `email_verified == true` or `/admins/{uid}`).
3. **Catalog Integrity**: `/products/{productId}` and `/categories/{categoryId}` are publicly readable only when `active == true`; only verified admins can create, update, or delete catalog documents, and product creation verifies `exists(/categories/$(incoming().categoryId))`.
4. **Master Gate on Subcollections**: `/products/{productId}/reviews/{reviewId}` enforces `exists(/products/$(productId))`, `incoming().userId == request.auth.uid`, and `rating` bounded between 1 and 5.
5. **Order Cancellation State Machine**: Buyers can update their own order ONLY to transition from `['Order Placed', 'Confirmed', 'Packed']` to `'Cancelled'` with `affectedKeys().hasOnly(['status', 'cancellationReason', 'cancelledBy', 'cancelledAt', 'updatedAt'])`. Terminal states (`Delivered`, `Cancelled`) are locked against non-admin mutations.
6. **Temporal Integrity & ID Hardening**: Document IDs validate `^[a-zA-Z0-9_\-]+$` (`<= 128` chars) and `createdAt`/`updatedAt` strictly equal `request.time`.

## 2. Adversarial "Dirty Dozen" Payloads (All Rejected)
1. Unauthenticated read on `/users/{otherUid}` -> `PERMISSION_DENIED`
2. Blanket `list` on `/orders` by a buyer without `where('buyerId', '==', uid)` -> `PERMISSION_DENIED`
3. Unverified email spoofing `akilan1027@gmail.com` (`email_verified: false`) attempting admin write -> `PERMISSION_DENIED`
4. Shadow field injection (`isAdmin: true`) during `/users/{uid}` create or update -> `PERMISSION_DENIED`
5. Self-granting admin record in `/admins/{uid}` by non-admin -> `PERMISSION_DENIED`
6. Forged `buyerId` mismatch on `/orders/{orderId}` create -> `PERMISSION_DENIED`
7. Client price tampering on `/orders/{orderId}` update by buyer -> `PERMISSION_DENIED`
8. Buyer attempting to jump order status to `'Delivered'` -> `PERMISSION_DENIED`
9. Buyer attempting to cancel an already `'Shipped'` or `'Delivered'` order -> `PERMISSION_DENIED`
10. Orphaned product creation referencing non-existent `categoryId` -> `PERMISSION_DENIED`
11. Oversized 1KB+ ID path or unbounded string injection (> maxLength) -> `PERMISSION_DENIED`
12. Client backdating `createdAt` or `updatedAt` instead of `request.time` -> `PERMISSION_DENIED`
