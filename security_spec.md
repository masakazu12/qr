# Security Specification — 動画QR販売システム (ReelQR)

## 1. Data Invariants
1. **Master Source of Truth & PII Isolation**: Public storefront reads (`storefronts`, `qr_codes`, published `videos`) never expose merchant bank accounts, fee rates, or customer email addresses. Customer email addresses are strictly isolated in `/order_contacts/{orderId}` (Admin-only read).
2. **Merchant Read-Only Enforcement**: Merchants can only view their own `merchants/{merchantId}`, their subcollections (`access_logs`, `orders`, `download_logs`), and their own `settlements`. Merchants cannot modify fee rates, bank accounts, orders, or settlements.
3. **Order Integrity & Terminal State Locking**: Customer orders created on checkout must reference an existing `storefronts/{merchantId}`, `qr_codes/{qrId}`, and `videos/{videoId}`, start in `status == 'paid'` with `downloadCount == 0`, and cannot be altered except for incrementing `downloadCount` within `maxDownloads` (or Admin refunding `paid -> refunded`). Once `status == 'refunded'`, non-admin updates are permanently locked.
4. **Settlement Terminal Locking**: Once a settlement transitions to `status == 'paid'`, it is locked against non-admin modification, and only verified Admins can create or update settlements.
5. **Temporal Integrity & Path Hardening**: Every document ID must pass `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), and every `createdAt` / `updatedAt` timestamp must strictly equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Privilege Escalation (Self-Admin)**: Authenticated non-admin writes `/admins/{uid}` to grant themselves admin role.
2. **Email Spoofing**: Caller presents admin email with `email_verified: false` to read `/merchants/M-KYOTO-01`.
3. **Shadow Field Injection on Merchant**: Admin or user injects undeclared `isSuperVip: true` into `/merchants/M-KYOTO-01`.
4. **PII Leak Attempt (Merchant Reading Customer Email)**: Authenticated merchant calls `get` on `/order_contacts/ORD-1001`.
5. **Cross-Merchant Data Scraping**: Merchant A calls `list` on `/settlements` without matching `merchantOwnerEmail`, or reads Merchant B's `/merchants/M-TOKYO-02`.
6. **ID Poisoning**: Attacker creates `/merchants/M-KYOTO-01/access_logs/<200-char-junk-id>` with invalid characters (`../evil`).
7. **Order Price/Status Tampering on Create**: Guest creates `/merchants/M-KYOTO-01/orders/ORD-EVIL` with `status: 'refunded'` or negative `amount: -5000`.
8. **Download Limit Bypass**: Guest updates `/merchants/M-KYOTO-01/orders/ORD-1001` setting `downloadCount: 0` or `maxDownloads: 999`.
9. **Terminal State Violation**: Guest updates a `refunded` order to increment `downloadCount` or revert `status` to `'paid'`.
10. **Value Poisoning on Whitelisted Update**: Guest updates `downloadCount` to a string `"unlimited"` instead of an integer.
11. **Timestamp Forgery**: Caller creates `/merchants/M-KYOTO-01/access_logs/LOG-999` with a backdated client timestamp instead of `request.time`.
12. **Orphaned Record Injection**: Guest creates `/merchants/NONEXISTENT/orders/ORD-ORPHAN` referencing a non-existent storefront or video.
