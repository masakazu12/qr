import {
  collection,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
  WriteBatch,
  writeBatch,
} from 'firebase/firestore';
import {
  AccessLog,
  Merchant,
  OrderRecord,
  PaymentMethod,
  QrCodeRecord,
  SettlementRecord,
  Storefront,
  VideoItem,
} from '../types/models';
import { calculateOrderFees, getPayoutDueDate } from './finance';
import { BOOTSTRAP_ADMIN_EMAIL, db, handleFirestoreError, OperationType } from './firebase';

export const VIDEO_THUMBNAILS = [
  {
    label: '京都・宇治抹茶の点前',
    url: '/src/assets/images/video_artisan_matcha_1795762792410.jpg',
  },
  {
    label: 'ハンドドリップ珈琲抽出',
    url: '/src/assets/images/video_barista_pour_1795762794159.jpg',
  },
  {
    label: '江戸前鮨 職人の包丁捌き',
    url: '/src/assets/images/video_sushi_craft_1795762794417.jpg',
  },
  {
    label: '益子焼 轆轤と土の記録',
    url: '/src/assets/images/video_pottery_wheel_1795762794893.jpg',
  },
  {
    label: '雨上がりの京都・苔庭散策',
    url: '/src/assets/images/video_garden_walk_1795762795402.jpg',
  },
];

export const INITIAL_STOREFRONTS: Storefront[] = [
  {
    merchantId: 'M-KYOTO-01',
    name: '京都 宇治茶寮 翠月',
    location: '京都府宇治市',
    description: '創業百二十年の茶舗から、職人の手仕事と京都の四季を収めた店内QR限定4K映像をお届けします。',
    activeQrId: 'QR-KYOTO-01',
    isActive: true,
  },
  {
    merchantId: 'M-TOKYO-02',
    name: '蔵前ロースタリー KOMA',
    location: '東京都台東区蔵前',
    description: '自家焙煎の抽出メソッドとバリスタの手元をじっくり学べる、来店客限定のオリジナル解説動画。',
    activeQrId: 'QR-TOKYO-02',
    isActive: true,
  },
  {
    merchantId: 'M-GINZA-03',
    name: '銀座 江戸前 鮨 湊',
    location: '東京都中央区銀座',
    description: 'カウンター越しの包丁捌きと日本の器・庭園美を高精細カメラで記録した特別映像コレクション。',
    activeQrId: 'QR-GINZA-03',
    isActive: true,
  },
];

export const INITIAL_MERCHANTS: Merchant[] = [
  {
    merchantId: 'M-KYOTO-01',
    name: '京都 宇治茶寮 翠月',
    location: '京都府宇治市',
    loginId: 'kyoto_suigetsu',
    ownerEmail: BOOTSTRAP_ADMIN_EMAIL,
    feeRate: 30,
    paymentFeeRate: 3.6,
    bankName: '京都銀行',
    bankBranch: '宇治支店',
    accountType: '普通',
    accountNumber: '1248903',
    accountHolder: 'カ）ウジサリョウスイゲツ',
    status: 'active',
  },
  {
    merchantId: 'M-TOKYO-02',
    name: '蔵前ロースタリー KOMA',
    location: '東京都台東区蔵前',
    loginId: 'kuramae_koma',
    ownerEmail: 'koma-roastery@example.jp',
    feeRate: 25,
    paymentFeeRate: 3.6,
    bankName: '三菱UFJ銀行',
    bankBranch: '浅草橋支店',
    accountType: '普通',
    accountNumber: '4821094',
    accountHolder: 'コマロースタリー（同）',
    status: 'active',
  },
  {
    merchantId: 'M-GINZA-03',
    name: '銀座 江戸前 鮨 湊',
    location: '東京都中央区銀座',
    loginId: 'ginza_minato',
    ownerEmail: 'minato-ginza@example.jp',
    feeRate: 30,
    paymentFeeRate: 3.6,
    bankName: '三井住友銀行',
    bankBranch: '銀座支店',
    accountType: '当座',
    accountNumber: '0932155',
    accountHolder: 'カ）ギンザミナト',
    status: 'active',
  },
];

