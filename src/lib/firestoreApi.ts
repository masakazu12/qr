import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AccessLog,
  AuditLogRecord,
  DeviceType,
  DownloadLog,
  Merchant,
  OrderRecord,
  PaymentMethod,
  QrCodeRecord,
  SettlementRecord,
  Storefront,
  VideoItem,
} from '../types/models';
import { calculateOrderFees, getPayoutDueDate, getTodayStrings } from './finance';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

function makeRandomId(prefix: string): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `${prefix}-${hex}`;
}

function makeDownloadToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return 'DLTOK_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function detectDeviceType(): DeviceType {
  if (typeof navigator === 'undefined') return 'Desktop';
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Android/i.test(ua)) return 'Android';
  return 'Desktop';
}

// =========================================================
// Public Storefront Reads & Guest Actions
// =========================================================
export async function fetchPublicStoreData(): Promise<{
  storefronts: Storefront[];
  qrCodes: QrCodeRecord[];
  videos: VideoItem[];
}> {
  try {
    const [sfSnap, qrSnap, vidSnap] = await Promise.all([
      getDocs(query(collection(db, 'storefronts'), where('isActive', '==', true))),
      getDocs(query(collection(db, 'qr_codes'), where('isActive', '==', true))),
      getDocs(query(collection(db, 'videos'), where('isPublished', '==', true))),
    ]);

    return {
      storefronts: sfSnap.docs.map((d) => d.data() as Storefront),
      qrCodes: qrSnap.docs.map((d) => d.data() as QrCodeRecord),
      videos: vidSnap.docs.map((d) => d.data() as VideoItem),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'storefronts|qr_codes|videos');
  }
}

