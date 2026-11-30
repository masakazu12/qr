import { Merchant, OrderRecord, PaymentMethod } from '../types/models';

export interface FeeBreakdown {
  amount: number;
  paymentFee: number;
  platformFee: number;
  merchantPayout: number;
}

/**
 * Section 6 Settlement Calculation Rule:
 * Example (1,000 JPY, 3.6% payment fee, 30% platform fee):
 * - Customer payment: 1,000 JPY
 * - Payment gateway fee: 36 JPY
 * - Platform fee (Admin): 300 JPY
 * - Merchant net payout: 664 JPY
 * Guarantee: paymentFee + platformFee + merchantPayout === amount
 */
export function calculateOrderFees(
  amount: number,
  feeRate: number,
  paymentFeeRate = 3.6,
): FeeBreakdown {
  const safeAmount = Math.max(0, Math.round(amount));
  const paymentFee = Math.round(safeAmount * (paymentFeeRate / 100));
  const platformFee = Math.round(safeAmount * (feeRate / 100));
  const merchantPayout = Math.max(0, safeAmount - paymentFee - platformFee);
  return {
    amount: safeAmount,
    paymentFee,
    platformFee,
    merchantPayout,
  };
}

export function formatYen(value: number): string {
  return `¥${Math.round(value).toLocaleString('ja-JP')}`;
}

export function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function getPaymentMethodLabel(method: PaymentMethod): string {
  switch (method) {
    case 'card':
      return 'クレジットカード';
    case 'apple_pay':
      return 'Apple Pay';
    case 'google_pay':
      return 'Google Pay';
    case 'paypay':
      return 'PayPay';
  }
}

/**
 * End-of-month closing, end-of-next-month payout (月末締め・翌月末払い)
 * e.g. '2026-11' -> '2026-12-31'
 */
export function getPayoutDueDate(periodMonth: string): string {
  const [yearStr, monthStr] = periodMonth.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr); // 1-12
  if (!year || !month) return '2026-12-31';
  // Last day of next month: day 0 of (month + 1) in 0-indexed JS Date
  const nextMonthEnd = new Date(year, month + 1, 0);
  const y = nextMonthEnd.getFullYear();
  const m = String(nextMonthEnd.getMonth() + 1).padStart(2, '0');
  const d = String(nextMonthEnd.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatJapaneseDate(isoOrYmd: string): string {
  if (!isoOrYmd) return '—';
  const ymd = isoOrYmd.slice(0, 10);
  const [y, m, d] = ymd.split('-');
  if (!y || !m || !d) return isoOrYmd;
  return `${y}年${Number(m)}月${Number(d)}日`;
}

export function getTodayStrings(): { dateStr: string; monthStr: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return {
    dateStr: `${y}-${m}-${d}`,
    monthStr: `${y}-${m}`,
  };
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join(
      '\r\n',
    );
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function exportMerchantOrdersCsv(merchantName: string, orders: OrderRecord[]): void {
  const headers = [
    '注文ID',
    '購入日',
    '動画タイトル',
    '決済手段',
    'ステータス',
    '売上金額(円)',
    '決済手数料(円)',
    '管理者フィー(円)',
    '取引先受取額(円)',
    'DL回数',
  ];
  const rows = orders.map((o) => [
    o.orderId,
    o.dateStr,
    o.videoTitle,
    getPaymentMethodLabel(o.paymentMethod),
    o.status === 'paid' ? '決済完了' : '返金済',
    o.amount,
    o.paymentFee,
    o.platformFee,
    o.status === 'paid' ? o.merchantPayout : 0,
    o.downloadCount,
  ]);
  downloadCsv(`売上DL明細_${merchantName}_${getTodayStrings().dateStr}.csv`, headers, rows);
}

export function exportBankTransferCsv(
  periodMonth: string,
  items: {
    merchant: Merchant;
    netPayout: number;
    grossSales: number;
    refundDeduction: number;
    paymentFeeTotal: number;
    platformFeeTotal: number;
    payoutDueDate: string;
  }[],
): void {
  const headers = [
    '精算対象月',
    '取引先ID',
    '取引先名',
    '金融機関名',
    '支店名',
    '口座種別',
    '口座番号',
    '口座名義',
    '売上合計(円)',
    '返金控除(円)',
    '決済手数料(円)',
    '管理者フィー(円)',
    '振込金額(円)',
    '振込予定日',
  ];
  const rows = items.map((item) => [
    periodMonth,
    item.merchant.merchantId,
    item.merchant.name,
    item.merchant.bankName,
    item.merchant.bankBranch,
    item.merchant.accountType,
    item.merchant.accountNumber,
    item.merchant.accountHolder,
    item.grossSales,
    item.refundDeduction,
    item.paymentFeeTotal,
    item.platformFeeTotal,
    item.netPayout,
    item.payoutDueDate,
  ]);
  downloadCsv(`銀行振込データ_${periodMonth}.csv`, headers, rows);
}
