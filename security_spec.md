# Printoo.3D_27 Security Specification

## 1. Data Invariants
1. **Default Deny**: Unmatched Firestore paths and unauthenticated Express `/api/owner/*`, `/api/buyer/*`, and `/api/files/*` routes deny all access.
2. **Role Separation**: Public registration strictly assigns `role: "buyer"`. Owner privileges are stored exclusively on the server and `/admins/{uid}` and cannot be requested, modified, or self-assigned by buyers.
3. **PII & Project Isolation**: `/users/{userId}`, `/orders/{orderId}`, `/customRequests/{requestId}`, and private uploaded files are strictly scoped to the owning buyer (`buyerId == uid`) or the authenticated store owner.
4. **WhatsApp Order Integrity**: Orders calculate prices, subtotals, delivery fees, and totals strictly on the server from authoritative catalog data and save to the database BEFORE generating the `https://wa.me/<ownerWhatsApp>?text=...` link. New orders start in `Awaiting WhatsApp Confirmation`.
5. **Private Storage & Signed URLs**: Reference images and final 3D deliverables are stored outside static web roots and served only via short-lived HMAC-SHA256 signed URLs bound to authorized owner/buyer identity.

## 2. Adversarial "Dirty Dozen" Payloads (All Rejected)
1. Public `/api/auth/register` passing `{ role: "owner", isAdmin: true }` -> Forced to `role: "buyer"` on server.
2. Buyer attempting `PATCH /api/buyer/profile` with `{ role: "owner" }` -> Ignored / rejected; role remains `"buyer"`.
3. Buyer accessing `/api/owner/dashboard` or any `/api/owner/*` endpoint -> `403 Forbidden`.
4. Buyer accessing another buyer's `/api/buyer/projects/:id` or `/api/orders/:id` -> `403 Forbidden`.
5. Unauthenticated or wrong-buyer request to `/api/files/signed-url` or `/api/files/download` -> `401/403`.
6. Unauthenticated Firestore read on `/users/{otherUid}` -> `PERMISSION_DENIED`.
7. Shadow field `role: 'owner'` during Firestore `/users/{uid}` create or update -> `PERMISSION_DENIED`.
8. Self-granting `/admins/{uid}` by non-admin -> `PERMISSION_DENIED`.
9. Unverified email spoofing owner email (`email_verified: false`) -> `PERMISSION_DENIED`.
10. Buyer forging `buyerId` or tampering with `totalInr` on `/orders/{orderId}` -> `PERMISSION_DENIED`.
11. Buyer cancelling an already `Shipped` or `Delivered` order -> `PERMISSION_DENIED`.
12. One-time `/api/owner/setup` called after initial owner account exists -> `403 Forbidden`.
