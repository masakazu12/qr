import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  Copy,
  CreditCard,
  Download,
  Globe,
  Lock,
  Pause,
  Play,
  QrCode,
  Search,
  Smartphone,
  X,
} from 'lucide-react';
import {
  Locale,
  OrderRecord,
  PaymentMethod,
  QrCodeRecord,
  Storefront,
  VideoItem,
} from '../types/models';
import {
  formatDuration,
  formatJapaneseDate,
  formatYen,
  getPaymentMethodLabel,
} from '../lib/finance';
import {
  consumeOrderDownload,
  createGuestOrder,
  fetchOrderById,
  recordQrAccess,
} from '../lib/firestoreApi';
import {
  getLocalizedVideoDescription,
  getLocalizedVideoTitle,
  LOCALE_LABELS,
  STOREFRONT_COPY,
} from '../lib/i18n';
import { generateAndDownloadVideo } from '../lib/videoGenerator';
import {
  getVideoFormatLabel,
  isUploadedMediaVideoPath,
  triggerUploadedVideoDownload,
} from '../lib/videoUpload';
import { buildDownloadUrl } from '../lib/routes';
import { VideoThumbnail } from './VideoThumbnail';

interface CustomerStorefrontProps {
  storefront: Storefront | null;
  qrCode: QrCodeRecord | null;
  videos: VideoItem[];
  isLiveDb: boolean;
  initialDownloadParams: { orderId: string; merchantId: string; token: string } | null;
  onOrderCreated?: () => void;
}

type StoreView = 'catalog' | 'detail' | 'checkout' | 'complete';