export const INITIAL_QR_CODES: QrCodeRecord[] = [
  {
    qrId: 'QR-KYOTO-01',
    merchantId: 'M-KYOTO-01',
    merchantName: '京都 宇治茶寮 翠月',
    label: '店内テーブルPOP用（本館1F）',
    isActive: true,
    issuedAtIso: '2026-10-01T09:00:00Z',
  },
  {
    qrId: 'QR-TOKYO-02',
    merchantId: 'M-TOKYO-02',
    merchantName: '蔵前ロースタリー KOMA',
    label: 'レジ横アクリルスタンド用',
    isActive: true,
    issuedAtIso: '2026-10-05T10:30:00Z',
  },
  {
    qrId: 'QR-GINZA-03',
    merchantId: 'M-GINZA-03',
    merchantName: '銀座 江戸前 鮨 湊',
    label: 'お品書き巻末QRカード用',
    isActive: true,
    issuedAtIso: '2026-10-10T11:00:00Z',
  },
];

export const INITIAL_VIDEOS: VideoItem[] = [
  {
    videoId: 'VID-MATCHA-01',
    title: '宇治石臼挽き・濃茶と薄茶の点て方 完全記録',
    titleEn: 'Stone-Milled Uji Matcha: Master Whisking Guide',
    titleZh: '宇治石磨抹茶：浓茶与薄茶点茶全记录',
    titleKo: '우지 맷돌 말차: 명인의 다도 완전 기록',
    description:
      '茶師歴四十五年の亭主による湯温管理、茶筅の振り、きめ細かな泡立ちまでを4K・高音質で収録。ご自宅でも本格的な一服を再現できます。',
    descriptionEn:
      'Filmed in 4K at an Uji tea house: master water temperature, chasen wrist motion, and velvety crema to recreate authentic matcha at home.',
    category: '茶道・日本文化',
    price: 1000,
    durationSec: 745,
    fileSizeMb: 480,
    thumbnailUrl: VIDEO_THUMBNAILS[0].url,
    samplePreviewSeconds: 10,
    storagePath: 'vault/videos/vid_matcha_01_4k.mp4',
    isPublished: true,
  },
  {
    videoId: 'VID-COFFEE-02',
    title: '蔵前流ハンドドリップ抽出メソッド — 浅煎りの甘みを引き出す',
    titleEn: 'Kuramae Hand-Drip Pour-Over Extraction Method',
    titleZh: '藏前手冲咖啡萃取法：释放浅烘甘甜',
    titleKo: '쿠라마에 핸드드립 추출법 — 라이트 로스트의 단맛',
    description:
      '蒸らし30秒の注湯スピード、湯温91℃のコントロール、挽き目による味わいの変化を手元クローズアップで丁寧に解説します。',
    descriptionEn:
      'Step-by-step pour-over recipe focusing on 30-second bloom flow rate, 91°C thermal stability, and grind calibration for crisp sweetness.',
    category: '珈琲・抽出技術',
    price: 1200,
    durationSec: 610,
    fileSizeMb: 390,
    thumbnailUrl: VIDEO_THUMBNAILS[1].url,
    samplePreviewSeconds: 10,
    storagePath: 'vault/videos/vid_coffee_02_4k.mp4',
    isPublished: true,
  },
  {
    videoId: 'VID-SUSHI-03',
    title: '江戸前鮨 仕込みと柳刃包丁の技 — 旬魚の旨味を引き出す仕事',
    titleEn: 'Edomae Sushi Craft: Yanagiba Knife & Seasonal Prep',
    titleZh: '江户前寿司：旬鱼熟成与柳刃刀法纪录',
    titleKo: '에도마에 스시: 야나기바 칼질과 제철 손질 기록',
    description:
      '銀座カウンターの開店前に行われる締め・熟成・切り付けの所作を無音に近い臨場感で収めた、料理ファン必見のドキュメンタリー映像。',
    descriptionEn:
      'An intimate pre-service documentary inside a Ginza sushi counter, capturing curing, aging, and precision yanagiba slicing.',
    category: '料理・職人技',
    price: 1500,
    durationSec: 920,
    fileSizeMb: 640,
    thumbnailUrl: VIDEO_THUMBNAILS[2].url,
    samplePreviewSeconds: 10,
    storagePath: 'vault/videos/vid_sushi_03_4k.mp4',
    isPublished: true,
  },
  {
    videoId: 'VID-POTTERY-04',
    title: '益子焼 轆轤と土の対話 — 一客の茶碗が生まれるまで',
    titleEn: 'Mashiko Stoneware: Shaping a Tea Bowl on the Wheel',
    titleZh: '益子烧陶艺：从原土到茶碗的拉坯诞生',
    titleKo: '마시코 도자기: 물레 위에서 탄생하는 다완의 기록',
    description:
      '土練りから轆轤挽き、削り、釉薬掛けまで、窯元の静かな午後の光とともに記録した工藝アーカイブ作品です。',
    descriptionEn:
      'Follow raw Mashiko clay from wedging and wheel throwing to trimming and glazing in soft sunlit workshop stillness.',
    category: '伝統工藝',
    price: 1000,
    durationSec: 830,
    fileSizeMb: 520,
    thumbnailUrl: VIDEO_THUMBNAILS[3].url,
    samplePreviewSeconds: 10,
    storagePath: 'vault/videos/vid_pottery_04_4k.mp4',
    isPublished: true,
  },
  {
    videoId: 'VID-GARDEN-05',
    title: '雨上がりの京都・苔庭と竹林 4K環境映像（バイノーラル収録）',
    titleEn: 'Kyoto Moss Garden After Rain — 4K Binaural Walk',
    titleZh: '雨后京都苔庭与竹林 4K 双耳自然音影像',
    titleKo: '비 갠 교토 이끼 정원과 대숲 4K 바이노럴 영상',
    description:
      '早朝の露に濡れた苔と石灯籠、せせらぎと鳥のさえずりを立体音響で収録。旅の記憶をそのまま持ち帰れる環境映像です。',
    descriptionEn:
      'Binaural 4K walking film through a misty Kyoto moss garden after light rain—bring the calm atmosphere of your visit home.',
    category: '風景・環境映像',
    price: 800,
    durationSec: 1200,
    fileSizeMb: 790,
    thumbnailUrl: VIDEO_THUMBNAILS[4].url,
    samplePreviewSeconds: 10,
    storagePath: 'vault/videos/vid_garden_05_4k.mp4',
    isPublished: true,
  },
];

