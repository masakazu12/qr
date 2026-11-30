import { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import QRCode from 'qrcode';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Building2,
  Calculator,
  CheckCircle2,
  ClipboardList,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileVideo,
  Film,
  ImagePlus,
  Loader2,
  LogIn,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import {
  AccessLog,
  AuditLogRecord,
  Merchant,
  OrderRecord,
  QrCodeRecord,
  SettlementRecord,
  VideoItem,
} from '../types/models';
import {
  exportBankTransferCsv,
  exportMerchantOrdersCsv,
  formatDuration,
  formatJapaneseDate,
  formatYen,
  getPaymentMethodLabel,
  getTodayStrings,
} from '../lib/finance';
import {
  fetchAllAdminData,
  issueNewQrCode,
  markSettlementAsPaid,
  processOrderRefund,
  runMonthlySettlementAggregation,
  saveMerchantAndStorefront,
  saveVideoItem,
  toggleQrActive,
} from '../lib/firestoreApi';
import { seedInitialDatabase, VIDEO_THUMBNAILS } from '../lib/seedData';
import { buildStoreUrl } from '../lib/routes';
import {
  getVideoFormatLabel,
  inferImageMimeType,
  inferVideoMimeType,
  inspectVideoFile,
  isUploadedMediaVideoPath,
  MAX_THUMBNAIL_UPLOAD_MB,
  MAX_VIDEO_UPLOAD_MB,
  uploadThumbnailBlob,
  uploadVideoFile,
} from '../lib/videoUpload';
import { VideoThumbnail } from './VideoThumbnail';

interface AdminConsoleProps {
  user: User | null;
  isAdmin: boolean;
  onLogin: () => Promise<void>;
  onDataChanged: () => void;
  onPreviewMerchant: (merchantId: string) => void;
  onOpenStorefrontQr: (merchantId: string, qrId: string) => void;
}

type AdminTab =
  | 'sales'
  | 'merchants'
  | 'qr'
  | 'videos'
  | 'settlements'
  | 'refunds'
  | 'audit';

export function AdminConsole({
  user,
  isAdmin,
  onLogin,
  onDataChanged,
  onPreviewMerchant,
  onOpenStorefrontQr,
}: AdminConsoleProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('sales');
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState('');

  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [qrCodes, setQrCodes] = useState<QrCodeRecord[]>([]);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [accessLogs, setAccessLogs] = useState<AccessLog[]>([]);
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);

  // Filters
  const [salesSearch, setSalesSearch] = useState('');
  const [salesMerchantFilter, setSalesMerchantFilter] = useState('ALL');
  const [settlementMonth, setSettlementMonth] = useState(getTodayStrings().monthStr);

  // QR dataURL cache & printable POP selection
  const [qrImages, setQrImages] = useState<Record<string, string>>({});
  const [printQr, setPrintQr] = useState<QrCodeRecord | null>(null);
  const [newQrMerchantId, setNewQrMerchantId] = useState('');
  const [newQrLabel, setNewQrLabel] = useState('');

  // Merchant modal
  const [merchantModalOpen, setMerchantModalOpen] = useState(false);
  const [editingMerchant, setEditingMerchant] = useState<Merchant | null>(null);
  const [mForm, setMForm] = useState({
    name: '',
    location: '',
    loginId: '',
    ownerEmail: '',
    feeRate: 30,
    paymentFeeRate: 3.6,
    bankName: '',
    bankBranch: '',
    accountType: '普通' as '普通' | '当座',
    accountNumber: '',
    accountHolder: '',
    status: 'active' as 'active' | 'suspended',
    description: '',
  });

  // Video modal & upload state
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [editingVideo, setEditingVideo] = useState<VideoItem | null>(null);
  const [isDraggingVideo, setIsDraggingVideo] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploadingVideo, setIsUploadingVideo] = useState(false);
  const [isUploadingThumb, setIsUploadingThumb] = useState(false);
  const [isSavingVideo, setIsSavingVideo] = useState(false);
  const [videoUploadError, setVideoUploadError] = useState('');
  const [vForm, setVForm] = useState({
    title: '',
    titleEn: '',
    titleZh: '',
    titleKo: '',
    description: '',
    descriptionEn: '',
    category: '茶道・日本文化',
    price: 1000,
    durationSec: 600,
    fileSizeMb: 420,
    thumbnailUrl: VIDEO_THUMBNAILS[0].url,
    samplePreviewSeconds: 10,
    storagePath: '',
    isPublished: true,
  });

  // Refund modal
  const [refundTarget, setRefundTarget] = useState<OrderRecord | null>(null);
  const [refundReason, setRefundReason] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const loadAll = useCallback(async () => {
    if (!user || !isAdmin) return;
    setLoading(true);
    try {
      const data = await fetchAllAdminData();
      setMerchants(data.merchants);
      setQrCodes(data.qrCodes);
      setVideos(data.videos);
      setOrders(data.orders);
      setAccessLogs(data.accessLogs);
      setSettlements(data.settlements);
      setAuditLogs(data.auditLogs);
      if (data.merchants.length > 0 && !newQrMerchantId) {
        setNewQrMerchantId(data.merchants[0].merchantId);
      }
    } finally {
      setLoading(false);
    }
  }, [user, isAdmin, newQrMerchantId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Generate real scannable QR images whenever qrCodes updates
  useEffect(() => {
    if (qrCodes.length === 0) return;
    let cancelled = false;
    void (async () => {
      const next: Record<string, string> = {};
      for (const qr of qrCodes) {
        const targetUrl = buildStoreUrl(qr.merchantId, qr.qrId);
        try {
          next[qr.qrId] = await QRCode.toDataURL(targetUrl, {
            width: 480,
            margin: 2,
            color: { dark: '#111827', light: '#FFFFFF' },
          });
        } catch {
          // ignore
        }
      }
      if (!cancelled) setQrImages(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [qrCodes]);

  const handleSeedDatabase = async () => {
    if (!user || !user.email) return;
    setSeeding(true);
    try {
      await seedInitialDatabase(user.uid, user.email);
      await loadAll();
      onDataChanged();
      showToast('初期サンプルデータ（3店舗・5動画・注文・精算）をデータベースへ投入しました。');
    } catch {
      showToast('初期データの投入に失敗しました。権限とネットワーク接続を確認のうえ再度お試しください。');
    } finally {
      setSeeding(false);
    }
  };

  // KPI calculations
  const globalKpis = useMemo(() => {
    const paid = orders.filter((o) => o.status === 'paid');
    const refunded = orders.filter((o) => o.status === 'refunded');
    return {
      grossSales: paid.reduce((s, o) => s + o.amount, 0),
      platformRevenue: paid.reduce((s, o) => s + o.platformFee, 0),
      merchantPayoutTotal: paid.reduce((s, o) => s + o.merchantPayout, 0),
      totalDownloads: paid.reduce((s, o) => s + o.downloadCount, 0),
      totalAccess: accessLogs.length,
      refundedCount: refunded.length,
    };
  }, [orders, accessLogs]);

  const merchantChartData = useMemo(() => {
    return merchants.map((m) => {
      const mPaid = orders.filter((o) => o.merchantId === m.merchantId && o.status === 'paid');
      return {
        name: m.name.slice(0, 10),
        sales: mPaid.reduce((s, o) => s + o.amount, 0),
        fee: mPaid.reduce((s, o) => s + o.platformFee, 0),
      };
    });
  }, [merchants, orders]);

  const filteredSales = useMemo(() => {
    const q = salesSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (salesMerchantFilter !== 'ALL' && o.merchantId !== salesMerchantFilter) return false;
      if (!q) return true;
      return (
        o.orderId.toLowerCase().includes(q) ||
        o.merchantName.toLowerCase().includes(q) ||
        o.videoTitle.toLowerCase().includes(q)
      );
    });
  }, [orders, salesSearch, salesMerchantFilter]);

  const monthSettlements = useMemo(
    () => settlements.filter((s) => s.periodMonth === settlementMonth),
    [settlements, settlementMonth],
  );

  // Handlers
  const openCreateMerchant = () => {
    setEditingMerchant(null);
    setMForm({
      name: '',
      location: '',
      loginId: '',
      ownerEmail: '',
      feeRate: 30,
      paymentFeeRate: 3.6,
      bankName: '',
      bankBranch: '',
      accountType: '普通',
      accountNumber: '',
      accountHolder: '',
      status: 'active',
      description: '',
    });
    setMerchantModalOpen(true);
  };

  const openEditMerchant = (m: Merchant) => {
    setEditingMerchant(m);
    setMForm({
      name: m.name,
      location: m.location,
      loginId: m.loginId,
      ownerEmail: m.ownerEmail,
      feeRate: m.feeRate,
      paymentFeeRate: m.paymentFeeRate,
      bankName: m.bankName,
      bankBranch: m.bankBranch,
      accountType: m.accountType,
      accountNumber: m.accountNumber,
      accountHolder: m.accountHolder,
      status: m.status,
      description: '',
    });
    setMerchantModalOpen(true);
  };

  const handleSaveMerchant = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveMerchantAndStorefront({
      ...mForm,
      merchantId: editingMerchant?.merchantId,
    });
    setMerchantModalOpen(false);
    await loadAll();
    onDataChanged();
    showToast(editingMerchant ? '取引先情報を更新しました。' : '取引先を新規登録し、QRコードを発行しました。');
  };

  const handleIssueQr = async (e: React.FormEvent) => {
    e.preventDefault();
    const merchant = merchants.find((m) => m.merchantId === newQrMerchantId);
    if (!merchant) return;
    await issueNewQrCode(merchant, newQrLabel);
    setNewQrLabel('');
    await loadAll();
    onDataChanged();
    showToast(`${merchant.name} 向けの新しいQRコードを発行しました。`);
  };

  const handleToggleQr = async (qr: QrCodeRecord) => {
    await toggleQrActive(qr);
    await loadAll();
    onDataChanged();
    showToast(`QRコード ${qr.qrId} を${qr.isActive ? '無効化' : '有効化'}しました。`);
  };

  const handleDownloadQrPng = (qr: QrCodeRecord) => {
    const dataUrl = qrImages[qr.qrId];
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `ReelQR_${qr.qrId}_${qr.merchantName}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const resetVideoUploadState = () => {
    setIsDraggingVideo(false);
    setUploadedFileName('');
    setUploadProgress(0);
    setIsUploadingVideo(false);
    setIsUploadingThumb(false);
    setIsSavingVideo(false);
    setVideoUploadError('');
  };

  const openCreateVideo = () => {
    setEditingVideo(null);
    resetVideoUploadState();
    setVForm({
      title: '',
      titleEn: '',
      titleZh: '',
      titleKo: '',
      description: '',
      descriptionEn: '',
      category: '茶道・日本文化',
      price: 1000,
      durationSec: 60,
      fileSizeMb: 10,
      thumbnailUrl: VIDEO_THUMBNAILS[0].url,
      samplePreviewSeconds: 10,
      storagePath: '',
      isPublished: true,
    });
    setVideoModalOpen(true);
  };

  const openEditVideo = (v: VideoItem) => {
    setEditingVideo(v);
    resetVideoUploadState();
    setVForm({
      title: v.title,
      titleEn: v.titleEn,
      titleZh: v.titleZh,
      titleKo: v.titleKo,
      description: v.description,
      descriptionEn: v.descriptionEn,
      category: v.category,
      price: v.price,
      durationSec: v.durationSec,
      fileSizeMb: v.fileSizeMb,
      thumbnailUrl: v.thumbnailUrl,
      samplePreviewSeconds: v.samplePreviewSeconds,
      storagePath: v.storagePath,
      isPublished: v.isPublished,
    });
    setVideoModalOpen(true);
  };

  const handleVideoFileSelected = async (file: File | null) => {
    if (!file) return;
    setVideoUploadError('');

    const mimeType = inferVideoMimeType(file);
    if (!mimeType) {
      setVideoUploadError('MP4 / WebM / MOV 形式の動画ファイルを選択してください。');
      return;
    }
    if (file.size > MAX_VIDEO_UPLOAD_MB * 1024 * 1024) {
      setVideoUploadError(`動画ファイルは ${MAX_VIDEO_UPLOAD_MB}MB 以下にしてください。`);
      return;
    }

    setUploadedFileName(file.name);
    setUploadProgress(5);
    setIsUploadingVideo(true);

    try {
      // 1. Inspect local metadata & auto-capture poster frame
      const inspected = await inspectVideoFile(file);
      const inferredTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      const safePreviewSec = Math.min(10, Math.max(3, inspected.durationSec));

      setVForm((prev) => ({
        ...prev,
        title: prev.title.trim() ? prev.title : inferredTitle.slice(0, 120),
        durationSec: inspected.durationSec,
        fileSizeMb: inspected.fileSizeMb,
        samplePreviewSeconds: safePreviewSec,
      }));

      // 2. Upload actual video file to Express media vault with live progress
      const uploaded = await uploadVideoFile(file, (pct) => setUploadProgress(pct));
      setVForm((prev) => ({
        ...prev,
        storagePath: uploaded.storagePath,
        fileSizeMb: uploaded.fileSizeMb,
      }));

      // 3. Auto-upload captured poster frame as thumbnail (non-fatal if unavailable)
      if (inspected.posterBlob) {
        try {
          const thumbResult = await uploadThumbnailBlob(inspected.posterBlob, 'image/jpeg');
          setVForm((prev) => ({
            ...prev,
            thumbnailUrl: thumbResult.thumbnailUrl,
          }));
        } catch {
          // Keep current preset thumbnail if poster upload fails
        }
      }
      if (inspected.posterPreviewUrl) {
        URL.revokeObjectURL(inspected.posterPreviewUrl);
      }
    } catch (err) {
      setUploadProgress(0);
      setVideoUploadError(
        err instanceof Error ? err.message : '動画ファイルのアップロードに失敗しました。',
      );
    } finally {
      setIsUploadingVideo(false);
    }
  };

  const handleCustomThumbnailSelected = async (file: File | null) => {
    if (!file) return;
    setVideoUploadError('');

    const mimeType = inferImageMimeType(file);
    if (!mimeType) {
      setVideoUploadError('サムネイル画像は JPEG / PNG / WebP 形式を選択してください。');
      return;
    }
    if (file.size > MAX_THUMBNAIL_UPLOAD_MB * 1024 * 1024) {
      setVideoUploadError(`サムネイル画像は ${MAX_THUMBNAIL_UPLOAD_MB}MB 以下にしてください。`);
      return;
    }

    setIsUploadingThumb(true);
    try {
      const result = await uploadThumbnailBlob(file, mimeType);
      setVForm((prev) => ({ ...prev, thumbnailUrl: result.thumbnailUrl }));
    } catch (err) {
      setVideoUploadError(
        err instanceof Error ? err.message : 'サムネイルのアップロードに失敗しました。',
      );
    } finally {
      setIsUploadingThumb(false);
    }
  };

  const handleSaveVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploadingVideo || isUploadingThumb) return;
    setVideoUploadError('');
    setIsSavingVideo(true);
    try {
      await saveVideoItem({
        ...vForm,
        videoId: editingVideo?.videoId,
      });
      setVideoModalOpen(false);
      resetVideoUploadState();
      await loadAll();
      onDataChanged();
      showToast(editingVideo ? '動画情報を更新しました。' : '新しい動画をアップロード・登録しました。');
    } catch (err) {
      setVideoUploadError(
        err instanceof Error ? '動画の保存に失敗しました。入力内容を確認してください。' : 'エラーが発生しました。',
      );
    } finally {
      setIsSavingVideo(false);
    }
  };

  const handleToggleVideoPublish = async (v: VideoItem) => {
    await saveVideoItem({ ...v, isPublished: !v.isPublished });
    await loadAll();
    onDataChanged();
    showToast(`「${v.title}」を${v.isPublished ? '非公開' : '公開'}に変更しました。`);
  };

  const handleRunSettlement = async () => {
    const count = await runMonthlySettlementAggregation(
      settlementMonth,
      merchants,
      orders,
      settlements,
    );
    await loadAll();
    showToast(`${settlementMonth}月度の月次精算を集計しました（${count}社）。`);
  };

  const handleMarkPaid = async (s: SettlementRecord) => {
    await markSettlementAsPaid(s);
    await loadAll();
    showToast(`${s.merchantName}（${s.periodMonth}）を振込済に更新しました。`);
  };

  const handleExportTransfers = () => {
    const rows = monthSettlements
      .map((s) => {
        const merchant = merchants.find((m) => m.merchantId === s.merchantId);
        if (!merchant) return null;
        return {
          merchant,
          netPayout: s.netPayout,
          grossSales: s.grossSales,
          refundDeduction: s.refundDeduction,
          paymentFeeTotal: s.paymentFeeTotal,
          platformFeeTotal: s.platformFeeTotal,
          payoutDueDate: s.payoutDueDate,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    exportBankTransferCsv(settlementMonth, rows);
  };

  const handleConfirmRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    await processOrderRefund(refundTarget, refundReason);
    setRefundTarget(null);
    setRefundReason('');
    await loadAll();
    showToast(`注文 ${refundTarget.orderId} の返金処理を完了しました。`);
  };

  // Auth Gate for Admin Console
  if (!user) {
    return (
      <div className="max-w-md mx-auto my-16 px-4">
        <div className="bg-white border border-[#E4E6EA] rounded-xl p-8">
          <div className="w-10 h-10 rounded-lg bg-[#1E3A8A]/10 text-[#1E3A8A] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-[#111827]">管理者様用 コンソールログイン</h1>
          <p className="mt-2 text-sm text-[#525B6B] leading-relaxed">
            取引先登録・専用QR発行・動画管理・全売上管理・月次精算・返金対応・操作履歴を管理します。運営管理者のGoogleアカウントでログインしてください。
          </p>
          <button
            type="button"
            onClick={() => void onLogin()}
            className="mt-6 w-full h-11 px-4 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors"
          >
            <LogIn className="w-4 h-4" />
            <span>管理者Googleアカウントでログイン</span>
          </button>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto my-16 px-4">
        <div className="bg-white border border-[#E4E6EA] rounded-xl p-8">
          <h1 className="text-lg font-bold text-[#111827]">管理者権限が必要です</h1>
          <p className="mt-2 text-sm text-[#525B6B] leading-relaxed">
            現在のアカウント（<span className="font-mono">{user.email}</span>）には管理者権限が付与されていません。取引先の方は「取引先画面」をご利用ください。
          </p>
        </div>
      </div>
    );
  }

  const navItems: { id: AdminTab; label: string; icon: typeof TrendingUp }[] = [
    { id: 'sales', label: '売上一覧', icon: TrendingUp },
    { id: 'merchants', label: '取引先管理', icon: Building2 },
    { id: 'qr', label: 'QR発行', icon: QrCode },
    { id: 'videos', label: '動画管理', icon: Film },
    { id: 'settlements', label: '精算管理', icon: Calculator },
    { id: 'refunds', label: '返金管理', icon: RotateCcw },
    { id: 'audit', label: '操作履歴', icon: ClipboardList },
  ];

  const currentTabLabel = navItems.find((i) => i.id === activeTab)?.label || '';

  return (
    <div className="max-w-[1440px] mx-auto flex flex-col lg:flex-row min-h-[calc(100vh-65px)]">
      {/* Sidebar Navigation */}
      <aside className="no-print w-full lg:w-[248px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-[#E4E6EA] p-4 flex flex-col">
        <div className="pb-4 border-b border-[#E4E6EA]">
          <p className="text-xs text-[#6B7280]">運営管理者コンソール</p>
          <p className="mt-1 text-sm font-bold text-[#111827] truncate">{user.displayName || '管理者'}</p>
          <p className="mt-0.5 text-xs font-mono text-[#6B7280] truncate">{user.email}</p>
        </div>

        <nav className="mt-4 flex lg:flex-col gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1E3A8A]/[0.08] text-[#1E3A8A]'
                    : 'text-[#525B6B] hover:bg-[#F4F5F7] hover:text-[#111827]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-auto pt-6 hidden lg:block">
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="w-full h-9 px-3 inline-flex items-center justify-center gap-2 text-xs font-medium text-[#525B6B] bg-[#F4F5F7] hover:bg-[#E8EAEE] rounded-lg transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>最新データを同期</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-5 sm:p-8 min-w-0">
        {toast && (
          <div className="no-print mb-5 px-4 py-3 bg-[#111827] text-white text-xs font-medium rounded-lg flex items-center justify-between">
            <span>{toast}</span>
            <button type="button" onClick={() => setToast('')} className="text-white/70 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* First-Run Empty Database Seed Banner */}
        {!loading && merchants.length === 0 && (
          <div className="no-print mb-6 bg-white border border-[#E4E6EA] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-[#111827]">
                Firestoreデータベースの初期データをセットアップ
              </h2>
              <p className="mt-1 text-xs text-[#525B6B] leading-relaxed">
                まだ取引先・動画が登録されていません。ワンクリックでテスト用の取引先3店舗・専用QR3件・動画5本・注文履歴・月次精算データをFirestoreへ投入できます。
              </p>
            </div>
            <button
              type="button"
              disabled={seeding}
              onClick={() => void handleSeedDatabase()}
              className="h-10 px-4 inline-flex items-center gap-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Database className="w-4 h-4" />
              <span>{seeding ? '投入中...' : 'サンプルデータを投入'}</span>
            </button>
          </div>
        )}

        {/* Contextual Breadcrumb Header */}
        <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E4E6EA]">
          <div>
            <p className="text-xs text-[#6B7280]">管理者画面 / {currentTabLabel}</p>
            <h1 className="mt-1 text-2xl font-bold text-[#111827]">{currentTabLabel}</h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeTab === 'merchants' && (
              <button
                type="button"
                onClick={openCreateMerchant}
                className="h-10 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>取引先を新規登録</span>
              </button>
            )}
            {activeTab === 'videos' && (
              <button
                type="button"
                onClick={openCreateVideo}
                className="h-10 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                <span>新規動画をアップロード</span>
              </button>
            )}
            {activeTab === 'sales' && (
              <button
                type="button"
                onClick={() => exportMerchantOrdersCsv('全取引先', filteredSales)}
                className="h-10 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>売上CSV出力</span>
              </button>
            )}
          </div>
        </div>

        {/* ========================================================= */}
        {/* A-4: SALES OVERVIEW                                       */}
        {/* ========================================================= */}
        {activeTab === 'sales' && (
          <div className="mt-6 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white border border-[#E4E6EA] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#E4E6EA]">
              <div className="p-5">
                <p className="text-xs text-[#525B6B]">全取引先 売上合計</p>
                <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#111827]">
                  {formatYen(globalKpis.grossSales)}
                </p>
                <p className="mt-1 text-xs text-[#6B7280]">QRアクセス計 {globalKpis.totalAccess}回</p>
              </div>
              <div className="p-5">
                <p className="text-xs text-[#525B6B]">管理者フィー収益</p>
                <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#1E3A8A]">
                  {formatYen(globalKpis.platformRevenue)}
                </p>
                <p className="mt-1 text-xs text-[#6B7280]">取引先別手数料率を適用</p>
              </div>
              <div className="p-5">
                <p className="text-xs text-[#525B6B]">取引先支払合計</p>
                <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#111827]">
                  {formatYen(globalKpis.merchantPayoutTotal)}
                </p>
                <p className="mt-1 text-xs text-[#6B7280]">取引先 {merchants.length}店舗</p>
              </div>
              <div className="p-5">
                <p className="text-xs text-[#525B6B]">総ダウンロード数 / 返金</p>
                <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#111827]">
                  {globalKpis.totalDownloads.toLocaleString()}
                </p>
                <p className="mt-1 text-xs text-[#6B7280]">返金済 {globalKpis.refundedCount}件</p>
              </div>
            </div>

            {merchantChartData.length > 0 && (
              <section className="bg-white border border-[#E4E6EA] rounded-xl p-6">
                <h2 className="text-sm font-semibold text-[#111827]">取引先別 売上・管理者フィー比較</h2>
                <div className="mt-5 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={merchantChartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#ECEEF2" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#525B6B' }} />
                      <YAxis tick={{ fontSize: 12, fill: '#6B7280' }} tickFormatter={(v: number) => `¥${v.toLocaleString()}`} />
                      <Tooltip
                        formatter={(value, name) => [
                          formatYen(Number(value ?? 0)),
                          name === 'sales' ? '総売上' : '管理者フィー',
                        ]}
                      />
                      <Bar dataKey="sales" fill="#1E3A8A" radius={[4, 4, 0, 0]} maxBarSize={44} />
                      <Bar dataKey="fee" fill="#64748B" radius={[4, 4, 0, 0]} maxBarSize={32} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={salesSearch}
                  onChange={(e) => setSalesSearch(e.target.value)}
                  placeholder="注文ID・店舗名・動画タイトルで検索"
                  className="w-full h-10 pl-9 pr-3 bg-white border border-[#D1D5DB] rounded-lg text-sm"
                />
              </div>
              <select
                value={salesMerchantFilter}
                onChange={(e) => setSalesMerchantFilter(e.target.value)}
                className="h-10 px-3 bg-white border border-[#D1D5DB] rounded-lg text-sm"
              >
                <option value="ALL">すべての取引先</option>
                {merchants.map((m) => (
                  <option key={m.merchantId} value={m.merchantId}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="bg-white border border-[#E4E6EA] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E4E6EA] bg-[#F8F9FA] text-xs text-[#525B6B]">
                      <th className="py-3 px-4 text-left font-medium">注文ID</th>
                      <th className="py-3 px-4 text-left font-medium">購入日</th>
                      <th className="py-3 px-4 text-left font-medium">取引先</th>
                      <th className="py-3 px-4 text-left font-medium">動画</th>
                      <th className="py-3 px-4 text-left font-medium">決済</th>
                      <th className="py-3 px-4 text-left font-medium">状態</th>
                      <th className="py-3 px-4 text-right font-medium">支払額</th>
                      <th className="py-3 px-4 text-right font-medium">フィー</th>
                      <th className="py-3 px-4 text-right font-medium">取引先受取</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F1F4]">
                    {filteredSales.map((o) => (
                      <tr key={o.orderId} className="hover:bg-[#FAFAFA]">
                        <td className="py-3 px-4 font-mono text-xs text-[#374151] whitespace-nowrap">
                          {o.orderId}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#525B6B] whitespace-nowrap">
                          {o.dateStr}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-[#111827] whitespace-nowrap">
                          {o.merchantName}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#374151] max-w-[220px] truncate">
                          {o.videoTitle}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#525B6B] whitespace-nowrap">
                          {getPaymentMethodLabel(o.paymentMethod)}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                          <span className={o.status === 'paid' ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                            {o.status === 'paid' ? '決済完了' : '返金済'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827]">
                          {formatYen(o.amount)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#525B6B]">
                          {formatYen(o.platformFee)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#1E3A8A]">
                          {o.status === 'paid' ? formatYen(o.merchantPayout) : '¥0'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* A-1: MERCHANT MANAGEMENT                                  */}
        {/* ========================================================= */}
        {activeTab === 'merchants' && (
          <div className="mt-6 bg-white border border-[#E4E6EA] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E4E6EA] bg-[#F8F9FA] text-xs text-[#525B6B]">
                    <th className="py-3 px-5 text-left font-medium">取引先名 / ID</th>
                    <th className="py-3 px-4 text-left font-medium">ログイン認証メール</th>
                    <th className="py-3 px-4 text-right font-medium">フィー率</th>
                    <th className="py-3 px-4 text-left font-medium">振込先口座</th>
                    <th className="py-3 px-4 text-left font-medium">状態</th>
                    <th className="py-3 px-5 text-right font-medium">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F1F4]">
                  {merchants.map((m) => (
                    <tr key={m.merchantId} className="hover:bg-[#FAFAFA]">
                      <td className="py-3.5 px-5">
                        <p className="font-semibold text-[#111827]">{m.name}</p>
                        <p className="text-xs font-mono text-[#6B7280]">
                          {m.merchantId} · login: {m.loginId}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-[#374151]">
                        {m.ownerEmail}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#111827]">
                        {m.feeRate}%
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#374151]">
                        {m.bankName} {m.bankBranch} ({m.accountType} {m.accountNumber})
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium">
                        <span className={m.status === 'active' ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                          {m.status === 'active' ? '稼働中' : '停止中'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => onPreviewMerchant(m.merchantId)}
                          className="px-2.5 py-1.5 text-xs font-medium text-[#1E3A8A] hover:underline"
                        >
                          取引先画面を見る
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditMerchant(m)}
                          className="px-3 py-1.5 text-xs font-medium text-[#111827] bg-[#F4F5F7] hover:bg-[#E8EAEE] rounded-md"
                        >
                          編集
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* A-2: QR CODE ISSUANCE & PRINTABLE POP                     */}
        {/* ========================================================= */}
        {activeTab === 'qr' && (
          <div className="mt-6 space-y-6">
            {/* Issue New QR Form */}
            <form
              onSubmit={handleIssueQr}
              className="no-print bg-white border border-[#E4E6EA] rounded-xl p-5 flex flex-col md:flex-row items-stretch md:items-end gap-4"
            >
              <div className="flex-1">
                <label className="block text-xs font-medium text-[#374151]">発行対象の取引先</label>
                <select
                  value={newQrMerchantId}
                  onChange={(e) => setNewQrMerchantId(e.target.value)}
                  className="mt-1.5 w-full h-10 px-3 bg-white border border-[#D1D5DB] rounded-lg text-sm"
                >
                  {merchants.map((m) => (
                    <option key={m.merchantId} value={m.merchantId}>
                      {m.name} ({m.merchantId})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex-1">
                <label className="block text-xs font-medium text-[#374151]">設置場所・用途メモ</label>
                <input
                  type="text"
                  value={newQrLabel}
                  onChange={(e) => setNewQrLabel(e.target.value)}
                  placeholder="例：レジ横テーブルPOP（2F席）"
                  className="mt-1.5 w-full h-10 px-3 bg-white border border-[#D1D5DB] rounded-lg text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={merchants.length === 0}
                className="h-10 px-5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                専用QRを発行
              </button>
            </form>

            {/* QR Cards Grid */}
            <div className="no-print grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
              {qrCodes.map((qr) => {
                const targetUrl = buildStoreUrl(qr.merchantId, qr.qrId);
                return (
                  <div
                    key={qr.qrId}
                    className="bg-white border border-[#E4E6EA] rounded-xl p-5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-[#111827]">{qr.merchantName}</p>
                          <p className="text-xs text-[#6B7280] mt-0.5">{qr.label}</p>
                        </div>
                        <span
                          className={`text-xs font-semibold whitespace-nowrap ${
                            qr.isActive ? 'text-[#15803D]' : 'text-[#B91C1C]'
                          }`}
                        >
                          {qr.isActive ? '有効' : '無効化済'}
                        </span>
                      </div>

                      <div className="mt-4 flex justify-center py-4 bg-[#FAFAFA] border border-[#F0F1F4] rounded-lg">
                        {qrImages[qr.qrId] ? (
                          <img
                            src={qrImages[qr.qrId]}
                            alt={`QR ${qr.qrId}`}
                            className={`w-44 h-44 ${qr.isActive ? '' : 'opacity-30 grayscale'}`}
                          />
                        ) : (
                          <div className="w-44 h-44 flex items-center justify-center text-xs text-[#6B7280]">
                            QR生成中...
                          </div>
                        )}
                      </div>

                      <p className="mt-3 text-xs font-mono text-[#525B6B] truncate">
                        {qr.qrId} · 発行日 {formatJapaneseDate(qr.issuedAtIso)}
                      </p>
                    </div>

                    <div className="mt-4 pt-4 border-t border-[#F0F1F4] grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleDownloadQrPng(qr)}
                        className="h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[#111827] bg-[#F4F5F7] hover:bg-[#E8EAEE] rounded-lg"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>PNG保存</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPrintQr(qr)}
                        className="h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[#111827] bg-[#F4F5F7] hover:bg-[#E8EAEE] rounded-lg"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>POP印刷</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(targetUrl);
                          showToast(`QR URL（${qr.qrId}）をコピーしました。`);
                        }}
                        className="h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[#525B6B] hover:text-[#111827] border border-[#E4E6EA] rounded-lg"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>URLコピー</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenStorefrontQr(qr.merchantId, qr.qrId)}
                        className="h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[#1E3A8A] border border-[#1E3A8A]/25 hover:bg-[#1E3A8A]/[0.05] rounded-lg"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>購入ページ確認</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleQr(qr)}
                        className="col-span-2 h-8 text-xs font-medium text-[#6B7280] hover:text-[#B91C1C]"
                      >
                        {qr.isActive ? 'このQRコードを無効化する' : 'このQRコードを再有効化する'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Print-ready POP Poster Preview Modal */}
            {printQr && (
              <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
                <div className="bg-white rounded-xl max-w-md w-full p-8 text-center border border-[#E4E6EA]">
                  <p className="text-xs font-semibold tracking-wider text-[#1E3A8A]">
                    店内限定 動画ストア
                  </p>
                  <h2 className="mt-2 text-2xl font-bold text-[#111827]">{printQr.merchantName}</h2>
                  <p className="mt-2 text-sm text-[#525B6B]">
                    スマホでQRコードを読み取ると、この店舗限定の動画コンテンツをその場でご購入・ダウンロードいただけます。
                  </p>
                  {qrImages[printQr.qrId] && (
                    <img
                      src={qrImages[printQr.qrId]}
                      alt={printQr.qrId}
                      className="w-56 h-56 mx-auto my-6"
                    />
                  )}
                  <p className="text-xs font-mono text-[#6B7280]">
                    会員登録不要 · Apple Pay / Google Pay / PayPay / カード対応
                  </p>
                  <p className="mt-1 text-xs font-mono text-[#9CA3AF]">{printQr.qrId}</p>
                  <div className="no-print mt-6 flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-5 py-2.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg"
                    >
                      印刷する (A4 / POP)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrintQr(null)}
                      className="px-4 py-2.5 text-xs font-medium text-[#374151] bg-[#F4F5F7] rounded-lg"
                    >
                      閉じる
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ========================================================= */}
        {/* A-3: VIDEO CATALOG MANAGEMENT                             */}
        {/* ========================================================= */}
        {activeTab === 'videos' && (
          <div className="mt-6 bg-white border border-[#E4E6EA] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E4E6EA] bg-[#F8F9FA] text-xs text-[#525B6B]">
                    <th className="py-3 px-5 text-left font-medium">動画</th>
                    <th className="py-3 px-4 text-left font-medium">カテゴリ</th>
                    <th className="py-3 px-4 text-right font-medium">販売価格</th>
                    <th className="py-3 px-4 text-right font-medium">尺 / 容量</th>
                    <th className="py-3 px-4 text-left font-medium">公開状態</th>
                    <th className="py-3 px-5 text-right font-medium">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F1F4]">
                  {videos.map((v) => (
                    <tr key={v.videoId} className="hover:bg-[#FAFAFA]">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <div className="w-20 aspect-video rounded-md overflow-hidden bg-[#111315] shrink-0">
                            <VideoThumbnail src={v.thumbnailUrl} alt={v.title} className="w-full h-full" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-[#111827] truncate max-w-xs">{v.title}</p>
                            <div className="mt-0.5 flex items-center gap-2 text-xs text-[#6B7280]">
                              <span className="font-mono">{v.videoId}</span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  isUploadedMediaVideoPath(v.storagePath)
                                    ? 'text-[#1E3A8A] font-medium'
                                    : 'text-[#6B7280]'
                                }
                              >
                                {isUploadedMediaVideoPath(v.storagePath)
                                  ? `実動画 (${getVideoFormatLabel(v.storagePath)})`
                                  : 'サンプル映像'}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#525B6B] whitespace-nowrap">
                        {v.category}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#111827]">
                        {formatYen(v.price)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-[#525B6B] whitespace-nowrap">
                        {formatDuration(v.durationSec)} / {v.fileSizeMb} MB
                      </td>
                      <td className="py-3.5 px-4 text-xs font-semibold whitespace-nowrap">
                        <span className={v.isPublished ? 'text-[#15803D]' : 'text-[#B45309]'}>
                          {v.isPublished ? '公開中' : '非公開'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => void handleToggleVideoPublish(v)}
                          className="px-2.5 py-1.5 text-xs font-medium text-[#525B6B] hover:text-[#111827]"
                        >
                          {v.isPublished ? '非公開にする' : '公開する'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditVideo(v)}
                          className="px-3 py-1.5 text-xs font-medium text-[#111827] bg-[#F4F5F7] hover:bg-[#E8EAEE] rounded-md"
                        >
                          編集
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* A-5: MONTHLY SETTLEMENTS & BANK TRANSFER CSV              */}
        {/* ========================================================= */}
        {activeTab === 'settlements' && (
          <div className="mt-6 space-y-6">
            <div className="bg-white border border-[#E4E6EA] rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs font-semibold text-[#374151]">精算対象月</label>
                <input
                  type="month"
                  value={settlementMonth}
                  onChange={(e) => setSettlementMonth(e.target.value)}
                  className="h-10 px-3 bg-white border border-[#D1D5DB] rounded-lg text-sm font-mono tabular-nums"
                />
                <span className="text-xs text-[#6B7280]">
                  取引先ごとの手数料率・決済手数料(3.6%)・返金控除を自動計算します
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleRunSettlement()}
                  className="h-10 px-4 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap"
                >
                  月次精算を集計
                </button>
                <button
                  type="button"
                  disabled={monthSettlements.length === 0}
                  onClick={handleExportTransfers}
                  className="h-10 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#111827] bg-[#F4F5F7] hover:bg-[#E8EAEE] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>銀行振込CSV出力</span>
                </button>
              </div>
            </div>

            <div className="bg-white border border-[#E4E6EA] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E4E6EA] bg-[#F8F9FA] text-xs text-[#525B6B]">
                      <th className="py-3 px-5 text-left font-medium">取引先</th>
                      <th className="py-3 px-4 text-right font-medium">成約 / 返金</th>
                      <th className="py-3 px-4 text-right font-medium">売上合計</th>
                      <th className="py-3 px-4 text-right font-medium">返金控除</th>
                      <th className="py-3 px-4 text-right font-medium">決済手数料</th>
                      <th className="py-3 px-4 text-right font-medium">管理者フィー</th>
                      <th className="py-3 px-4 text-right font-medium">振込支払額</th>
                      <th className="py-3 px-4 text-left font-medium">支払予定日</th>
                      <th className="py-3 px-5 text-right font-medium">処理</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F1F4]">
                    {monthSettlements.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-10 text-center text-sm text-[#6B7280]">
                          {settlementMonth} の精算データはまだ集計されていません。「月次精算を集計」を実行してください。
                        </td>
                      </tr>
                    ) : (
                      monthSettlements.map((s) => (
                        <tr key={s.settlementId} className="hover:bg-[#FAFAFA]">
                          <td className="py-3.5 px-5 font-semibold text-[#111827] whitespace-nowrap">
                            {s.merchantName}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-[#525B6B]">
                            {s.orderCount}件 / {s.refundCount}件
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#111827]">
                            {formatYen(s.grossSales)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#B91C1C]">
                            {s.refundDeduction > 0 ? `-${formatYen(s.refundDeduction)}` : '¥0'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#6B7280]">
                            -{formatYen(s.paymentFeeTotal)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#6B7280]">
                            -{formatYen(s.platformFeeTotal)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-[#1E3A8A]">
                            {formatYen(s.netPayout)}
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-[#374151] whitespace-nowrap">
                            {formatJapaneseDate(s.payoutDueDate)}
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            {s.status === 'paid' ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D]">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                振込済
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleMarkPaid(s)}
                                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md"
                              >
                                振込済にする
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* A-6: REFUND MANAGEMENT                                    */}
        {/* ========================================================= */}
        {activeTab === 'refunds' && (
          <div className="mt-6 bg-white border border-[#E4E6EA] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E4E6EA]">
              <p className="text-xs text-[#525B6B]">
                返金処理を実行するとダウンロードURLが即時無効化され、対象月の精算集計時に自動で差し引かれます。
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E4E6EA] bg-[#F8F9FA] text-xs text-[#525B6B]">
                    <th className="py-3 px-5 text-left font-medium">注文ID / 日付</th>
                    <th className="py-3 px-4 text-left font-medium">取引先 / 動画</th>
                    <th className="py-3 px-4 text-right font-medium">金額</th>
                    <th className="py-3 px-4 text-left font-medium">状態 / 返金理由</th>
                    <th className="py-3 px-5 text-right font-medium">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F1F4]">
                  {orders.map((o) => (
                    <tr key={o.orderId} className="hover:bg-[#FAFAFA]">
                      <td className="py-3.5 px-5 font-mono text-xs text-[#374151] whitespace-nowrap">
                        <div>{o.orderId}</div>
                        <div className="text-[#6B7280]">{o.dateStr}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-xs font-semibold text-[#111827]">{o.merchantName}</p>
                        <p className="text-xs text-[#525B6B] truncate max-w-xs">{o.videoTitle}</p>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#111827]">
                        {formatYen(o.amount)}
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        <span
                          className={`font-semibold ${
                            o.status === 'paid' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                          }`}
                        >
                          {o.status === 'paid' ? '決済完了' : '返金済'}
                        </span>
                        {o.refundReason && (
                          <p className="mt-0.5 text-[#6B7280]">{o.refundReason}</p>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        {o.status === 'paid' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setRefundTarget(o);
                              setRefundReason('');
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-[#B91C1C] border border-[#B91C1C]/30 hover:bg-[#B91C1C]/[0.05] rounded-md"
                          >
                            返金・キャンセル
                          </button>
                        ) : (
                          <span className="text-xs text-[#9CA3AF]">処理済</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* A-7: AUDIT LOGS                                           */}
        {/* ========================================================= */}
        {activeTab === 'audit' && (
          <div className="mt-6 bg-white border border-[#E4E6EA] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E4E6EA] bg-[#F8F9FA] text-xs text-[#525B6B]">
                    <th className="py-3 px-5 text-left font-medium">操作者</th>
                    <th className="py-3 px-4 text-left font-medium">操作種別</th>
                    <th className="py-3 px-4 text-left font-medium">対象ID</th>
                    <th className="py-3 px-5 text-left font-medium">詳細内容</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F1F4]">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-sm text-[#6B7280]">
                        操作履歴はまだありません。
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((a) => (
                      <tr key={a.auditId} className="hover:bg-[#FAFAFA]">
                        <td className="py-3 px-5 font-mono text-xs text-[#374151] whitespace-nowrap">
                          {a.actorEmail}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-[#1E3A8A] whitespace-nowrap">
                          {a.action}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#525B6B] whitespace-nowrap">
                          {a.targetId}
                        </td>
                        <td className="py-3 px-5 text-xs text-[#111827]">{a.summary}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* ========================================================= */}
      {/* MODAL: CREATE / EDIT MERCHANT (A-1)                       */}
      {/* ========================================================= */}
      {merchantModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveMerchant}
            className="bg-white border border-[#E4E6EA] rounded-xl max-w-2xl w-full p-6 sm:p-7 my-8"
          >
            <div className="flex items-center justify-between pb-4 border-b border-[#E4E6EA]">
              <h2 className="text-base font-bold text-[#111827]">
                {editingMerchant ? '取引先情報の編集' : '取引先の新規登録'}
              </h2>
              <button type="button" onClick={() => setMerchantModalOpen(false)}>
                <X className="w-5 h-5 text-[#6B7280]" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <label className="block text-xs font-medium text-[#374151]">会社名・店舗名 *</label>
                <input
                  required
                  value={mForm.name}
                  onChange={(e) => setMForm({ ...mForm, name: e.target.value })}
                  className="mt-1 w-full h-10 px-3 border border-[#D1D5DB] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151]">所在地 *</label>
                <input
                  required
                  value={mForm.location}
                  onChange={(e) => setMForm({ ...mForm, location: e.target.value })}
                  placeholder="例：東京都渋谷区"
                  className="mt-1 w-full h-10 px-3 border border-[#D1D5DB] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151]">専用ログインID *</label>
                <input
                  required
                  value={mForm.loginId}
                  onChange={(e) => setMForm({ ...mForm, loginId: e.target.value })}
                  placeholder="例：shibuya_cafe01"
                  className="mt-1 w-full h-10 px-3 border border-[#D1D5DB] rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151]">
                  取引先ログイン用Googleメール *
                </label>
                <input
                  required
                  type="email"
                  value={mForm.ownerEmail}
                  onChange={(e) => setMForm({ ...mForm, ownerEmail: e.target.value })}
                  placeholder="store@example.jp"
                  className="mt-1 w-full h-10 px-3 border border-[#D1D5DB] rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151]">管理者フィー率 (%) *</label>
                <input
                  required
                  type="number"
                  min={0}
                  max={80}
                  step={0.5}
                  value={mForm.feeRate}
                  onChange={(e) => setMForm({ ...mForm, feeRate: Number(e.target.value) })}
                  className="mt-1 w-full h-10 px-3 border border-[#D1D5DB] rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151]">決済手数料率 (%) *</label>
                <input
                  required
                  type="number"
                  min={0}
                  max={20}
                  step={0.1}
                  value={mForm.paymentFeeRate}
                  onChange={(e) => setMForm({ ...mForm, paymentFeeRate: Number(e.target.value) })}
                  className="mt-1 w-full h-10 px-3 border border-[#D1D5DB] rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151]">銀行名 *</label>
                <input
                  required
                  value={mForm.bankName}
                  onChange={(e) => setMForm({ ...mForm, bankName: e.target.value })}
                  className="mt-1 w-full h-10 px-3 border border-[#D1D5DB] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151]">支店名 *</label>
                <input
                  required
                  value={mForm.bankBranch}
                  onChange={(e) => setMForm({ ...mForm, bankBranch: e.target.value })}
                  className="mt-1 w-full h-10 px-3 border border-[#D1D5DB] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151]">口座種別 / 番号 *</label>
                <div className="mt-1 flex gap-2">
                  <select
                    value={mForm.accountType}
                    onChange={(e) =>
                      setMForm({ ...mForm, accountType: e.target.value as '普通' | '当座' })
                    }
                    className="h-10 px-2.5 border border-[#D1D5DB] rounded-lg"
                  >
                    <option value="普通">普通</option>
                    <option value="当座">当座</option>
                  </select>
                  <input
                    required
                    value={mForm.accountNumber}
                    onChange={(e) => setMForm({ ...mForm, accountNumber: e.target.value })}
                    placeholder="1234567"
                    className="flex-1 h-10 px-3 border border-[#D1D5DB] rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151]">口座名義（カナ） *</label>
                <input
                  required
                  value={mForm.accountHolder}
                  onChange={(e) => setMForm({ ...mForm, accountHolder: e.target.value })}
                  className="mt-1 w-full h-10 px-3 border border-[#D1D5DB] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151]">稼働ステータス</label>
                <select
                  value={mForm.status}
                  onChange={(e) =>
                    setMForm({ ...mForm, status: e.target.value as 'active' | 'suspended' })
                  }
                  className="mt-1 w-full h-10 px-3 border border-[#D1D5DB] rounded-lg"
                >
                  <option value="active">稼働中</option>
                  <option value="suspended">停止中</option>
                </select>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setMerchantModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-[#374151] bg-[#F4F5F7] rounded-lg"
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg"
              >
                保存する
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: UPLOAD / CREATE / EDIT VIDEO (A-3)                 */}
      {/* ========================================================= */}
      {videoModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveVideo}
            className="bg-white border border-[#E4E6EA] rounded-xl max-w-2xl w-full p-6 sm:p-7 my-8 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-4 border-b border-[#E4E6EA]">
              <div>
                <h2 className="text-base font-bold text-[#111827]">
                  {editingVideo ? '動画情報の編集・ファイル差し替え' : '新規動画のアップロード・登録'}
                </h2>
                <p className="mt-0.5 text-xs text-[#6B7280]">
                  MP4 / WebM / MOV 動画ファイルをアップロードすると、再生時間・容量・サムネイルを自動で取得します
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setVideoModalOpen(false);
                  resetVideoUploadState();
                }}
              >
                <X className="w-5 h-5 text-[#6B7280]" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              {/* Video File Dropzone & Live Preview */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#374151]">
                  動画ファイル（MP4 / WebM / MOV・最大 {MAX_VIDEO_UPLOAD_MB}MB）
                </label>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingVideo(true);
                  }}
                  onDragLeave={() => setIsDraggingVideo(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingVideo(false);
                    const file = e.dataTransfer.files?.[0] || null;
                    void handleVideoFileSelected(file);
                  }}
                  className={`mt-1.5 rounded-xl border-2 border-dashed p-5 transition-colors ${
                    isDraggingVideo
                      ? 'border-[#1E3A8A] bg-[#EEF2FF]'
                      : 'border-[#D1D5DB] bg-[#FAFAFA] hover:border-[#9CA3AF]'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-[#1E3A8A]/10 text-[#1E3A8A] flex items-center justify-center shrink-0">
                        {isUploadingVideo ? (
                          <Loader2 className="w-5 h-5 animate-spin" />
                        ) : (
                          <FileVideo className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        {isUploadingVideo ? (
                          <p className="text-sm font-semibold text-[#111827] truncate">
                            アップロード中... {uploadProgress}%（{uploadedFileName}）
                          </p>
                        ) : isUploadedMediaVideoPath(vForm.storagePath) ? (
                          <>
                            <p className="text-sm font-semibold text-[#15803D] truncate">
                              動画ファイル登録済み（{getVideoFormatLabel(vForm.storagePath)} · {vForm.fileSizeMb} MB）
                            </p>
                            <p className="text-xs font-mono text-[#6B7280] truncate">
                              {uploadedFileName || vForm.storagePath.split('/').pop()}
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="text-sm font-medium text-[#111827]">
                              ここに動画ファイルをドラッグ＆ドロップ
                            </p>
                            <p className="text-xs text-[#6B7280]">
                              または右のボタンから MP4 / WebM / MOV ファイルを選択してください
                            </p>
                          </>
                        )}
                      </div>
                    </div>

                    <label className="h-9 px-3.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#111827] bg-white border border-[#D1D5DB] hover:bg-[#F4F5F7] rounded-lg cursor-pointer shrink-0 transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {isUploadedMediaVideoPath(vForm.storagePath)
                          ? 'ファイルを変更'
                          : '動画を選択'}
                      </span>
                      <input
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                        disabled={isUploadingVideo}
                        onChange={(e) => {
                          const file = e.target.files?.[0] || null;
                          e.target.value = '';
                          void handleVideoFileSelected(file);
                        }}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  {isUploadingVideo && (
                    <div className="mt-3 w-full h-2 bg-[#E5E7EB] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#1E3A8A] transition-all duration-150"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  )}

                  {isUploadedMediaVideoPath(vForm.storagePath) && !isUploadingVideo && (
                    <div className="mt-4 rounded-lg overflow-hidden bg-black border border-[#E4E6EA]">
                      <video
                        key={vForm.storagePath}
                        src={vForm.storagePath}
                        controls
                        preload="metadata"
                        className="w-full max-h-52 object-contain"
                      />
                    </div>
                  )}
                </div>

                {videoUploadError && (
                  <p className="mt-2 text-xs font-medium text-[#B91C1C]">{videoUploadError}</p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#374151]">動画タイトル（日本語） *</label>
                <input
                  required
                  value={vForm.title}
                  onChange={(e) => setVForm({ ...vForm, title: e.target.value })}
                  placeholder="例：京都・宇治抹茶の点前 特別収録版"
                  className="mt-1 w-full h-10 px-3 border border-[#D1D5DB] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151]">英語タイトル（任意）</label>
                <input
                  value={vForm.titleEn}
                  onChange={(e) => setVForm({ ...vForm, titleEn: e.target.value })}
                  className="mt-1 w-full h-10 px-3 border border-[#D1D5DB] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151]">カテゴリ *</label>
                <input
                  required
                  value={vForm.category}
                  onChange={(e) => setVForm({ ...vForm, category: e.target.value })}
                  className="mt-1 w-full h-10 px-3 border border-[#D1D5DB] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#374151]">販売価格（税込・円） *</label>
                <input
                  required
                  type="number"
                  min={100}
                  max={1000000}
                  step={100}
                  value={vForm.price}
                  onChange={(e) => setVForm({ ...vForm, price: Number(e.target.value) })}
                  className="mt-1 w-full h-10 px-3 border border-[#D1D5DB] rounded-lg font-mono tabular-nums"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium text-[#374151]">再生秒数</label>
                  <input
                    required
                    type="number"
                    min={5}
                    max={18000}
                    value={vForm.durationSec}
                    onChange={(e) => setVForm({ ...vForm, durationSec: Number(e.target.value) })}
                    className="mt-1 w-full h-10 px-2.5 border border-[#D1D5DB] rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#374151]">容量 (MB)</label>
                  <input
                    required
                    type="number"
                    min={1}
                    max={10000}
                    step="0.1"
                    value={vForm.fileSizeMb}
                    onChange={(e) => setVForm({ ...vForm, fileSizeMb: Number(e.target.value) })}
                    className="mt-1 w-full h-10 px-2.5 border border-[#D1D5DB] rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#374151]">試し見 (秒)</label>
                  <input
                    required
                    type="number"
                    min={3}
                    max={60}
                    value={vForm.samplePreviewSeconds}
                    onChange={(e) =>
                      setVForm({ ...vForm, samplePreviewSeconds: Number(e.target.value) })
                    }
                    className="mt-1 w-full h-10 px-2.5 border border-[#D1D5DB] rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#374151]">説明文 *</label>
                <textarea
                  required
                  rows={3}
                  value={vForm.description}
                  onChange={(e) => setVForm({ ...vForm, description: e.target.value })}
                  placeholder="来店客に表示される動画の見どころや収録内容を入力してください"
                  className="mt-1 w-full p-3 border border-[#D1D5DB] rounded-lg"
                />
              </div>

              {/* Thumbnail: Current Preview + Custom Image Upload + Preset Gallery */}
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-[#374151]">
                    サムネイル画像（動画から自動生成、または画像アップロード / プリセット選択）
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#1E3A8A] bg-[#EEF2FF] hover:bg-[#E0E7FF] rounded-md cursor-pointer transition-colors shrink-0">
                    {isUploadingThumb ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="w-3.5 h-3.5" />
                    )}
                    <span>{isUploadingThumb ? '送信中...' : '画像をアップロード'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                      disabled={isUploadingThumb}
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        e.target.value = '';
                        void handleCustomThumbnailSelected(file);
                      }}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="mt-2 grid grid-cols-6 gap-2 items-center">
                  {/* Active Custom/Auto-Captured Thumbnail Tile */}
                  {!VIDEO_THUMBNAILS.some((t) => t.url === vForm.thumbnailUrl) && vForm.thumbnailUrl && (
                    <div className="aspect-video rounded-md overflow-hidden border-2 border-[#1E3A8A] relative">
                      <VideoThumbnail
                        src={vForm.thumbnailUrl}
                        alt="アップロード済サムネイル"
                        className="w-full h-full"
                      />
                    </div>
                  )}
                  {VIDEO_THUMBNAILS.map((t) => (
                    <button
                      key={t.url}
                      type="button"
                      onClick={() => setVForm({ ...vForm, thumbnailUrl: t.url })}
                      className={`aspect-video rounded-md overflow-hidden border-2 ${
                        vForm.thumbnailUrl === t.url ? 'border-[#1E3A8A]' : 'border-transparent'
                      }`}
                    >
                      <VideoThumbnail src={t.url} alt={t.label} className="w-full h-full" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-2 flex items-center gap-2 pt-1">
                <input
                  id="video-publish-toggle"
                  type="checkbox"
                  checked={vForm.isPublished}
                  onChange={(e) => setVForm({ ...vForm, isPublished: e.target.checked })}
                />
                <label htmlFor="video-publish-toggle" className="text-xs text-[#374151]">
                  購入サイトへすぐ公開する
                </label>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2.5 pt-4 border-t border-[#E4E6EA]">
              <button
                type="button"
                onClick={() => {
                  setVideoModalOpen(false);
                  resetVideoUploadState();
                }}
                className="px-4 py-2 text-xs font-medium text-[#374151] bg-[#F4F5F7] rounded-lg"
              >
                キャンセル
              </button>
              <button
                type="submit"
                disabled={isUploadingVideo || isUploadingThumb || isSavingVideo}
                className="px-5 py-2 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-50 rounded-lg transition-colors"
              >
                {isSavingVideo && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isSavingVideo ? '保存中...' : '保存する'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: REFUND CONFIRMATION (A-6)                          */}
      {/* ========================================================= */}
      {refundTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmRefund}
            className="bg-white border border-[#E4E6EA] rounded-xl max-w-md w-full p-6"
          >
            <h2 className="text-base font-bold text-[#111827]">注文のキャンセル・返金処理</h2>
            <p className="mt-2 text-xs text-[#525B6B] leading-relaxed">
              注文 <span className="font-mono font-semibold">{refundTarget.orderId}</span>（
              {refundTarget.merchantName} / {formatYen(refundTarget.amount)}）を返金済にします。返金後はダウンロードURLが無効化され、次回の精算で差し引かれます。
            </p>
            <div className="mt-4">
              <label className="block text-xs font-medium text-[#374151]">返金理由 *</label>
              <input
                required
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="例：お客様の重複決済申し出"
                className="mt-1.5 w-full h-10 px-3 border border-[#D1D5DB] rounded-lg text-sm"
              />
            </div>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                className="px-4 py-2 text-xs font-medium text-[#374151] bg-[#F4F5F7] rounded-lg"
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg"
              >
                返金を実行する
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
