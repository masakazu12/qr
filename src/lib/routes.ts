export type AppRoute = 'launcher' | 'store' | 'merchant' | 'admin';

export interface ParsedRoute {
  route: AppRoute;
  storeMerchantId: string | null;
  qrId: string | null;
  merchantId: string | null;
  dlParams: { orderId: string; merchantId: string; token: string } | null;
}

export function parseCurrentLocation(): ParsedRoute {
  if (typeof window === 'undefined') {
    return {
      route: 'launcher',
      storeMerchantId: null,
      qrId: null,
      merchantId: null,
      dlParams: null,
    };
  }

  const rawPath = window.location.pathname.replace(/\/+$/, '') || '/';
  const rawHash = window.location.hash.replace(/^#/, '');
  const hashPath = rawHash.split('?')[0].replace(/\/+$/, '');
  const hashSearch = rawHash.includes('?') ? rawHash.slice(rawHash.indexOf('?')) : '';

  const params = new URLSearchParams(window.location.search || hashSearch);
  const qrId = params.get('qr');
  const queryMerchantId = params.get('merchantId') || params.get('merchant');
  const dlOrderId = params.get('dl');
  const dlMerchantId = params.get('m');
  const dlToken = params.get('token');

  const effectivePath = hashPath && hashPath !== '/' ? hashPath : rawPath;

  // Match per-store independent route: /store/<merchantId>
  const storeMatch = effectivePath.match(/^\/store\/([^/]+)$/);
  const pathStoreMerchantId = storeMatch ? decodeURIComponent(storeMatch[1]) : null;
  const resolvedDlMerchantId = dlMerchantId || pathStoreMerchantId;

  const dlParams =
    dlOrderId && resolvedDlMerchantId && dlToken
      ? { orderId: dlOrderId, merchantId: resolvedDlMerchantId, token: dlToken }
      : null;

  if (pathStoreMerchantId || effectivePath === '/store' || qrId || dlParams) {
    return {
      route: 'store',
      storeMerchantId: pathStoreMerchantId || resolvedDlMerchantId || queryMerchantId,
      qrId,
      merchantId: null,
      dlParams,
    };
  }

  if (effectivePath === '/merchant') {
    return {
      route: 'merchant',
      storeMerchantId: null,
      qrId: null,
      merchantId: queryMerchantId,
      dlParams: null,
    };
  }

  if (effectivePath === '/admin') {
    return {
      route: 'admin',
      storeMerchantId: null,
      qrId: null,
      merchantId: null,
      dlParams: null,
    };
  }

  return {
    route: 'launcher',
    storeMerchantId: null,
    qrId: null,
    merchantId: null,
    dlParams: null,
  };
}

export function navigateToPath(pathWithQuery: string): void {
  if (typeof window === 'undefined') return;
  window.history.pushState({}, '', pathWithQuery);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function getOrigin(): string {
  return typeof window !== 'undefined' ? window.location.origin : '';
}

export function buildStorePath(merchantId: string, qrId?: string | null): string {
  const base = `/store/${encodeURIComponent(merchantId)}`;
  return qrId ? `${base}?qr=${encodeURIComponent(qrId)}` : base;
}

export function buildStoreUrl(merchantId: string, qrId?: string | null): string {
  return `${getOrigin()}${buildStorePath(merchantId, qrId)}`;
}

export function buildDownloadUrl(orderId: string, merchantId: string, token: string): string {
  return `${getOrigin()}/store/${encodeURIComponent(merchantId)}?dl=${encodeURIComponent(orderId)}&m=${encodeURIComponent(merchantId)}&token=${encodeURIComponent(token)}`;
}

export function buildMerchantPortalUrl(merchantId?: string | null): string {
  const base = `${getOrigin()}/merchant`;
  return merchantId ? `${base}?merchantId=${encodeURIComponent(merchantId)}` : base;
}

export function buildAdminConsoleUrl(): string {
  return `${getOrigin()}/admin`;
}

export function getRouteTitle(route: AppRoute, storeName?: string | null): string {
  switch (route) {
    case 'store':
      return storeName ? `${storeName} — 店内QR動画ストア` : 'ReelQR ストア — 店内QR動画購入';
    case 'merchant':
      return 'ReelQR 取引先管理画面';
    case 'admin':
      return 'ReelQR 管理者コンソール';
    default:
      return 'ReelQR — 動画QR販売システム';
  }
}
