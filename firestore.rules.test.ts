/**
 * Dirty Dozen Security Specification Test Definitions for ReelQR (firestore.rules)
 * Verified against the Eight Pillars of Hardened Firestore Security Rules.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  actor: 'guest' | 'merchant_a' | 'unverified_admin' | 'admin';
  operation: 'create' | 'update' | 'get' | 'list';
  path: string;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Privilege Escalation (Self-Admin)',
    actor: 'merchant_a',
    operation: 'create',
    path: '/admins/uid-attacker',
    payload: { uid: 'uid-attacker', email: 'attacker@example.com' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isBootstrappedAdmin() gate on /admins/{uid}',
  },
  {
    id: 2,
    name: 'Email Spoofing without email_verified',
    actor: 'unverified_admin',
    operation: 'get',
    path: '/merchants/M-KYOTO-01',
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isVerifiedUser() requiring request.auth.token.email_verified == true',
  },
  {
    id: 3,
    name: 'Shadow Field Injection on Merchant',
    actor: 'admin',
    operation: 'create',
    path: '/merchants/M-KYOTO-01',
    payload: { merchantId: 'M-KYOTO-01', isSuperVip: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isValidMerchant() strict keys().hasOnly() whitelist',
  },
  {
    id: 4,
    name: 'PII Leak Attempt (Merchant Reading Customer Email)',
    actor: 'merchant_a',
    operation: 'get',
    path: '/order_contacts/ORD-1001',
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'Split-collection PII isolation: /order_contacts/{orderId} requires isAdmin()',
  },
  {
    id: 5,
    name: 'Cross-Merchant Settlement Scraping',
    actor: 'merchant_a',
    operation: 'list',
    path: '/settlements',
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'Query enforcer: resource.data.merchantOwnerEmail == request.auth.token.email',
  },
  {
    id: 6,
    name: 'Path Variable ID Poisoning',
    actor: 'guest',
    operation: 'create',
    path: '/merchants/M-KYOTO-01/access_logs/..invalid$id',
    payload: { logId: '..invalid$id' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isValidId(logId) regex ^[a-zA-Z0-9_\\-]+$ and <= 128 chars',
  },
  {
    id: 7,
    name: 'Order Price & Status Tampering on Guest Checkout',
    actor: 'guest',
    operation: 'create',
    path: '/merchants/M-KYOTO-01/orders/ORD-TAMPER',
    payload: { amount: 1, status: 'refunded' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().amount == get(videos/videoId).data.price && incoming().status == "paid"',
  },
  {
    id: 8,
    name: 'Download Limit Bypass on Order Update',
    actor: 'guest',
    operation: 'update',
    path: '/merchants/M-KYOTO-01/orders/ORD-1001',
    payload: { downloadCount: 0, maxDownloads: 999 },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'affectedKeys().hasOnly(["downloadCount", "updatedAt"]) && incoming().downloadCount == existing().downloadCount + 1',
  },
  {
    id: 9,
    name: 'Terminal State Violation on Refunded Order',
    actor: 'guest',
    operation: 'update',
    path: '/merchants/M-KYOTO-01/orders/ORD-REFUNDED',
    payload: { downloadCount: 1 },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'existing().status == "paid" terminal lock',
  },
  {
    id: 10,
    name: 'Value Poisoning on Whitelisted Update Field',
    actor: 'guest',
    operation: 'update',
    path: '/merchants/M-KYOTO-01/orders/ORD-1001',
    payload: { downloadCount: 'unlimited' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isValidOrder() type enforcement (downloadCount is int)',
  },
  {
    id: 11,
    name: 'Timestamp Forgery on Access Log',
    actor: 'guest',
    operation: 'create',
    path: '/merchants/M-KYOTO-01/access_logs/LOG-FORGED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().createdAt == request.time temporal integrity gate',
  },
  {
    id: 12,
    name: 'Orphaned Order Contact Injection',
    actor: 'guest',
    operation: 'create',
    path: '/order_contacts/ORD-NONEXISTENT',
    payload: { orderId: 'ORD-NONEXISTENT', merchantId: 'M-KYOTO-01', email: 'spam@example.com' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'existsAfter(/merchants/{merchantId}/orders/{orderId}) atomicity guarantee',
  },
];