async function commitChunkedBatches(
  operations: Array<(batch: WriteBatch) => void>,
  maxOpsPerBatch: number,
  stagePath: string,
): Promise<void> {
  if (operations.length === 0) return;
  try {
    const chunks: Array<Array<(batch: WriteBatch) => void>> = [];
    for (let i = 0; i < operations.length; i += maxOpsPerBatch) {
      chunks.push(operations.slice(i, i + maxOpsPerBatch));
    }
    // Commit up to 5 independent small batches concurrently; each batch has its own 20-call security rule budget
    for (let i = 0; i < chunks.length; i += 5) {
      const wave = chunks.slice(i, i + 5);
      await Promise.all(
        wave.map(async (chunk) => {
          const batch = writeBatch(db);
          for (const op of chunk) {
            op(batch);
          }
          await batch.commit();
        }),
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, stagePath);
  }
}

/**
 * Seeds Firestore with realistic merchants, storefronts, QR codes, videos,
 * 30 days of QR access logs, orders, download logs, and monthly settlements.
 * Executed only by an authenticated Admin.
 *
 * Safe to re-run (idempotent): checks existing IDs first and commits in small
 * batches so every batch stays strictly under Firestore Security Rules' 20
 * get()/exists() document-access limit.
 */
export async function seedInitialDatabase(actorUid: string, actorEmail: string): Promise<void> {
  const ts = serverTimestamp();

  // Inspect existing root collections so re-seeding never violates immutable createdAt / append-only rules
  let existingStorefronts = new Set<string>();
  let existingMerchants = new Set<string>();
  let existingVideos = new Set<string>();
  let existingQrs = new Set<string>();
  let existingSettlements = new Set<string>();
  try {
    const [sfSnap, mSnap, vSnap, qrSnap, setSnap] = await Promise.all([
      getDocs(collection(db, 'storefronts')),
      getDocs(collection(db, 'merchants')),
      getDocs(collection(db, 'videos')),
      getDocs(collection(db, 'qr_codes')),
      getDocs(collection(db, 'settlements')),
    ]);
    existingStorefronts = new Set(sfSnap.docs.map((d) => d.id));
    existingMerchants = new Set(mSnap.docs.map((d) => d.id));
    existingVideos = new Set(vSnap.docs.map((d) => d.id));
    existingQrs = new Set(qrSnap.docs.map((d) => d.id));
    existingSettlements = new Set(setSnap.docs.map((d) => d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'batch_seed/preflight_root');
  }

  // Stage 1: Root entities (storefronts, merchants, videos) — 0..1 exists() per write
  const stage1Ops: Array<(batch: WriteBatch) => void> = [];
  for (const sf of INITIAL_STOREFRONTS) {
    if (!existingStorefronts.has(sf.merchantId)) {
      stage1Ops.push((batch) => {
        batch.set(doc(db, 'storefronts', sf.merchantId), {
          ...sf,
          updatedAt: ts,
        });
      });
    }
  }
  for (const m of INITIAL_MERCHANTS) {
    if (!existingMerchants.has(m.merchantId)) {
      stage1Ops.push((batch) => {
        batch.set(doc(db, 'merchants', m.merchantId), {
          ...m,
          createdAt: ts,
          updatedAt: ts,
        });
      });
    }
  }
  for (const vid of INITIAL_VIDEOS) {
    if (!existingVideos.has(vid.videoId)) {
      stage1Ops.push((batch) => {
        batch.set(doc(db, 'videos', vid.videoId), {
          ...vid,
          createdAt: ts,
          updatedAt: ts,
        });
      });
    }
  }
  await commitChunkedBatches(stage1Ops, 8, 'batch_seed/stage1_root');

  // Prepare sample orders so settlements & orders stay mathematically synchronized
  const sampleOrdersSpec: {
    orderId: string;
    merchantIdx: number;
    videoIdx: number;
    method: PaymentMethod;
    dateStr: string;
    status: 'paid' | 'refunded';
    dlCount: number;
    refundReason: string;
  }[] = [
    // Previous month (2026-10) - settled & paid
    { orderId: 'ORD-2610-001', merchantIdx: 0, videoIdx: 0, method: 'apple_pay', dateStr: '2026-10-08', status: 'paid', dlCount: 2, refundReason: '' },
    { orderId: 'ORD-2610-002', merchantIdx: 0, videoIdx: 4, method: 'card', dateStr: '2026-10-14', status: 'paid', dlCount: 1, refundReason: '' },
    { orderId: 'ORD-2610-003', merchantIdx: 0, videoIdx: 3, method: 'paypay', dateStr: '2026-10-21', status: 'paid', dlCount: 1, refundReason: '' },
    { orderId: 'ORD-2610-004', merchantIdx: 1, videoIdx: 1, method: 'card', dateStr: '2026-10-12', status: 'paid', dlCount: 1, refundReason: '' },
    { orderId: 'ORD-2610-005', merchantIdx: 1, videoIdx: 1, method: 'google_pay', dateStr: '2026-10-25', status: 'paid', dlCount: 2, refundReason: '' },
    { orderId: 'ORD-2610-006', merchantIdx: 2, videoIdx: 2, method: 'card', dateStr: '2026-10-19', status: 'paid', dlCount: 1, refundReason: '' },

    // Current month (2026-11) - active & pending settlement
    { orderId: 'ORD-2611-001', merchantIdx: 0, videoIdx: 0, method: 'apple_pay', dateStr: '2026-11-03', status: 'paid', dlCount: 2, refundReason: '' },
    { orderId: 'ORD-2611-002', merchantIdx: 0, videoIdx: 4, method: 'paypay', dateStr: '2026-11-06', status: 'paid', dlCount: 1, refundReason: '' },
    { orderId: 'ORD-2611-003', merchantIdx: 0, videoIdx: 0, method: 'card', dateStr: '2026-11-11', status: 'paid', dlCount: 1, refundReason: '' },
    { orderId: 'ORD-2611-004', merchantIdx: 0, videoIdx: 3, method: 'apple_pay', dateStr: '2026-11-15', status: 'paid', dlCount: 2, refundReason: '' },
    { orderId: 'ORD-2611-005', merchantIdx: 0, videoIdx: 2, method: 'card', dateStr: '2026-11-19', status: 'refunded', dlCount: 0, refundReason: 'お客様の重複決済申し出による返金処理' },
    { orderId: 'ORD-2611-006', merchantIdx: 0, videoIdx: 0, method: 'google_pay', dateStr: '2026-11-23', status: 'paid', dlCount: 1, refundReason: '' },
    { orderId: 'ORD-2611-007', merchantIdx: 0, videoIdx: 4, method: 'apple_pay', dateStr: '2026-11-26', status: 'paid', dlCount: 1, refundReason: '' },
    { orderId: 'ORD-2611-008', merchantIdx: 1, videoIdx: 1, method: 'paypay', dateStr: '2026-11-05', status: 'paid', dlCount: 1, refundReason: '' },
    { orderId: 'ORD-2611-009', merchantIdx: 1, videoIdx: 1, method: 'apple_pay', dateStr: '2026-11-14', status: 'paid', dlCount: 2, refundReason: '' },
    { orderId: 'ORD-2611-010', merchantIdx: 1, videoIdx: 3, method: 'card', dateStr: '2026-11-22', status: 'paid', dlCount: 1, refundReason: '' },
    { orderId: 'ORD-2611-011', merchantIdx: 2, videoIdx: 2, method: 'card', dateStr: '2026-11-09', status: 'paid', dlCount: 1, refundReason: '' },
    { orderId: 'ORD-2611-012', merchantIdx: 2, videoIdx: 0, method: 'apple_pay', dateStr: '2026-11-21', status: 'paid', dlCount: 1, refundReason: '' },
  ];

  const seededOrders: OrderRecord[] = sampleOrdersSpec.map((item) => {
    const m = INITIAL_MERCHANTS[item.merchantIdx];
    const qr = INITIAL_QR_CODES[item.merchantIdx];
    const vid = INITIAL_VIDEOS[item.videoIdx];
    const fees = calculateOrderFees(vid.price, m.feeRate, m.paymentFeeRate);
    const monthStr = item.dateStr.slice(0, 7);

    return {
      orderId: item.orderId,
      merchantId: m.merchantId,
      merchantName: m.name,
      qrId: qr.qrId,
      videoId: vid.videoId,
      videoTitle: vid.title,
      amount: fees.amount,
      paymentFee: fees.paymentFee,
      platformFee: fees.platformFee,
      merchantPayout: fees.merchantPayout,
      paymentMethod: item.method,
      status: item.status,
      downloadToken: `DLTOK_${item.orderId.replace(/-/g, '')}_SECURE99`,
      downloadCount: item.dlCount,
      maxDownloads: 3,
      expiresAtIso: '2026-12-31T23:59:59Z',
      refundReason: item.refundReason,
      dateStr: item.dateStr,
      monthStr,
    };
  });

  // Stage 2: Merchant-dependent collections (qr_codes, settlements) — max 2 exists() per write -> batch of 6 (<= 12)
  const stage2Ops: Array<(batch: WriteBatch) => void> = [];
  for (const qr of INITIAL_QR_CODES) {
    if (!existingQrs.has(qr.qrId)) {
      stage2Ops.push((batch) => {
        batch.set(doc(db, 'qr_codes', qr.qrId), {
          ...qr,
          createdAt: ts,
          updatedAt: ts,
        });
      });
    }
  }

  for (const periodMonth of ['2026-10', '2026-11']) {
    for (const m of INITIAL_MERCHANTS) {
      const settlementId = `SET-${periodMonth.replace('-', '')}-${m.merchantId}`;
      if (existingSettlements.has(settlementId)) continue;

      const mOrders = seededOrders.filter(
        (o) => o.merchantId === m.merchantId && o.monthStr === periodMonth,
      );
      const paidOrders = mOrders.filter((o) => o.status === 'paid');
      const refundedOrders = mOrders.filter((o) => o.status === 'refunded');
      const grossSales = paidOrders.reduce((s, o) => s + o.amount, 0);
      const refundDeduction = refundedOrders.reduce((s, o) => s + o.amount, 0);
      const paymentFeeTotal = paidOrders.reduce((s, o) => s + o.paymentFee, 0);
      const platformFeeTotal = paidOrders.reduce((s, o) => s + o.platformFee, 0);
      const netPayout = paidOrders.reduce((s, o) => s + o.merchantPayout, 0);

      const isPaid = periodMonth === '2026-10';
      const settlement: SettlementRecord = {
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
        payoutDueDate: getPayoutDueDate(periodMonth),
        status: isPaid ? 'paid' : 'pending',
        paidAtIso: isPaid ? '2026-11-25T05:00:00Z' : '',
      };
      stage2Ops.push((batch) => {
        batch.set(doc(db, 'settlements', settlementId), {
          ...settlement,
          createdAt: ts,
          updatedAt: ts,
        });
      });
    }
  }
  await commitChunkedBatches(stage2Ops, 6, 'batch_seed/stage2_qr_settlements');

  // Inspect existing subcollection docs for seeded merchants before creating orders/access_logs/download_logs
  const existingOrderIds = new Set<string>();
  const existingAccessLogIds = new Set<string>();
  const existingDownloadLogIds = new Set<string>();
  try {
    await Promise.all(
      INITIAL_MERCHANTS.map(async (m) => {
        const [oSnap, accSnap, dlSnap] = await Promise.all([
          getDocs(collection(db, 'merchants', m.merchantId, 'orders')),
          getDocs(collection(db, 'merchants', m.merchantId, 'access_logs')),
          getDocs(collection(db, 'merchants', m.merchantId, 'download_logs')),
        ]);
        oSnap.docs.forEach((d) => existingOrderIds.add(`${m.merchantId}/${d.id}`));
        accSnap.docs.forEach((d) => existingAccessLogIds.add(`${m.merchantId}/${d.id}`));
        dlSnap.docs.forEach((d) => existingDownloadLogIds.add(`${m.merchantId}/${d.id}`));
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'batch_seed/preflight_subcollections');
  }

  // Stage 3a: Orders — 3..4 exists() per write -> batch of 4 (<= 16 calls per batch)
  const orderOps: Array<(batch: WriteBatch) => void> = [];
  for (const orderDoc of seededOrders) {
    if (!existingOrderIds.has(`${orderDoc.merchantId}/${orderDoc.orderId}`)) {
      orderOps.push((batch) => {
        batch.set(doc(db, 'merchants', orderDoc.merchantId, 'orders', orderDoc.orderId), {
          ...orderDoc,
          createdAt: ts,
          updatedAt: ts,
        });
      });
    }
  }
  await commitChunkedBatches(orderOps, 4, 'batch_seed/stage3_orders');

  // Stage 3b: Access logs — 2 exists() per write -> batch of 6 (<= 12 calls per batch)
  const accessDates = [
    '2026-10-08', '2026-10-14', '2026-10-21',
    '2026-11-02', '2026-11-03', '2026-11-06', '2026-11-09',
    '2026-11-11', '2026-11-14', '2026-11-15', '2026-11-19',
    '2026-11-21', '2026-11-23', '2026-11-25', '2026-11-26',
  ];
  const devices: AccessLog['deviceType'][] = ['iOS', 'Android', 'iOS', 'Desktop'];
  const accessOps: Array<(batch: WriteBatch) => void> = [];
  let logSeq = 1;
  for (const dateStr of accessDates) {
    const monthStr = dateStr.slice(0, 7);
    for (let mIdx = 0; mIdx < INITIAL_MERCHANTS.length; mIdx++) {
      const countForMerchant = mIdx === 0 ? 3 : 2;
      for (let k = 0; k < countForMerchant; k++) {
        const m = INITIAL_MERCHANTS[mIdx];
        const qr = INITIAL_QR_CODES[mIdx];
        const logId = `ACC-${String(logSeq++).padStart(4, '0')}`;
        const deviceType = devices[(logSeq + k) % devices.length];
        if (!existingAccessLogIds.has(`${m.merchantId}/${logId}`)) {
          accessOps.push((batch) => {
            batch.set(doc(db, 'merchants', m.merchantId, 'access_logs', logId), {
              logId,
              qrId: qr.qrId,
              merchantId: m.merchantId,
              deviceType,
              dateStr,
              monthStr,
              createdAt: ts,
            });
          });
        }
      }
    }
  }
  await commitChunkedBatches(accessOps, 6, 'batch_seed/stage3_access_logs');

  // Stage 4a: Download logs — exists() + get() = 2 calls per write -> batch of 6 (<= 12 calls per batch)
  const downloadOps: Array<(batch: WriteBatch) => void> = [];
  for (const orderDoc of seededOrders) {
    if (orderDoc.downloadCount > 0 && orderDoc.status === 'paid') {
      const dlId = `DL-${orderDoc.orderId}-1`;
      if (!existingDownloadLogIds.has(`${orderDoc.merchantId}/${dlId}`)) {
        downloadOps.push((batch) => {
          batch.set(doc(db, 'merchants', orderDoc.merchantId, 'download_logs', dlId), {
            dlId,
            orderId: orderDoc.orderId,
            merchantId: orderDoc.merchantId,
            videoId: orderDoc.videoId,
            downloadNumber: 1,
            dateStr: orderDoc.dateStr,
            monthStr: orderDoc.monthStr,
            createdAt: ts,
          });
        });
      }
    }
  }
  await commitChunkedBatches(downloadOps, 6, 'batch_seed/stage4_download_logs');

  // Stage 4b: Append-only audit log
  const totalCreated =
    stage1Ops.length + stage2Ops.length + orderOps.length + accessOps.length + downloadOps.length;
  const auditId = `AUD-INIT-${Date.now()}`;
  try {
    await setDoc(doc(db, 'audit_logs', auditId), {
      auditId,
      actorUid,
      actorEmail,
      action: 'SEED_DATABASE',
      targetType: 'system',
      targetId: 'initial_dataset',
      summary:
        totalCreated > 0
          ? `初期サンプルデータを投入しました（新規追加 ${totalCreated}件：店舗・QR・動画・注文・アクセス・DL・精算）`
          : '初期サンプルデータの整合性を確認しました（すべて投入済み）',
      createdAt: ts,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `audit_logs/${auditId}`);
  }
}
