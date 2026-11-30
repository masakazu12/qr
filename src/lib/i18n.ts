import { Locale, VideoItem } from '../types/models';

export const LOCALE_LABELS: Record<Locale, string> = {
  ja: '日本語',
  en: 'English',
  zh: '中文',
  ko: '한국어',
};

interface StorefrontCopy {
  storeKicker: string;
  heroSubtitle: string;
  qrSwitchLabel: string;
  instantDownload: string;
  samplePreview: string;
  stopPreview: string;
  previewNote: string;
  buyNow: string;
  backToList: string;
  duration: string;
  fileSize: string;
  taxIncluded: string;
  checkoutTitle: string;
  noAccountRequired: string;
  paymentMethod: string;
  cardMethod: string;
  cardNumber: string;
  cardExpiry: string;
  cardCvc: string;
  pciNotice: string;
  emailLabel: string;
  emailPlaceholder: string;
  emailHint: string;
  digitalGoodsNotice: string;
  legalLink: string;
  payButton: string;
  processing: string;
  orderComplete: string;
  orderIdLabel: string;
  downloadNow: string;
  downloading: string;
  remainingDownloads: string;
  expiresAt: string;
  redownloadLink: string;
  copyLink: string;
  copied: string;
  receiptSent: string;
  downloadExpired: string;
  downloadLimitReached: string;
  refundedNotice: string;
  allCategories: string;
  searchPlaceholder: string;
  paymentSuccessToastTitle: string;
  paymentSuccessToastBody: string;
}

