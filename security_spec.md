# Security Specification (Phase 0)

## Data Invariants
1. Every document inside `/users/{userId}` and its subcollections (`doctors`, `products`, `planEntries`, `visits`, `orders`, `library`, `trash`) belongs strictly to `userId == request.auth.uid` with `request.auth.token.email_verified == true`.
2. Unauthenticated users and other authenticated users cannot `get`, `list`, `create`, `update`, or `delete` any document belonging to another user.
3. All document IDs match `^[a-zA-Z0-9_\-]+$` and length `<= 128`.
4. All writes validate required keys (`hasAll`), forbid unknown shadow keys (`hasOnly`), validate every field type and length bound, keep `ownerId` and `createdAt` immutable, and enforce `request.time` for `createdAt` / `updatedAt`.
5. Array fields (`offDays`, `hiddenSpecialties`, `colorOptions`, `classOptions`) are strictly bounded in length.
6. Currency fields strictly allow only `'IQD'` or `'USD'`, order status strictly allows `'مدفوعة'` or `'آجل'`.

## Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read of `/users/alice/doctors/d1`.
2. User `bob` attempting to `get` `/users/alice/doctors/d1` (cross-user PII read).
3. User `bob` attempting to `list` `/users/alice/orders` (query scraping).
4. User `alice` with `email_verified: false` creating `/users/alice/doctors/d1`.
5. User `alice` creating `/users/alice/doctors/d1` with `ownerId: "bob"` (identity spoofing).
6. User `alice` creating `/users/alice/doctors/d1` with extra ghost field `isAdmin: true` (shadow field).
7. User `alice` updating `/users/alice/doctors/d1` to mutate `ownerId` or `createdAt` (immutable field attack).
8. User `alice` updating `/users/alice/orders/o1` with `currency: "EUR"` (invalid enum).
9. User `alice` creating `/users/alice/doctors/d1` with `name` of 5000 chars (size poisoning).
10. User `alice` creating `/users/alice/doctors/` with ID containing invalid chars or >128 chars (`isValidId` guard).
11. User `alice` updating `/users/alice/products/p1` with `stock: -50` (invalid negative number).
12. User `alice` creating `/users/alice/visits/v1` with client-forged `createdAt` instead of server timestamp `request.time`.