export function CustomerStorefront({
  storefront,
  qrCode,
  videos,
  isLiveDb,
  initialDownloadParams,
  onOrderCreated,
}: CustomerStorefrontProps) {
  const [locale, setLocale] = useState<Locale>('ja');
  const copy = STOREFRONT_COPY[locale];

  const [view, setView] = useState<StoreView>('catalog');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedVideo, setSelectedVideo] = useState<VideoItem | null>(null);

  // Sample preview player state (C-2)
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [previewElapsed, setPreviewElapsed] = useState(0);

  // Checkout state (C-3 & C-5) — card input is ephemeral UI state only, never persisted
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('apple_pay');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvc, setCardCvc] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [agreedTerms, setAgreedTerms] = useState(true);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [showLegalModal, setShowLegalModal] = useState(false);

  // Completed order & protected download state (C-4)
  const [activeOrder, setActiveOrder] = useState<OrderRecord | null>(null);
  const [receiptEmailNote, setReceiptEmailNote] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [showPaymentToast, setShowPaymentToast] = useState(false);

  const recordedQrRef = useRef<string>('');
  const toastTimerRef = useRef<number | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  const activeStore = storefront;
  const activeQr = qrCode;
  const hasRealUploadedVideo = isUploadedMediaVideoPath(selectedVideo?.storagePath);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Reset storefront flow if the store route changes
  useEffect(() => {
    setView('catalog');
    setSelectedVideo(null);
    setActiveOrder(null);
    setIsPreviewOpen(false);
    setIsPreviewPlaying(false);
  }, [activeStore?.merchantId]);

  // C-1: Automatically record QR access log once per store QR visit in live DB
  useEffect(() => {
    if (!isLiveDb || !activeQr || !activeStore) return;
    const visitKey = `${activeStore.merchantId}:${activeQr.qrId}`;
    if (recordedQrRef.current === visitKey) return;
    recordedQrRef.current = visitKey;
    void recordQrAccess(activeStore.merchantId, activeQr.qrId);
  }, [isLiveDb, activeQr, activeStore]);

  // C-4: Support direct deep-link re-download URL (?dl=ORD-...&m=M-...&token=DLTOK_...)
  useEffect(() => {
    if (!initialDownloadParams || !isLiveDb) return;
    let cancelled = false;
    void (async () => {
      try {
        const order = await fetchOrderById(
          initialDownloadParams.merchantId,
          initialDownloadParams.orderId,
        );
        if (!cancelled && order && order.downloadToken === initialDownloadParams.token) {
          setActiveOrder(order);
          const matchedVid = videos.find((v) => v.videoId === order.videoId) || null;
          setSelectedVideo(matchedVid);
          setView('complete');
        }
      } catch {
        // Invalid or inaccessible link stays on catalog
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialDownloadParams, isLiveDb, videos]);

  // Sample preview timer (10 seconds cutoff) — used for non-uploaded sample clips
  useEffect(() => {
    if (!isPreviewOpen || !isPreviewPlaying || !selectedVideo || hasRealUploadedVideo) return;
    const maxSec = selectedVideo.samplePreviewSeconds || 10;
    const timer = window.setInterval(() => {
      setPreviewElapsed((prev) => {
        if (prev + 0.1 >= maxSec) {
          setIsPreviewPlaying(false);
          return maxSec;
        }
        return Number((prev + 0.1).toFixed(1));
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [isPreviewOpen, isPreviewPlaying, selectedVideo, hasRealUploadedVideo]);

  // Synchronize real <video> element playback state when previewing an uploaded video
  useEffect(() => {
    if (!hasRealUploadedVideo || !isPreviewOpen) return;
    const vidEl = previewVideoRef.current;
    if (!vidEl) return;
    if (isPreviewPlaying) {
      void vidEl.play().catch(() => {
        setIsPreviewPlaying(false);
      });
    } else {
      vidEl.pause();
    }
  }, [hasRealUploadedVideo, isPreviewOpen, isPreviewPlaying]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    videos.forEach((v) => {
      if (v.category) set.add(v.category);
    });
    return ['ALL', ...Array.from(set)];
  }, [videos]);

  const filteredVideos = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return videos.filter((v) => {
      if (selectedCategory !== 'ALL' && v.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        v.title.toLowerCase().includes(q) ||
        v.titleEn.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q)
      );
    });
  }, [videos, selectedCategory, searchTerm]);

  const openVideoDetail = (video: VideoItem) => {
    setSelectedVideo(video);
    setIsPreviewOpen(false);
    setIsPreviewPlaying(false);
    setPreviewElapsed(0);
    setCheckoutError('');
    setView('detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startSamplePreview = () => {
    setIsPreviewOpen(true);
    setPreviewElapsed(0);
    if (previewVideoRef.current) {
      previewVideoRef.current.currentTime = 0;
    }
    setIsPreviewPlaying(true);
  };

  const handleCompletePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVideo || !activeStore || !activeQr) return;
    setCheckoutError('');

    if (!agreedTerms) {
      setCheckoutError('デジタルコンテンツの返品・キャンセル規定をご確認ください。');
      return;
    }

    if (paymentMethod === 'card') {
      const digits = cardNumber.replace(/\s+/g, '');
      if (digits.length < 12 || cardExpiry.trim().length < 4 || cardCvc.trim().length < 3) {
        setCheckoutError('カード番号・有効期限・セキュリティコードを正しく入力してください。');
        return;
      }
    }

    setIsProcessingPayment(true);
    try {
      // Simulate brief PCI gateway tokenization delay
      await new Promise((r) => setTimeout(r, 650));

      let createdOrder: OrderRecord;
      if (isLiveDb) {
        createdOrder = await createGuestOrder({
          merchantId: activeStore.merchantId,
          merchantName: activeStore.name,
          qrId: activeQr.qrId,
          video: selectedVideo,
          paymentMethod,
          customerEmail,
        });
      } else {
        // Preview fallback when Firestore has not yet been seeded by Admin
        const now = new Date();
        const dateStr = now.toISOString().slice(0, 10);
        const paymentFee = Math.round(selectedVideo.price * 0.036);
        const platformFee = Math.round(selectedVideo.price * 0.3);
        createdOrder = {
          orderId: `ORD-PREVIEW-${Math.floor(100000 + Math.random() * 900000)}`,
          merchantId: activeStore.merchantId,
          merchantName: activeStore.name,
          qrId: activeQr.qrId,
          videoId: selectedVideo.videoId,
          videoTitle: selectedVideo.title,
          amount: selectedVideo.price,
          paymentFee,
          platformFee,
          merchantPayout: selectedVideo.price - paymentFee - platformFee,
          paymentMethod,
          status: 'paid',
          downloadToken: `DLTOK_PREVIEW_${Date.now()}`,
          downloadCount: 0,
          maxDownloads: 3,
          expiresAtIso: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
          refundReason: '',
          dateStr,
          monthStr: dateStr.slice(0, 7),
        };
      }

      // Immediately clear ephemeral card inputs from memory
      setCardNumber('');
      setCardExpiry('');
      setCardCvc('');
      setReceiptEmailNote(customerEmail.trim());
      setActiveOrder(createdOrder);
      setDownloadError('');
      setView('complete');
      setShowPaymentToast(true);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setShowPaymentToast(false);
      }, 7000);
      onOrderCreated?.();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setCheckoutError(
        err instanceof Error
          ? '決済処理または注文記録に失敗しました。再度お試しください。'
          : 'エラーが発生しました。',
      );
    } finally {
      setIsProcessingPayment(false);
    }
  };

  const handleDownloadVideo = async () => {
    if (!activeOrder) return;
    setDownloadError('');

    if (activeOrder.status === 'refunded') {
      setDownloadError(copy.refundedNotice);
      return;
    }
    if (Date.now() > new Date(activeOrder.expiresAtIso).getTime()) {
      setDownloadError(copy.downloadExpired);
      return;
    }
    if (activeOrder.downloadCount >= activeOrder.maxDownloads) {
      setDownloadError(copy.downloadLimitReached);
      return;
    }

    setIsDownloading(true);
    try {
      const videoMeta = videos.find((v) => v.videoId === activeOrder.videoId) || selectedVideo;
      if (videoMeta && isUploadedMediaVideoPath(videoMeta.storagePath)) {
        triggerUploadedVideoDownload(
          videoMeta.storagePath,
          `${activeOrder.videoId}_${activeOrder.orderId}`,
        );
      } else {
        await generateAndDownloadVideo({
          title: activeOrder.videoTitle,
          merchantName: activeOrder.merchantName,
          orderId: activeOrder.orderId,
          thumbnailUrl: videoMeta?.thumbnailUrl || '',
          fileName: `${activeOrder.videoId}_${activeOrder.orderId}`,
        });
      }

      if (isLiveDb && !activeOrder.orderId.startsWith('ORD-PREVIEW-')) {
        const updated = await consumeOrderDownload(activeOrder);
        setActiveOrder(updated);
      } else {
        setActiveOrder({ ...activeOrder, downloadCount: activeOrder.downloadCount + 1 });
      }
      onOrderCreated?.();
    } catch {
      setDownloadError('ダウンロードの記録に失敗しました。再度お試しください。');
    } finally {
      setIsDownloading(false);
    }
  };

  const protectedRedownloadUrl = activeOrder
    ? buildDownloadUrl(activeOrder.orderId, activeOrder.merchantId, activeOrder.downloadToken)
    : '';

  const handleCopyDownloadUrl = async () => {
    if (!protectedRedownloadUrl) return;
    try {
      await navigator.clipboard.writeText(protectedRedownloadUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  if (!activeStore || !activeQr) {
    return (
      <div className="max-w-lg mx-auto my-20 px-4">
        <div className="bg-white border border-[#E4E6EA] rounded-xl p-8 text-center">
          <div className="w-11 h-11 mx-auto rounded-lg bg-[#F4F5F7] text-[#525B6B] flex items-center justify-center">
            <QrCode className="w-5 h-5" />
          </div>
          <h1 className="mt-4 text-lg font-bold text-[#111827]">
            この店舗ページは現在ご利用いただけません
          </h1>
          <p className="mt-2 text-sm text-[#525B6B] leading-relaxed">
            QRコードが無効化されているか、URLに誤りがあります。店内に掲示されている最新のQRコードを再度読み取ってください。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Independent Store Toolbar: Store Provenance + 4-Language Switcher (C-1 & C-6) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E4E6EA]">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#525B6B]">
          <QrCode className="w-4 h-4 text-[#1E3A8A] shrink-0" />
          <span className="font-medium text-[#111827]">{activeStore.name}</span>
          <span aria-hidden="true">·</span>
          <span>{activeStore.location}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-[#6B7280]">{activeQr.qrId}</span>
        </div>

        {/* Multilingual Toggle (C-6) */}
        <div className="flex items-center gap-1 p-1 bg-[#F1F3F6] rounded-lg self-start sm:self-auto">
          <Globe className="w-3.5 h-3.5 text-[#525B6B] ml-2 mr-1 shrink-0" />
          {(['ja', 'en', 'zh', 'ko'] as Locale[]).map((loc) => (
            <button
              key={loc}
              type="button"
              onClick={() => setLocale(loc)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                locale === loc
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#525B6B] hover:text-[#111827]'
              }`}
            >
              {LOCALE_LABELS[loc]}
            </button>
          ))}
        </div>
      </div>

      {/* ========================================================= */}
      {/* VIEW 1: VIDEO CATALOG (C-1 & C-2)                         */}
      {/* ========================================================= */}
      {view === 'catalog' && (
        <div className="mt-8">
          {/* Storefront Hero Header */}
          <div className="max-w-3xl">
            <p className="text-xs font-medium tracking-wide text-[#1E3A8A]">
              {copy.storeKicker}
            </p>
            <h1 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-[#111827]">
              {activeStore?.name || 'ReelQR 公式動画ストア'}
            </h1>
            <p className="mt-3 text-base text-[#525B6B] leading-relaxed">
              {locale === 'ja' && activeStore?.description
                ? activeStore.description
                : copy.heroSubtitle}
            </p>
          </div>

          {/* Filter & Search Bar */}
          <div className="mt-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 bg-[#F1F3F6] rounded-lg overflow-x-auto">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    selectedCategory === cat
                      ? 'bg-white text-[#111827] shadow-xs'
                      : 'text-[#525B6B] hover:text-[#111827]'
                  }`}
                >
                  {cat === 'ALL' ? copy.allCategories : cat}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={copy.searchPlaceholder}
                className="w-full h-10 pl-9 pr-3 bg-white border border-[#D1D5DB] rounded-lg text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/25 focus:border-[#1E3A8A]"
              />
            </div>
          </div>

          {/* 3-Column Video Product Grid (1_ecommerce_retail.md) */}
          {filteredVideos.length === 0 ? (
            <div className="mt-12 py-16 text-center bg-white border border-[#E4E6EA] rounded-xl">
              <p className="text-sm text-[#525B6B]">該当する動画が見つかりませんでした。</p>
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
              {filteredVideos.map((video) => (
                <article
                  key={video.videoId}
                  onClick={() => openVideoDetail(video)}
                  className="group cursor-pointer bg-white border border-[#E4E6EA] rounded-xl overflow-hidden transition-transform duration-150 hover:-translate-y-0.5 hover:border-[#C5CAD3] flex flex-col"
                >
                  <div className="relative aspect-video bg-[#111315] overflow-hidden">
                    <VideoThumbnail
                      src={video.thumbnailUrl}
                      alt={getLocalizedVideoTitle(video, locale)}
                      className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs text-white/90 font-mono tabular-nums">
                      <span>{formatDuration(video.durationSec)}</span>
                      <span>{video.fileSizeMb} MB · 4K</span>
                    </div>
                  </div>

                  <div className="p-5 flex-1 flex flex-col">
                    {/* Unboxed clean metadata with middot separators (Zero-Pill Discipline) */}
                    <div className="flex items-center gap-2 text-xs text-[#6B7280]">
                      <span>{video.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{copy.instantDownload}</span>
                    </div>

                    <h2 className="mt-2 text-base font-semibold text-[#111827] leading-snug line-clamp-2 group-hover:text-[#1E3A8A] transition-colors">
                      {getLocalizedVideoTitle(video, locale)}
                    </h2>

                    <p className="mt-2 text-sm text-[#525B6B] leading-relaxed line-clamp-2 flex-1">
                      {getLocalizedVideoDescription(video, locale)}
                    </p>

                    <div className="mt-5 pt-4 border-t border-[#F0F1F4] flex items-baseline justify-between">
                      <div>
                        <span className="text-lg font-bold font-mono tabular-nums text-[#111827]">
                          {formatYen(video.price)}
                        </span>
                        <span className="ml-1.5 text-xs text-[#6B7280]">{copy.taxIncluded}</span>
                      </div>
                      <span className="text-xs font-medium text-[#1E3A8A] group-hover:underline">
                        {copy.samplePreview} →
                      </span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* VIEW 2: VIDEO DETAIL & SAMPLE PREVIEW PLAYER (C-2)        */}
      {/* ========================================================= */}
      {view === 'detail' && selectedVideo && (
        <div className="mt-6">
          <button
            type="button"
            onClick={() => {
              setIsPreviewPlaying(false);
              setView('catalog');
            }}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#525B6B] hover:text-[#111827] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{copy.backToList}</span>
          </button>

          <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left 7 cols: Cinema Media Frame + Interactive 10s Sample Preview */}
            <div className="lg:col-span-7">
              <div className="relative aspect-video bg-[#111315] rounded-xl overflow-hidden border border-[#E4E6EA]">
                {hasRealUploadedVideo && isPreviewOpen ? (
                  <video
                    ref={previewVideoRef}
                    src={selectedVideo.storagePath}
                    poster={selectedVideo.thumbnailUrl}
                    playsInline
                    controlsList="nodownload noplaybackrate"
                    onContextMenu={(e) => e.preventDefault()}
                    onTimeUpdate={(e) => {
                      const el = e.currentTarget;
                      const maxSec = selectedVideo.samplePreviewSeconds || 10;
                      if (el.currentTime >= maxSec) {
                        el.pause();
                        el.currentTime = maxSec;
                        setPreviewElapsed(maxSec);
                        setIsPreviewPlaying(false);
                      } else {
                        setPreviewElapsed(Number(el.currentTime.toFixed(1)));
                      }
                    }}
                    onEnded={() => {
                      setPreviewElapsed(selectedVideo.samplePreviewSeconds || 10);
                      setIsPreviewPlaying(false);
                    }}
                    className="w-full h-full object-contain bg-black"
                  />
                ) : (
                  <VideoThumbnail
                    src={selectedVideo.thumbnailUrl}
                    alt={getLocalizedVideoTitle(selectedVideo, locale)}
                    className={`w-full h-full transition-transform duration-[4000ms] ease-linear ${
                      isPreviewPlaying ? 'scale-110' : 'scale-100'
                    }`}
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-black/10 pointer-events-none" />

                {!isPreviewOpen ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
                    <button
                      type="button"
                      onClick={startSamplePreview}
                      className="w-16 h-16 rounded-full bg-white/95 text-[#111827] flex items-center justify-center hover:scale-105 transition-transform shadow-md"
                      aria-label={copy.samplePreview}
                    >
                      <Play className="w-7 h-7 ml-1 fill-current" />
                    </button>
                    <p className="mt-3 text-sm font-medium text-white">
                      {copy.samplePreview} ({selectedVideo.samplePreviewSeconds}秒)
                    </p>
                  </div>
                ) : (
                  <div className="absolute inset-0 flex flex-col justify-between p-5">
                    <div className="flex items-center justify-between text-xs text-white/90">
                      <span className="font-medium">{copy.previewNote}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsPreviewPlaying(false);
                          setIsPreviewOpen(false);
                        }}
                        className="px-2.5 py-1 bg-black/55 hover:bg-black/75 rounded-md text-white transition-colors"
                      >
                        {copy.stopPreview}
                      </button>
                    </div>

                    {previewElapsed >= selectedVideo.samplePreviewSeconds ? (
                      <div className="my-auto text-center px-4">
                        <p className="text-base font-semibold text-white">
                          サンプル再生が終了しました
                        </p>
                        <p className="mt-1 text-xs text-white/80">
                          ご購入後、すぐに本編フルHD映像（{formatDuration(selectedVideo.durationSec)}）をダウンロードできます。
                        </p>
                        <div className="mt-4 flex items-center justify-center gap-3">
                          <button
                            type="button"
                            onClick={startSamplePreview}
                            className="px-4 py-2 text-xs font-medium text-white bg-white/15 hover:bg-white/25 rounded-lg transition-colors"
                          >
                            もう一度見る
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsPreviewPlaying(false);
                              setView('checkout');
                            }}
                            className="px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors"
                          >
                            {copy.buyNow}
                          </button>
                        </div>
                      </div>
                    ) : null}

                    <div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setIsPreviewPlaying((p) => !p)}
                          className="w-9 h-9 rounded-lg bg-white/90 text-[#111827] flex items-center justify-center hover:bg-white transition-colors shrink-0"
                          aria-label={isPreviewPlaying ? 'Pause' : 'Play'}
                        >
                          {isPreviewPlaying ? (
                            <Pause className="w-4 h-4 fill-current" />
                          ) : (
                            <Play className="w-4 h-4 ml-0.5 fill-current" />
                          )}
                        </button>
                        <div className="flex-1 h-1.5 bg-white/25 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-white transition-all duration-100"
                            style={{
                              width: `${Math.min(100, (previewElapsed / selectedVideo.samplePreviewSeconds) * 100)}%`,
                            }}
                          />
                        </div>
                        <span className="text-xs font-mono tabular-nums text-white/90 shrink-0">
                          0:{String(Math.floor(previewElapsed)).padStart(2, '0')} / 0:
                          {String(selectedVideo.samplePreviewSeconds).padStart(2, '0')}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-6">
                <h2 className="text-sm font-semibold text-[#111827]">作品について</h2>
                <p className="mt-2 text-sm text-[#374151] leading-7">
                  {getLocalizedVideoDescription(selectedVideo, locale)}
                </p>
              </div>
            </div>

            {/* Right 5 cols: Contiguous Purchase Module (PDP) */}
            <div className="lg:col-span-5 bg-white border border-[#E4E6EA] rounded-xl p-6 sm:p-7">
              <div className="flex items-center gap-2 text-xs text-[#6B7280]">
                <span>{selectedVideo.category}</span>
                <span aria-hidden="true">·</span>
                <span>{activeStore?.name}</span>
              </div>

              <h1 className="mt-2 text-2xl font-bold text-[#111827] leading-snug">
                {getLocalizedVideoTitle(selectedVideo, locale)}
              </h1>

              <div className="mt-5 pb-5 border-b border-[#E4E6EA] flex items-baseline justify-between">
                <div>
                  <span className="text-3xl font-bold font-mono tabular-nums text-[#111827]">
                    {formatYen(selectedVideo.price)}
                  </span>
                  <span className="ml-2 text-xs text-[#6B7280]">{copy.taxIncluded}</span>
                </div>
                <span className="text-xs font-medium text-[#15803D]">{copy.instantDownload}</span>
              </div>

              <dl className="mt-5 space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <dt className="text-[#525B6B]">{copy.duration}</dt>
                  <dd className="font-mono tabular-nums text-[#111827]">
                    {formatDuration(selectedVideo.durationSec)}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[#525B6B]">{copy.fileSize}</dt>
                  <dd className="font-mono tabular-nums text-[#111827]">
                    {selectedVideo.fileSizeMb} MB ({getVideoFormatLabel(selectedVideo.storagePath)})
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[#525B6B]">ダウンロード制限</dt>
                  <dd className="font-mono tabular-nums text-[#111827]">購入後72時間 · 最大3回</dd>
                </div>
              </dl>

              <div className="mt-7 space-y-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsPreviewPlaying(false);
                    setView('checkout');
                  }}
                  className="w-full h-12 px-5 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors"
                >
                  {copy.buyNow} — {formatYen(selectedVideo.price)}
                </button>
                <button
                  type="button"
                  onClick={startSamplePreview}
                  className="w-full h-11 px-5 text-sm font-medium text-[#111827] bg-[#F4F5F7] hover:bg-[#E8EAEE] rounded-lg transition-colors"
                >
                  {copy.samplePreview} ({selectedVideo.samplePreviewSeconds}秒)
                </button>
              </div>

              <p className="mt-5 text-xs text-[#6B7280] leading-relaxed">
                {copy.noAccountRequired}。Apple Pay・Google Pay・PayPay・クレジットカードに対応しています。
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* VIEW 3: GUEST CHECKOUT (C-3 & C-5)                        */}
      {/* ========================================================= */}
      {view === 'checkout' && selectedVideo && (
        <div className="mt-6 max-w-4xl mx-auto">
          <button
            type="button"
            onClick={() => setView('detail')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#525B6B] hover:text-[#111827] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>動画詳細へ戻る</span>
          </button>

          <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Checkout Form */}
            <form
              onSubmit={handleCompletePayment}
              className="lg:col-span-7 bg-white border border-[#E4E6EA] rounded-xl p-6 sm:p-8"
            >
              <h1 className="text-xl font-bold text-[#111827]">{copy.checkoutTitle}</h1>
              <p className="mt-1 text-xs text-[#525B6B]">{copy.noAccountRequired}</p>

              {/* Payment Method Selector */}
              <div className="mt-6">
                <label className="block text-sm font-semibold text-[#111827]">
                  {copy.paymentMethod}
                </label>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  {(
                    [
                      { id: 'apple_pay', label: 'Apple Pay', sub: 'タッチ決済' },
                      { id: 'google_pay', label: 'Google Pay', sub: 'ワンタップ決済' },
                      { id: 'paypay', label: 'PayPay', sub: '残高・アプリ決済' },
                      { id: 'card', label: copy.cardMethod, sub: 'Visa / Master / JCB' },
                    ] as const
                  ).map((pm) => (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => setPaymentMethod(pm.id)}
                      className={`p-3.5 text-left rounded-lg border transition-colors ${
                        paymentMethod === pm.id
                          ? 'border-[#1E3A8A] bg-[#1E3A8A]/[0.04]'
                          : 'border-[#E4E6EA] hover:border-[#C5CAD3]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-[#111827]">{pm.label}</span>
                        {pm.id === 'card' ? (
                          <CreditCard className="w-4 h-4 text-[#525B6B]" />
                        ) : (
                          <Smartphone className="w-4 h-4 text-[#525B6B]" />
                        )}
                      </div>
                      <span className="mt-0.5 block text-xs text-[#6B7280]">{pm.sub}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Tokenized Card Input (Only when Credit Card selected) */}
              {paymentMethod === 'card' && (
                <div className="mt-5 pt-5 border-t border-[#E4E6EA] space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#374151]">
                      {copy.cardNumber}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="cc-number"
                      placeholder="4242 4242 4242 4242"
                      value={cardNumber}
                      onChange={(e) => setCardNumber(e.target.value.slice(0, 19))}
                      className="mt-1.5 w-full h-11 px-3.5 bg-white border border-[#D1D5DB] rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/25 focus:border-[#1E3A8A]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#374151]">
                        {copy.cardExpiry}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="cc-exp"
                        placeholder="12/29"
                        value={cardExpiry}
                        onChange={(e) => setCardExpiry(e.target.value.slice(0, 5))}
                        className="mt-1.5 w-full h-11 px-3.5 bg-white border border-[#D1D5DB] rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/25 focus:border-[#1E3A8A]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#374151]">
                        {copy.cardCvc}
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        autoComplete="cc-csc"
                        placeholder="123"
                        value={cardCvc}
                        onChange={(e) => setCardCvc(e.target.value.slice(0, 4))}
                        className="mt-1.5 w-full h-11 px-3.5 bg-white border border-[#D1D5DB] rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/25 focus:border-[#1E3A8A]"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="mt-4 flex items-start gap-2 text-xs text-[#6B7280]">
                <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#525B6B]" />
                <span>{copy.pciNotice}</span>
              </div>

              {/* Optional Receipt Email for Re-Download URL (C-5) */}
              <div className="mt-6 pt-5 border-t border-[#E4E6EA]">
                <label className="block text-sm font-medium text-[#111827]">
                  {copy.emailLabel}
                </label>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder={copy.emailPlaceholder}
                  className="mt-1.5 w-full h-11 px-3.5 bg-white border border-[#D1D5DB] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/25 focus:border-[#1E3A8A]"
                />
                <p className="mt-1.5 text-xs text-[#6B7280]">{copy.emailHint}</p>
              </div>

              {/* Digital Content Non-Refundable Agreement & Commercial Notice */}
              <div className="mt-6 pt-5 border-t border-[#E4E6EA]">
                <label className="flex items-start gap-2.5 cursor-pointer text-xs text-[#374151]">
                  <input
                    type="checkbox"
                    checked={agreedTerms}
                    onChange={(e) => setAgreedTerms(e.target.checked)}
                    className="mt-0.5 rounded border-[#D1D5DB] text-[#1E3A8A] focus:ring-[#1E3A8A]"
                  />
                  <span>
                    {copy.digitalGoodsNotice}{' '}
                    <button
                      type="button"
                      onClick={() => setShowLegalModal(true)}
                      className="text-[#1E3A8A] underline underline-offset-2"
                    >
                      {copy.legalLink}
                    </button>
                  </span>
                </label>
              </div>

              {checkoutError && (
                <p className="mt-4 text-xs font-medium text-[#B91C1C]">{checkoutError}</p>
              )}

              <button
                type="submit"
                disabled={isProcessingPayment}
                className="mt-6 w-full h-12 px-5 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-lg transition-colors"
              >
                {isProcessingPayment
                  ? copy.processing
                  : `${formatYen(selectedVideo.price)} を${copy.payButton}（${getPaymentMethodLabel(paymentMethod)}）`}
              </button>
            </form>

            {/* Order Summary Column */}
            <aside className="lg:col-span-5 bg-white border border-[#E4E6EA] rounded-xl p-6">
              <h2 className="text-sm font-semibold text-[#111827]">ご注文内容</h2>
              <div className="mt-4 flex gap-4">
                <div className="w-28 aspect-video rounded-lg overflow-hidden bg-[#111315] shrink-0">
                  <VideoThumbnail
                    src={selectedVideo.thumbnailUrl}
                    alt={selectedVideo.title}
                    className="w-full h-full"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#111827] line-clamp-2">
                    {getLocalizedVideoTitle(selectedVideo, locale)}
                  </p>
                  <p className="mt-1 text-xs text-[#6B7280] font-mono tabular-nums">
                    {formatDuration(selectedVideo.durationSec)} · {selectedVideo.fileSizeMb} MB
                  </p>
                </div>
              </div>

              <dl className="mt-6 pt-5 border-t border-[#E4E6EA] space-y-2.5 text-sm">
                <div className="flex justify-between text-[#525B6B]">
                  <dt>販売店舗 (QR経由)</dt>
                  <dd className="text-[#111827] font-medium">{activeStore?.name}</dd>
                </div>
                <div className="flex justify-between text-[#525B6B]">
                  <dt>ダウンロード形式</dt>
                  <dd className="text-[#111827]">即時DL（72時間 / 最大3回）</dd>
                </div>
                <div className="flex justify-between pt-3 border-t border-[#E4E6EA] text-base font-bold text-[#111827]">
                  <dt>お支払い合計（税込）</dt>
                  <dd className="font-mono tabular-nums">{formatYen(selectedVideo.price)}</dd>
                </div>
              </dl>
            </aside>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* VIEW 4: ORDER COMPLETE & TIME-LIMITED DOWNLOAD (C-4)      */}
      {/* ========================================================= */}
      {view === 'complete' && activeOrder && (
        <div className="mt-8 max-w-2xl mx-auto bg-white border border-[#E4E6EA] rounded-xl p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#15803D]/10 text-[#15803D] flex items-center justify-center shrink-0">
              <Check className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#111827]">{copy.orderComplete}</h1>
              <p className="text-xs text-[#525B6B] font-mono tabular-nums mt-0.5">
                {copy.orderIdLabel}: {activeOrder.orderId} · {activeOrder.merchantName}
              </p>
            </div>
          </div>

          <div className="mt-6 pt-6 border-t border-[#E4E6EA]">
            <h2 className="text-base font-semibold text-[#111827]">{activeOrder.videoTitle}</h2>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 border-y border-[#F0F1F4] text-sm">
              <div>
                <p className="text-xs text-[#6B7280]">お支払い金額</p>
                <p className="mt-1 font-bold font-mono tabular-nums text-[#111827]">
                  {formatYen(activeOrder.amount)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6B7280]">{copy.remainingDownloads}</p>
                <p className="mt-1 font-bold font-mono tabular-nums text-[#111827]">
                  残り {Math.max(0, activeOrder.maxDownloads - activeOrder.downloadCount)} /{' '}
                  {activeOrder.maxDownloads} 回
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6B7280]">{copy.expiresAt}</p>
                <p className="mt-1 font-bold font-mono tabular-nums text-[#111827]">
                  {formatJapaneseDate(activeOrder.expiresAtIso)}
                </p>
              </div>
            </div>

            {downloadError && (
              <p className="mt-4 text-sm font-medium text-[#B91C1C]">{downloadError}</p>
            )}

            <button
              type="button"
              onClick={handleDownloadVideo}
              disabled={
                isDownloading ||
                activeOrder.status === 'refunded' ||
                activeOrder.downloadCount >= activeOrder.maxDownloads
              }
              className="mt-6 w-full h-12 px-5 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-50 rounded-lg transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>{isDownloading ? copy.downloading : copy.downloadNow}</span>
            </button>

            {/* Protected Re-download URL (C-4 & C-5) */}
            <div className="mt-6 pt-6 border-t border-[#E4E6EA]">
              <label className="block text-xs font-semibold text-[#374151]">
                {copy.redownloadLink}
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={protectedRedownloadUrl}
                  className="flex-1 h-10 px-3 bg-[#F8F9FA] border border-[#E4E6EA] rounded-lg text-xs font-mono text-[#374151]"
                />
                <button
                  type="button"
                  onClick={handleCopyDownloadUrl}
                  className="px-4 h-10 inline-flex items-center gap-1.5 text-xs font-medium text-[#111827] bg-[#F4F5F7] hover:bg-[#E8EAEE] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedUrl ? copy.copied : copy.copyLink}</span>
                </button>
              </div>
              {receiptEmailNote && (
                <p className="mt-2 text-xs text-[#15803D]">
                  {copy.receiptSent}（{receiptEmailNote}）
                </p>
              )}
            </div>

            <div className="mt-8 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setActiveOrder(null);
                  setView('catalog');
                }}
                className="text-sm font-medium text-[#1E3A8A] hover:underline"
              >
                {copy.backToList} →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 特定商取引法に基づく表記 Modal (Spec Section 10 #4) */}
      {showLegalModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E4E6EA] rounded-xl max-w-lg w-full p-6 sm:p-7">
            <div className="flex items-center justify-between pb-4 border-b border-[#E4E6EA]">
              <h2 className="text-base font-bold text-[#111827]">特定商取引法に基づく表記</h2>
              <button
                type="button"
                onClick={() => setShowLegalModal(false)}
                className="p-1 text-[#6B7280] hover:text-[#111827]"
                aria-label="閉じる"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <dl className="mt-4 space-y-3 text-xs text-[#374151]">
              <div>
                <dt className="font-semibold text-[#111827]">販売事業者（販売主体）</dt>
                <dd className="mt-0.5">動画QR販売システム運営事務局（管理者様）</dd>
              </div>
              <div>
                <dt className="font-semibold text-[#111827]">販売価格</dt>
                <dd className="mt-0.5">各動画詳細ページに表示する税込価格（日本円）</dd>
              </div>
              <div>
                <dt className="font-semibold text-[#111827]">引渡時期</dt>
                <dd className="mt-0.5">決済完了後、直ちに期限付き・回数制限付きダウンロードURLを発行</dd>
              </div>
              <div>
                <dt className="font-semibold text-[#111827]">返品・キャンセルについて</dt>
                <dd className="mt-0.5">
                  デジタルコンテンツの性質上、お客様都合による購入後の返品・返金はお受けできません。二重決済やファイル破損等の不具合時は販売事業者窓口までお問い合わせください。
                </dd>
              </div>
            </dl>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowLegalModal(false)}
                className="px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554]"
              >
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Payment Success & Download Link Confirmation Toast */}
      <AnimatePresence>
        {showPaymentToast && activeOrder && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="fixed top-20 right-4 sm:right-6 z-50 w-[calc(100vw-2rem)] max-w-md bg-[#111827] text-white border border-white/10 rounded-xl shadow-lg p-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-full bg-[#15803D] text-white flex items-center justify-center shrink-0 mt-0.5">
                <Check className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-white leading-snug">
                  {copy.paymentSuccessToastTitle}
                </p>
                <p className="mt-1 text-xs text-white/75 leading-relaxed">
                  {copy.paymentSuccessToastBody}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-mono tabular-nums text-white/60">
                    {activeOrder.orderId}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyDownloadUrl}
                    className="inline-flex items-center gap-1 font-medium text-white underline underline-offset-2 hover:text-white/80 whitespace-nowrap"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedUrl ? copy.copied : copy.copyLink}</span>
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPaymentToast(false)}
                className="p-1 text-white/60 hover:text-white transition-colors shrink-0"
                aria-label="Close notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