export const STOREFRONT_COPY: Record<Locale, StorefrontCopy> = {
  ja: {
    storeKicker: '店内QR限定 動画ストア',
    heroSubtitle: '会員登録不要。その場でお支払いいただき、すぐにスマートフォンへ動画をダウンロードできます。',
    qrSwitchLabel: '読み取り店舗QR',
    instantDownload: 'すぐにダウンロード可能',
    samplePreview: 'サンプルを試し見',
    stopPreview: 'プレビューを閉じる',
    previewNote: '冒頭サンプル再生中（購入後にフルHD本編をダウンロードできます）',
    buyNow: '購入手続きへ進む',
    backToList: '動画一覧へ戻る',
    duration: '再生時間',
    fileSize: '容量',
    taxIncluded: '税込',
    checkoutTitle: 'お支払い手続き',
    noAccountRequired: '会員登録不要・約30秒で完了',
    paymentMethod: 'お支払い方法を選択',
    cardMethod: 'クレジットカード',
    cardNumber: 'カード番号',
    cardExpiry: '有効期限 (MM/YY)',
    cardCvc: 'セキュリティコード',
    pciNotice: 'カード情報はPCI DSS準拠の決済ゲートウェイで暗号化処理され、当システムには一切保存されません。',
    emailLabel: '領収書・再ダウンロード用メールアドレス（任意）',
    emailPlaceholder: 'example@mail.com',
    emailHint: '入力すると、期限内の再ダウンロード用URLを控えることができます。',
    digitalGoodsNotice: 'デジタルコンテンツの性質上、ダウンロード後の返品・キャンセルはお受けできません。',
    legalLink: '特定商取引法に基づく表記',
    payButton: '支払う',
    processing: '決済処理中...',
    orderComplete: 'ご購入が完了しました',
    orderIdLabel: '注文番号',
    downloadNow: '動画をすぐにダウンロード',
    downloading: '動画ファイルを生成・ダウンロード中...',
    remainingDownloads: '残りダウンロード回数',
    expiresAt: 'ダウンロード有効期限',
    redownloadLink: '再ダウンロード専用URL（期限・回数制限付き）',
    copyLink: 'URLをコピー',
    copied: 'コピーしました',
    receiptSent: 'ご入力いただいたメールアドレス宛に再ダウンロードURL控えを発行しました',
    downloadExpired: 'このダウンロードURLの有効期限が切れています。',
    downloadLimitReached: 'ダウンロード上限回数に達しました。',
    refundedNotice: 'この注文は返金処理済みのため、ダウンロードできません。',
    allCategories: 'すべて',
    searchPlaceholder: 'タイトル・キーワードで探す',
    paymentSuccessToastTitle: 'お支払いが完了し、ダウンロードURLを発行しました',
    paymentSuccessToastBody: '期限付き（72時間・最大3回）の専用リンクが生成されました。すぐに動画を保存できます。',
  },
  en: {
    storeKicker: 'In-Store QR Exclusive Video Store',
    heroSubtitle: 'No registration required. Pay securely on the spot and download full HD videos directly to your device.',
    qrSwitchLabel: 'Scanned Store QR',
    instantDownload: 'Instant download',
    samplePreview: 'Watch Preview',
    stopPreview: 'Close Preview',
    previewNote: 'Playing short sample preview (Full HD download unlocks immediately after purchase)',
    buyNow: 'Proceed to Checkout',
    backToList: 'Back to Videos',
    duration: 'Duration',
    fileSize: 'File size',
    taxIncluded: 'Tax incl.',
    checkoutTitle: 'Express Checkout',
    noAccountRequired: 'Guest checkout · No sign-up required',
    paymentMethod: 'Select Payment Method',
    cardMethod: 'Credit / Debit Card',
    cardNumber: 'Card Number',
    cardExpiry: 'Expiry (MM/YY)',
    cardCvc: 'CVC',
    pciNotice: 'Card details are tokenized via a PCI DSS compliant gateway and are never stored on our servers.',
    emailLabel: 'Email for receipt & re-download link (Optional)',
    emailPlaceholder: 'you@example.com',
    emailHint: 'Receive a backup time-limited link to download again later.',
    digitalGoodsNotice: 'Due to the nature of digital downloads, purchases are non-refundable once downloaded.',
    legalLink: 'Commercial Transactions Notice',
    payButton: 'Pay Now',
    processing: 'Authorizing payment...',
    orderComplete: 'Purchase Confirmed',
    orderIdLabel: 'Order ID',
    downloadNow: 'Download Video Now',
    downloading: 'Preparing HD video download...',
    remainingDownloads: 'Remaining downloads',
    expiresAt: 'Link expires',
    redownloadLink: 'Protected Re-Download URL (Time & Count Limited)',
    copyLink: 'Copy URL',
    copied: 'Copied',
    receiptSent: 'Backup download receipt recorded for your email address',
    downloadExpired: 'This download link has expired.',
    downloadLimitReached: 'Maximum download limit reached.',
    refundedNotice: 'This order has been refunded and download access is revoked.',
    allCategories: 'All',
    searchPlaceholder: 'Search videos',
    paymentSuccessToastTitle: 'Payment Confirmed — Download Link Ready',
    paymentSuccessToastBody: 'Your protected download link (72h · up to 3 downloads) has been generated.',
  },
  zh: {
    storeKicker: '店内扫码限定 视频商店',
    heroSubtitle: '无需注册会员。现场支付后即可立即下载高清完整视频至您的手机。',
    qrSwitchLabel: '当前扫码门店',
    instantDownload: '支付后立即下载',
    samplePreview: '试看片段',
    stopPreview: '关闭试看',
    previewNote: '正在播放简短试看片段（购买后可立即下载高清完整版）',
    buyNow: '前往支付',
    backToList: '返回视频列表',
    duration: '时长',
    fileSize: '大小',
    taxIncluded: '含税',
    checkoutTitle: '快速结账',
    noAccountRequired: '免注册购买',
    paymentMethod: '选择支付方式',
    cardMethod: '信用卡 / 借记卡',
    cardNumber: '卡号',
    cardExpiry: '有效期 (MM/YY)',
    cardCvc: '安全码',
    pciNotice: '银行卡信息由符合PCI DSS标准的支付服务安全处理，本系统不保存任何卡号。',
    emailLabel: '电子邮箱（选填，用于保存重新下载链接）',
    emailPlaceholder: 'you@example.com',
    emailHint: '填写后可保存有效期内的重新下载链接。',
    digitalGoodsNotice: '由于数字内容特性，下载完成后恕不支持退换。',
    legalLink: '特定商业交易法声明',
    payButton: '立即支付',
    processing: '正在处理支付...',
    orderComplete: '购买完成',
    orderIdLabel: '订单号',
    downloadNow: '立即下载视频',
    downloading: '正在生成视频文件...',
    remainingDownloads: '剩余下载次数',
    expiresAt: '下载有效期',
    redownloadLink: '限时限次重新下载链接',
    copyLink: '复制链接',
    copied: '已复制',
    receiptSent: '已为您的邮箱生成重新下载链接凭证',
    downloadExpired: '该下载链接已过期。',
    downloadLimitReached: '已达到最大下载次数限制。',
    refundedNotice: '该订单已退款，无法下载。',
    allCategories: '全部',
    searchPlaceholder: '搜索视频标题',
    paymentSuccessToastTitle: '支付成功，已生成专属下载链接',
    paymentSuccessToastBody: '限时限次下载链接（72小时内最多3次）已就绪，您现在即可下载视频。',
  },
  ko: {
    storeKicker: '매장 QR 전용 비디오 스토어',
    heroSubtitle: '회원가입 없이 현장에서 바로 결제하고 고화질 영상을 즉시 다운로드하세요.',
    qrSwitchLabel: '스캔한 매장 QR',
    instantDownload: '결제 즉시 다운로드',
    samplePreview: '미리보기 재생',
    stopPreview: '미리보기 닫기',
    previewNote: '짧은 샘플 미리보기 재생 중 (구매 후 전체 고화질 영상 다운로드 가능)',
    buyNow: '결제 진행하기',
    backToList: '영상 목록으로',
    duration: '재생 시간',
    fileSize: '용량',
    taxIncluded: '부가세 포함',
    checkoutTitle: '간편 결제',
    noAccountRequired: '비회원 즉시 결제',
    paymentMethod: '결제 수단 선택',
    cardMethod: '신용 / 체크카드',
    cardNumber: '카드 번호',
    cardExpiry: '유효기간 (MM/YY)',
    cardCvc: '보안코드',
    pciNotice: '카드 정보는 PCI DSS 준수 결제 대행사를 통해 암호화되며 본 시스템에 저장되지 않습니다.',
    emailLabel: '재다운로드 링크 수신 이메일 (선택)',
    emailPlaceholder: 'you@example.com',
    emailHint: '입력 시 유효기간 내 재다운로드 링크를 보관할 수 있습니다.',
    digitalGoodsNotice: '디지털 콘텐츠 특성상 다운로드 후 환불 및 취소가 불가합니다.',
    legalLink: '전자상거래 고지',
    payButton: '결제하기',
    processing: '결제 승인 중...',
    orderComplete: '구매가 완료되었습니다',
    orderIdLabel: '주문 번호',
    downloadNow: '영상 바로 다운로드',
    downloading: '영상 파일 준비 중...',
    remainingDownloads: '남은 다운로드 횟수',
    expiresAt: '다운로드 만료일',
    redownloadLink: '기간·횟수 제한 재다운로드 URL',
    copyLink: 'URL 복사',
    copied: '복사됨',
    receiptSent: '입력하신 이메일로 재다운로드 영수증이 발급되었습니다',
    downloadExpired: '다운로드 유효기간이 만료되었습니다.',
    downloadLimitReached: '최대 다운로드 횟수에 도달했습니다.',
    refundedNotice: '환불 완료된 주문으로 다운로드할 수 없습니다.',
    allCategories: '전체',
    searchPlaceholder: '영상 검색',
    paymentSuccessToastTitle: '결제 완료 — 다운로드 링크가 발급되었습니다',
    paymentSuccessToastBody: '기간·횟수 제한 다운로드 링크(72시간 · 최대 3회)가 생성되었습니다.',
  },
};

export function getLocalizedVideoTitle(video: VideoItem, locale: Locale): string {
  if (locale === 'en' && video.titleEn) return video.titleEn;
  if (locale === 'zh' && video.titleZh) return video.titleZh;
  if (locale === 'ko' && video.titleKo) return video.titleKo;
  return video.title;
}

export function getLocalizedVideoDescription(video: VideoItem, locale: Locale): string {
  if (locale !== 'ja' && video.descriptionEn) return video.descriptionEn;
  return video.description;
}