export async function recordQrAccess(merchantId: string, qrId: string): Promise<void> {
  const logId = makeRandomId('ACC');
  const { dateStr, monthStr } = getTodayStrings();
  const path = `merchants/${merchantId}/access_logs/${logId}`;
  try {
    await setDoc(doc(db, 'merchants', merchantId, 'access_logs', logId), {
      logId,
      qrId,
      merchantId,
      deviceType: detectDeviceType(),
      dateStr,
      monthStr,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    // Non-blocking telemetry log — surface in console via structured format without breaking storefront UX
    console.warn('Access log skipped:', path, error);
  }
}

export async function createGuestOrder(params: {
  merchantId: string;
  merchantName: string;
  qrId: string;
  video: VideoItem;
  paymentMethod: PaymentMethod;
  customerEmail?: string;
}): Promise<OrderRecord> {
  const orderId = makeRandomId('ORD');
  const downloadToken = makeDownloadToken();
  const { dateStr, monthStr } = getTodayStrings();
  const expiresAtIso = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
  // Default Section 6 fee allocation (3.6% payment fee, 30% platform fee); final monthly settlement applies contract rate
  const fees = calculateOrderFees(params.video.price, 30, 3.6);

  const orderData: OrderRecord = {
    orderId,
    merchantId: params.merchantId,
    merchantName: params.merchantName.slice(0, 120),
    qrId: params.qrId,
    videoId: params.video.videoId,
    videoTitle: params.video.title.slice(0, 160),
    amount: fees.amount,
    paymentFee: fees.paymentFee,
    platformFee: fees.platformFee,
    merchantPayout: fees.merchantPayout,
    paymentMethod: params.paymentMethod,
    status: 'paid',
    downloadToken,
    downloadCount: 0,
    maxDownloads: 3,
    expiresAtIso,
    refundReason: '',
    dateStr,
    monthStr,
  };

  const trimmedEmail = (params.customerEmail ?? '').trim().slice(0, 200);
  const path = `merchants/${params.merchantId}/orders/${orderId}`;

  try {
    const batch = writeBatch(db);
    const ts = serverTimestamp();

    batch.set(doc(db, 'merchants', params.merchantId, 'orders', orderId), {
      ...orderData,
      createdAt: ts,
      updatedAt: ts,
    });

    // Pillar 6 + 7: Customer email PII isolated into admin-only collection in the same atomic batch
    if (trimmedEmail.length >= 3 && trimmedEmail.includes('@')) {
      batch.set(doc(db, 'order_contacts', orderId), {
        orderId,
        merchantId: params.merchantId,
        email: trimmedEmail,
        createdAt: ts,
      });
    }

    await batch.commit();
    return orderData;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchOrderById(
  merchantId: string,
  orderId: string,
): Promise<OrderRecord | null> {
  const path = `merchants/${merchantId}/orders/${orderId}`;
  try {
    const snap = await getDoc(doc(db, 'merchants', merchantId, 'orders', orderId));
    return snap.exists() ? (snap.data() as OrderRecord) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function consumeOrderDownload(order: OrderRecord): Promise<OrderRecord> {
  const nextCount = order.downloadCount + 1;
  const dlId = makeRandomId('DL');
  const { dateStr, monthStr } = getTodayStrings();
  const path = `merchants/${order.merchantId}/orders/${order.orderId}`;

  try {
    const ts = serverTimestamp();
    await updateDoc(doc(db, 'merchants', order.merchantId, 'orders', order.orderId), {
      downloadCount: nextCount,
      updatedAt: ts,
    });
    await setDoc(doc(db, 'merchants', order.merchantId, 'download_logs', dlId), {
      dlId,
      orderId: order.orderId,
      merchantId: order.merchantId,
      videoId: order.videoId,
      downloadNumber: nextCount,
      dateStr,
      monthStr,
      createdAt: ts,
    });
    return { ...order, downloadCount: nextCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =========================================================
// Merchant Portal Data Fetching (Read-Only, Zero Customer PII)
// =========================================================
export async function fetchMerchantOwnedList(email: string, isAdminUser: boolean): Promise<Merchant[]> {
  try {
    const q = isAdminUser
      ? collection(db, 'merchants')
      : query(collection(db, 'merchants'), where('ownerEmail', '==', email));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Merchant);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'merchants');
  }
}

export async function fetchMerchantDashboardData(merchantId: string, ownerEmail: string, isAdminUser: boolean): Promise<{
  accessLogs: AccessLog[];
  orders: OrderRecord[];
  downloadLogs: DownloadLog[];
  settlements: SettlementRecord[];
}> {
  try {
    const settlementQuery = isAdminUser
      ? query(collection(db, 'settlements'), where('merchantId', '==', merchantId))
      : query(collection(db, 'settlements'), where('merchantOwnerEmail', '==', ownerEmail));

    const [accSnap, ordSnap, dlSnap, setSnap] = await Promise.all([
      getDocs(collection(db, 'merchants', merchantId, 'access_logs')),
      getDocs(collection(db, 'merchants', merchantId, 'orders')),
      getDocs(collection(db, 'merchants', merchantId, 'download_logs')),
      getDocs(settlementQuery),
    ]);

    return {
      accessLogs: accSnap.docs.map((d) => d.data() as AccessLog),
      orders: ordSnap.docs
        .map((d) => d.data() as OrderRecord)
        .sort((a, b) => b.dateStr.localeCompare(a.dateStr)),
      downloadLogs: dlSnap.docs.map((d) => d.data() as DownloadLog),
      settlements: setSnap.docs
        .map((d) => d.data() as SettlementRecord)
        .filter((s) => s.merchantId === merchantId)
        .sort((a, b) => b.periodMonth.localeCompare(a.periodMonth)),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `merchants/${merchantId}/*`);
  }
}

// =========================================================
// Admin Console Operations (A-1 to A-7)
// =========================================================
export async function writeAuditLog(
  action: string,
  targetType: string,
  targetId: string,
  summary: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) return;
  const auditId = makeRandomId('AUD');
  try {
    await setDoc(doc(db, 'audit_logs', auditId), {
      auditId,
      actorUid: user.uid,
      actorEmail: user.email,
      action: action.slice(0, 64),
      targetType: targetType.slice(0, 64),
      targetId: targetId.slice(0, 64),
      summary: summary.slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `audit_logs/${auditId}`);
  }
}

export async function fetchAllAdminData(): Promise<{
  merchants: Merchant[];
  qrCodes: QrCodeRecord[];
  videos: VideoItem[];
  orders: OrderRecord[];
  accessLogs: AccessLog[];
  settlements: SettlementRecord[];
  auditLogs: AuditLogRecord[];
}> {
  try {
    const [mSnap, qrSnap, vSnap, sSnap, aSnap] = await Promise.all([
      getDocs(collection(db, 'merchants')),
      getDocs(collection(db, 'qr_codes')),
      getDocs(collection(db, 'videos')),
      getDocs(collection(db, 'settlements')),
      getDocs(collection(db, 'audit_logs')),
    ]);

    const merchants = mSnap.docs.map((d) => d.data() as Merchant);
    const qrCodes = qrSnap.docs.map((d) => d.data() as QrCodeRecord);
    const videos = vSnap.docs.map((d) => d.data() as VideoItem);
    const settlements = sSnap.docs
      .map((d) => d.data() as SettlementRecord)
      .sort((a, b) => b.periodMonth.localeCompare(a.periodMonth));
    const auditLogs = aSnap.docs
      .map((d) => d.data() as AuditLogRecord)
      .reverse();

    const perMerchantResults = await Promise.all(
      merchants.map(async (m) => {
        const [oSnap, accSnap] = await Promise.all([
          getDocs(collection(db, 'merchants', m.merchantId, 'orders')),
          getDocs(collection(db, 'merchants', m.merchantId, 'access_logs')),
        ]);
        return {
          orders: oSnap.docs.map((d) => d.data() as OrderRecord),
          accessLogs: accSnap.docs.map((d) => d.data() as AccessLog),
        };
      }),
    );

    const orders = perMerchantResults
      .flatMap((r) => r.orders)
      .sort((a, b) => b.dateStr.localeCompare(a.dateStr));
    const accessLogs = perMerchantResults.flatMap((r) => r.accessLogs);

    return { merchants, qrCodes, videos, orders, accessLogs, settlements, auditLogs };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_aggregate');
  }
}

export async function saveMerchantAndStorefront(
  input: Omit<Merchant, 'merchantId' | 'createdAt' | 'updatedAt'> & {
    merchantId?: string;
    description?: string;
  },
): Promise<{ merchant: Merchant; qrCode?: QrCodeRecord }> {
  const isNew = !input.merchantId;
  const merchantId = input.merchantId || makeRandomId('M');
  const qrId = isNew ? makeRandomId('QR') : '';
  const ts = serverTimestamp();

  const merchant: Merchant = {
    merchantId,
    name: input.name.trim().slice(0, 120),
    location: input.location.trim().slice(0, 120),
    loginId: input.loginId.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
    ownerEmail: input.ownerEmail.trim().toLowerCase().slice(0, 200),
    feeRate: Math.min(80, Math.max(0, Number(input.feeRate))),
    paymentFeeRate: Math.min(20, Math.max(0, Number(input.paymentFeeRate))),
    bankName: input.bankName.trim().slice(0, 100),
    bankBranch: input.bankBranch.trim().slice(0, 100),
    accountType: input.accountType,
    accountNumber: input.accountNumber.trim().slice(0, 20),
    accountHolder: input.accountHolder.trim().slice(0, 100),
    status: input.status,
  };

  try {
    if (isNew) {
      await setDoc(doc(db, 'merchants', merchantId), {
        ...merchant,
        createdAt: ts,
        updatedAt: ts,
      });

      await setDoc(doc(db, 'storefronts', merchantId), {
        merchantId,
        name: merchant.name,
        location: merchant.location,
        description: (input.description || `${merchant.name}の店内QR限定動画ストアです。`).slice(0, 500),
        activeQrId: qrId,
        isActive: merchant.status === 'active',
        updatedAt: ts,
      });

      const qrCode: QrCodeRecord = {
        qrId,
        merchantId,
        merchantName: merchant.name,
        label: '店頭掲示用デフォルトQR',
        isActive: true,
        issuedAtIso: new Date().toISOString(),
      };
      await setDoc(doc(db, 'qr_codes', qrId), {
        ...qrCode,
        createdAt: ts,
        updatedAt: ts,
      });

      await writeAuditLog(
        'CREATE_MERCHANT',
        'merchant',
        merchantId,
        `取引先「${merchant.name}」（手数料 ${merchant.feeRate}%）を新規登録し、QRコード ${qrId} を自動発行しました`,
      );
      return { merchant, qrCode };
    } else {
      await updateDoc(doc(db, 'merchants', merchantId), {
        name: merchant.name,
        location: merchant.location,
        loginId: merchant.loginId,
        ownerEmail: merchant.ownerEmail,
        feeRate: merchant.feeRate,
        paymentFeeRate: merchant.paymentFeeRate,
        bankName: merchant.bankName,
        bankBranch: merchant.bankBranch,
        accountType: merchant.accountType,
        accountNumber: merchant.accountNumber,
        accountHolder: merchant.accountHolder,
        status: merchant.status,
        updatedAt: ts,
      });
      await updateDoc(doc(db, 'storefronts', merchantId), {
        name: merchant.name,
        location: merchant.location,
        isActive: merchant.status === 'active',
        updatedAt: ts,
      });
      await writeAuditLog(
        'UPDATE_MERCHANT',
        'merchant',
        merchantId,
        `取引先「${merchant.name}」の契約・振込口座情報（手数料 ${merchant.feeRate}% / ${merchant.status === 'active' ? '稼働中' : '停止中'}）を更新しました`,
      );
      return { merchant };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `merchants/${merchantId}`);
  }
}

export async function issueNewQrCode(merchant: Merchant, label: string): Promise<QrCodeRecord> {
  const qrId = makeRandomId('QR');
  const ts = serverTimestamp();
  const qr: QrCodeRecord = {
    qrId,
    merchantId: merchant.merchantId,
    merchantName: merchant.name,
    label: label.trim().slice(0, 100) || '追加発行QRコード',
    isActive: true,
    issuedAtIso: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, 'qr_codes', qrId), {
      ...qr,
      createdAt: ts,
      updatedAt: ts,
    });
    await updateDoc(doc(db, 'storefronts', merchant.merchantId), {
      activeQrId: qrId,
      updatedAt: ts,
    });
    await writeAuditLog(
      'ISSUE_QR',
      'qr_code',
      qrId,
      `取引先「${merchant.name}」向けに専用QRコード ${qrId}（${qr.label}）を発行しました`,
    );
    return qr;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `qr_codes/${qrId}`);
  }
}

export async function toggleQrActive(qr: QrCodeRecord): Promise<void> {
  const nextActive = !qr.isActive;
  try {
    await updateDoc(doc(db, 'qr_codes', qr.qrId), {
      isActive: nextActive,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(
      nextActive ? 'ACTIVATE_QR' : 'REVOKE_QR',
      'qr_code',
      qr.qrId,
      `QRコード ${qr.qrId}（${qr.merchantName}）を${nextActive ? '有効化' : '無効化'}しました`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `qr_codes/${qr.qrId}`);
  }
}

export async function saveVideoItem(
  input: Omit<VideoItem, 'videoId' | 'createdAt' | 'updatedAt'> & { videoId?: string },
): Promise<VideoItem> {
  const isNew = !input.videoId;
  const videoId = input.videoId || makeRandomId('VID');
  const ts = serverTimestamp();
  const data: VideoItem = {
    videoId,
    title: input.title.trim().slice(0, 160),
    titleEn: (input.titleEn || input.title).trim().slice(0, 160),
    titleZh: (input.titleZh || input.title).trim().slice(0, 160),
    titleKo: (input.titleKo || input.title).trim().slice(0, 160),
    description: input.description.trim().slice(0, 1000),
    descriptionEn: (input.descriptionEn || input.description).trim().slice(0, 1000),
    category: input.category.trim().slice(0, 60) || '限定映像',
    price: Math.min(1_000_000, Math.max(100, Math.round(Number(input.price)))),
    durationSec: Math.min(18_000, Math.max(5, Math.round(Number(input.durationSec)))),
    fileSizeMb: Math.min(10_000, Math.max(1, Math.round(Number(input.fileSizeMb)))),
    thumbnailUrl: input.thumbnailUrl.trim().slice(0, 500),
    samplePreviewSeconds: Math.min(60, Math.max(3, Math.round(Number(input.samplePreviewSeconds || 10)))),
    storagePath: (input.storagePath || `vault/videos/${videoId.toLowerCase()}.mp4`).slice(0, 300),
    isPublished: Boolean(input.isPublished),
  };

  try {
    if (isNew) {
      await setDoc(doc(db, 'videos', videoId), { ...data, createdAt: ts, updatedAt: ts });
      await writeAuditLog(
        'CREATE_VIDEO',
        'video',
        videoId,
        `動画「${data.title}」（¥${data.price.toLocaleString()}）を登録しました`,
      );
    } else {
      await updateDoc(doc(db, 'videos', videoId), {
        title: data.title,
        titleEn: data.titleEn,
        titleZh: data.titleZh,
        titleKo: data.titleKo,
        description: data.description,
        descriptionEn: data.descriptionEn,
        category: data.category,
        price: data.price,
        durationSec: data.durationSec,
        fileSizeMb: data.fileSizeMb,
        thumbnailUrl: data.thumbnailUrl,
        samplePreviewSeconds: data.samplePreviewSeconds,
        storagePath: data.storagePath,
        isPublished: data.isPublished,
        updatedAt: ts,
      });
      await writeAuditLog(
        'UPDATE_VIDEO',
        'video',
        videoId,
        `動画「${data.title}」（¥${data.price.toLocaleString()} / ${data.isPublished ? '公開' : '非公開'}）を更新しました`,
      );
    }
    return data;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `videos/${videoId}`);
  }
}

export async function processOrderRefund(order: OrderRecord, reason: string): Promise<void> {
  const path = `merchants/${order.merchantId}/orders/${order.orderId}`;
  const cleanReason = reason.trim().slice(0, 300) || '管理者によるキャンセル・返金処理';
  try {
    await updateDoc(doc(db, 'merchants', order.merchantId, 'orders', order.orderId), {
      status: 'refunded',
      refundReason: cleanReason,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(
      'REFUND_ORDER',
      'order',
      order.orderId,
      `注文 ${order.orderId}（${order.merchantName} / ¥${order.amount.toLocaleString()}）を返金処理しました。理由: ${cleanReason}`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function runMonthlySettlementAggregation(
  periodMonth: string,
  merchants: Merchant[],
  allOrders: OrderRecord[],
  existingSettlements: SettlementRecord[],
): Promise<number> {
  const ts = serverTimestamp();
  const payoutDueDate = getPayoutDueDate(periodMonth);
  let count = 0;

  try {
    for (const m of merchants) {
      const settlementId = `SET-${periodMonth.replace('-', '')}-${m.merchantId}`;
      const existing = existingSettlements.find((s) => s.settlementId === settlementId);
      if (existing && existing.status === 'paid') {
        continue; // Terminal locked paid settlements are preserved
      }

      const monthOrders = allOrders.filter(
        (o) => o.merchantId === m.merchantId && o.monthStr === periodMonth,
      );
      const paidOrders = monthOrders.filter((o) => o.status === 'paid');
      const refundedOrders = monthOrders.filter((o) => o.status === 'refunded');

      let grossSales = 0;
      let paymentFeeTotal = 0;
      let platformFeeTotal = 0;
      let netPayout = 0;

      // Apply each merchant's contracted feeRate & paymentFeeRate strictly
      for (const o of paidOrders) {
        const fees = calculateOrderFees(o.amount, m.feeRate, m.paymentFeeRate);
        grossSales += fees.amount;
        paymentFeeTotal += fees.paymentFee;
        platformFeeTotal += fees.platformFee;
        netPayout += fees.merchantPayout;
      }

      const refundDeduction = refundedOrders.reduce((s, o) => s + o.amount, 0);

      if (existing) {
        await updateDoc(doc(db, 'settlements', settlementId), {
          orderCount: paidOrders.length,
          refundCount: refundedOrders.length,
          grossSales,
          refundDeduction,
          paymentFeeTotal,
          platformFeeTotal,
          netPayout,
          payoutDueDate,
          updatedAt: ts,
        });
      } else {
        await setDoc(doc(db, 'settlements', settlementId), {
          settlementId,
          merchantId: m.merchantId,
          merchantName: m.name,
          merchantOwnerEmail: m.ownerEmail,
          periodMonth,
          orderCount: paidOrders.length,
          refundCount: refundedOrders.length,
          grossSales,
          refundDeduction,
          paymentFeeTotal,
          platformFeeTotal,
          netPayout,
          payoutDueDate,
          status: 'pending',
          paidAtIso: '',
          createdAt: ts,
          updatedAt: ts,
        });
      }
      count++;
    }

    await writeAuditLog(
      'AGGREGATE_SETTLEMENTS',
      'settlement',
      periodMonth,
      `${periodMonth}月度の月次精算を集計しました（対象取引先 ${count}社）`,
    );
    return count;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `settlements/${periodMonth}`);
  }
}

export async function markSettlementAsPaid(settlement: SettlementRecord): Promise<void> {
  const path = `settlements/${settlement.settlementId}`;
  try {
    await updateDoc(doc(db, 'settlements', settlement.settlementId), {
      status: 'paid',
      paidAtIso: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(
      'MARK_SETTLEMENT_PAID',
      'settlement',
      settlement.settlementId,
      `${settlement.periodMonth}月度 精算（${settlement.merchantName} / 振込額 ¥${settlement.netPayout.toLocaleString()}）を振込済に更新しました`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
