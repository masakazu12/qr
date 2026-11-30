export type Locale = 'ja' | 'en' | 'zh' | 'ko';

export type PortalTab = 'customer' | 'merchant' | 'admin';

export type PaymentMethod = 'card' | 'apple_pay' | 'google_pay' | 'paypay';

export type DeviceType = 'iOS' | 'Android' | 'Desktop';

export interface Storefront {
  merchantId: string;
  name: string;
  location: string;
  description: string;
  activeQrId: string;
  isActive: boolean;
  updatedAt?: unknown;
}

export interface Merchant {
  merchantId: string;
  name: string;
  location: string;
  loginId: string;
  ownerEmail: string;
  feeRate: number; // e.g., 30 (%)
  paymentFeeRate: number; // e.g., 3.6 (%)
  bankName: string;
  bankBranch: string;
  accountType: '普通' | '当座';
  accountNumber: string;
  accountHolder: string;
  status: 'active' | 'suspended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QrCodeRecord {
  qrId: string;
  merchantId: string;
  merchantName: string;
  label: string;
  isActive: boolean;
  issuedAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VideoItem {
  videoId: string;
  title: string;
  titleEn: string;
  titleZh: string;
  titleKo: string;
  description: string;
  descriptionEn: string;
  category: string;
  price: number;
  durationSec: number;
  fileSizeMb: number;
  thumbnailUrl: string;
  samplePreviewSeconds: number;
  storagePath: string;
  isPublished: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AccessLog {
  logId: string;
  qrId: string;
  merchantId: string;
  deviceType: DeviceType;
  dateStr: string; // YYYY-MM-DD
  monthStr: string; // YYYY-MM
  createdAt?: unknown;
}

export interface OrderRecord {
  orderId: string;
  merchantId: string;
  merchantName: string;
  qrId: string;
  videoId: string;
  videoTitle: string;
  amount: number;
  paymentFee: number;
  platformFee: number;
  merchantPayout: number;
  paymentMethod: PaymentMethod;
  status: 'paid' | 'refunded';
  downloadToken: string;
  downloadCount: number;
  maxDownloads: number;
  expiresAtIso: string;
  refundReason: string;
  dateStr: string;
  monthStr: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DownloadLog {
  dlId: string;
  orderId: string;
  merchantId: string;
  videoId: string;
  downloadNumber: number;
  dateStr: string;
  monthStr: string;
  createdAt?: unknown;
}

export interface SettlementRecord {
  settlementId: string;
  merchantId: string;
  merchantName: string;
  merchantOwnerEmail: string;
  periodMonth: string; // YYYY-MM
  orderCount: number;
  refundCount: number;
  grossSales: number;
  refundDeduction: number;
  paymentFeeTotal: number;
  platformFeeTotal: number;
  netPayout: number;
  payoutDueDate: string; // YYYY-MM-DD
  status: 'pending' | 'paid';
  paidAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLogRecord {
  auditId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt?: unknown;
}
