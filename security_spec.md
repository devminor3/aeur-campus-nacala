# Security Specification — AEUR Campus Nacala Digital Repository

## 1. Data Invariants
1. **Admin Authority (`admins`)**: Only the verified bootstrap administrator (`pedronobrenobre480@gmail.com` with `email_verified == true`) or UIDs listed in `/admins/{uid}` may perform administrative mutations (`certificates`, `students`, `repository_docs`, `templates`, `document_permissions`, `admins`).
2. **PII Isolation (`students`, `users`)**: Student phone numbers, emails, and internal notes reside strictly in `/students/{studentId}` (admin-only read/write). User profiles in `/users/{uid}` are readable only by the owning UID or an admin; list access is restricted to admins.
3. **Public Verification Without PII (`certificates`)**: Public certificate verification queries only match `isPublic == true` records and expose zero personal email/phone fields.
4. **Immutable Audit Trail (`access_logs`)**: Access logs are append-only (`update` and `delete` are unconditionally denied). Server timestamps (`request.time`) are mandatory on all `createdAt` / `updatedAt` writes.
5. **Strict Path & Payload Bounds**: Every document ID must match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and every string and array field is bounded by strict type, enum, and `.size()` checks.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. **Self-Elevation in `users`**: Authenticated non-admin attempts to create `/admins/{myUid}` -> `PERMISSION_DENIED`.
2. **Unverified Admin Email Spoof**: User with `email == 'pedronobrenobre480@gmail.com'` and `email_verified == false` attempts to write `/certificates/c1` -> `PERMISSION_DENIED`.
3. **PII Blanket Read on `students`**: Signed-in non-admin student attempts `list` or `get` on `/students` -> `PERMISSION_DENIED`.
4. **Cross-User Profile Read**: User A attempts `get` on `/users/userB` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection on `users`**: User A creates `/users/userA` with extra `isAdmin: true` ghost key -> `PERMISSION_DENIED`.
6. **Public Query Scraping Private Certificates**: Unauthenticated client queries `/certificates` without `where('isPublic', '==', true)` -> `PERMISSION_DENIED`.
7. **Log Tampering**: Admin or user attempts `update` or `delete` on `/access_logs/log1` -> `PERMISSION_DENIED`.
8. **Timestamp Forgery**: Authenticated user creates `/access_logs/log1` with client-supplied `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
9. **ID Poisoning**: Client attempts `create` at `/certificates/` with 300-character ID or invalid characters -> `PERMISSION_DENIED`.
10. **Oversized Avatar DoS**: User updates `/users/userA` with `avatarDataUrl` exceeding 160,000 bytes -> `PERMISSION_DENIED`.
11. **Admin Document Visibility Leak**: Non-admin attempts `get` on `/repository_docs/doc1` where `visibility == 'admin'` -> `PERMISSION_DENIED`.
12. **Audit Log Spoofed Actor**: Signed-in user attempts to log `action: 'certificate_issue'` or sets `actorUid` to another user's UID -> `PERMISSION_DENIED`.
