/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { QrCodeRecord, Storefront, VideoItem } from './types/models';
import { auth, BOOTSTRAP_ADMIN_EMAIL, googleProvider } from './lib/firebase';
import { fetchPublicStoreData } from './lib/firestoreApi';
import { INITIAL_QR_CODES, INITIAL_STOREFRONTS, INITIAL_VIDEOS } from './lib/seedData';
import {
  buildStorePath,
  getRouteTitle,
  navigateToPath,
  parseCurrentLocation,
  ParsedRoute,
} from './lib/routes';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PortalLauncher } from './components/PortalLauncher';
import { CustomerStorefront } from './components/CustomerStorefront';
import { MerchantPortal } from './components/MerchantPortal';
import { AdminConsole } from './components/AdminConsole';

function ReelQrApp() {
  const [locationState, setLocationState] = useState<ParsedRoute>(() => parseCurrentLocation());
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [storefronts, setStorefronts] = useState<Storefront[]>(INITIAL_STOREFRONTS);
  const [qrCodes, setQrCodes] = useState<QrCodeRecord[]>(INITIAL_QR_CODES);
  const [videos, setVideos] = useState<VideoItem[]>(INITIAL_VIDEOS);
  const [isLiveDb, setIsLiveDb] = useState(false);

  const isAdmin = Boolean(
    user && user.emailVerified && user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase(),
  );

  // Sync with browser history (popstate & hashchange)
  useEffect(() => {
    const syncRoute = () => setLocationState(parseCurrentLocation());
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  // Resolve the single independent store + QR for /store/:merchantId (or ?qr= / ?dl=)
  const resolvedStoreContext = useMemo(() => {
    if (locationState.route !== 'store') {
      return { storefront: null as Storefront | null, qrCode: null as QrCodeRecord | null };
    }

    // 1. If a specific QR ID is in the URL, strictly require that QR to be active
    if (locationState.qrId) {
      const matchedQr = qrCodes.find((q) => q.qrId === locationState.qrId && q.isActive) || null;
      if (!matchedQr) return { storefront: null, qrCode: null };
      if (
        locationState.storeMerchantId &&
        matchedQr.merchantId !== locationState.storeMerchantId
      ) {
        return { storefront: null, qrCode: null };
      }
      const matchedStore =
        storefronts.find((s) => s.merchantId === matchedQr.merchantId && s.isActive) || null;
      return { storefront: matchedStore, qrCode: matchedStore ? matchedQr : null };
    }

    // 2. If a store merchantId is specified in /store/:merchantId (or download link)
    if (locationState.storeMerchantId) {
      const matchedStore =
        storefronts.find((s) => s.merchantId === locationState.storeMerchantId && s.isActive) ||
        null;
      if (!matchedStore) return { storefront: null, qrCode: null };
      const matchedQr =
        qrCodes.find((q) => q.qrId === matchedStore.activeQrId && q.isActive) ||
        qrCodes.find((q) => q.merchantId === matchedStore.merchantId && q.isActive) ||
        null;
      return { storefront: matchedStore, qrCode: matchedQr };
    }

    // 3. Bare /store without a store ID -> do not silently leak a random store
    return { storefront: null, qrCode: null };
  }, [locationState, storefronts, qrCodes]);

  // Keep page <title> aligned with the active independent store / portal
  useEffect(() => {
    document.title = getRouteTitle(locationState.route, resolvedStoreContext.storefront?.name);
  }, [locationState.route, resolvedStoreContext.storefront?.name]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const refreshPublicData = useCallback(async () => {
    try {
      const data = await fetchPublicStoreData();
      if (data.storefronts.length > 0 && data.videos.length > 0) {
        setStorefronts(data.storefronts);
        setQrCodes(data.qrCodes);
        setVideos(data.videos);
        setIsLiveDb(true);
      } else {
        setStorefronts(INITIAL_STOREFRONTS);
        setQrCodes(INITIAL_QR_CODES);
        setVideos(INITIAL_VIDEOS);
        setIsLiveDb(false);
      }
    } catch {
      setIsLiveDb(false);
    }
  }, []);

  useEffect(() => {
    void refreshPublicData();
  }, [refreshPublicData]);

  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error('Google Sign-In failed:', error);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
  };

  // ---------------------------------------------------------
  // 0. Root Entry Directory (/)
  // ---------------------------------------------------------
  if (locationState.route === 'launcher') {
    return <PortalLauncher storefronts={storefronts} qrCodes={qrCodes} />;
  }

  // ---------------------------------------------------------
  // 1. Per-Store Independent Customer Storefront (/store/:merchantId)
  //    Branded exclusively to that store — zero other stores, zero merchant/admin UI
  // ---------------------------------------------------------
  if (locationState.route === 'store') {
    const { storefront, qrCode } = resolvedStoreContext;
    return (
      <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#111827]">
        <header className="no-print sticky top-0 z-40 h-16 bg-white/95 backdrop-blur border-b border-[#E4E6EA]">
          <div className="max-w-[1200px] h-full mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
            <button
              type="button"
              onClick={() => {
                if (storefront) {
                  navigateToPath(buildStorePath(storefront.merchantId, qrCode?.qrId));
                }
              }}
              className="text-lg font-bold tracking-tight text-[#111827] whitespace-nowrap shrink-0 truncate max-w-[260px] sm:max-w-md"
            >
              {storefront?.name || 'ReelQR 動画ストア'}
            </button>
            <span className="text-xs text-[#6B7280] whitespace-nowrap shrink-0">
              店内QR限定 動画ストア
            </span>
          </div>
        </header>

        <div className="flex-1">
          <CustomerStorefront
            storefront={storefront}
            qrCode={qrCode}
            videos={videos}
            isLiveDb={isLiveDb}
            initialDownloadParams={locationState.dlParams}
            onOrderCreated={() => void refreshPublicData()}
          />
        </div>

        <footer className="no-print border-t border-[#E4E6EA] bg-white py-5 px-4 sm:px-6 lg:px-8">
          <div className="max-w-[1200px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6B7280]">
            <span>© 2026 {storefront?.name || 'ReelQR'} · Powered by ReelQR</span>
            <span>PCI DSS準拠トークン決済対応</span>
          </div>
        </footer>
      </div>
    );
  }

  // ---------------------------------------------------------
  // 2. Standalone Merchant Portal (/merchant)
  // ---------------------------------------------------------
  if (locationState.route === 'merchant') {
    return (
      <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#111827]">
        <header className="no-print sticky top-0 z-40 h-16 bg-white/95 backdrop-blur border-b border-[#E4E6EA]">
          <div className="max-w-[1440px] h-full mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
            <span className="text-lg font-bold tracking-tight text-[#111827] whitespace-nowrap shrink-0">
              ReelQR 取引先ポータル
            </span>

            <div className="flex items-center gap-4 shrink-0">
              {authReady && user && (
                <span className="hidden sm:inline text-xs font-mono text-[#6B7280] truncate max-w-[220px]">
                  {user.email}
                </span>
              )}
              {authReady && user ? (
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="px-4 py-2 text-xs font-semibold text-[#111827] bg-[#F4F5F7] hover:bg-[#E8EAEE] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  ログアウト
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleLogin()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  ログイン
                </button>
              )}
            </div>
          </div>
        </header>

        <div className="flex-1">
          <MerchantPortal
            user={user}
            isAdmin={isAdmin}
            preselectedMerchantId={locationState.merchantId}
            onLogin={handleLogin}
          />
        </div>

        <footer className="no-print border-t border-[#E4E6EA] bg-white py-5 px-4 sm:px-6 lg:px-8">
          <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6B7280]">
            <span>© 2026 ReelQR 取引先管理システム</span>
            <button
              type="button"
              onClick={() => navigateToPath('/')}
              className="text-[#6B7280] hover:text-[#111827] transition-colors whitespace-nowrap"
            >
              ポータル入口へ戻る
            </button>
          </div>
        </footer>
      </div>
    );
  }

  // ---------------------------------------------------------
  // 3. Standalone Admin Console (/admin)
  // ---------------------------------------------------------
  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#111827]">
      <header className="no-print sticky top-0 z-40 h-16 bg-white/95 backdrop-blur border-b border-[#E4E6EA]">
        <div className="max-w-[1440px] h-full mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-[#111827] whitespace-nowrap shrink-0">
            ReelQR 管理者コンソール
          </span>

          <div className="flex items-center gap-4 shrink-0">
            {authReady && user && (
              <span className="hidden sm:inline text-xs font-mono text-[#6B7280] truncate max-w-[220px]">
                {user.email}
              </span>
            )}
            {authReady && user ? (
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="px-4 py-2 text-xs font-semibold text-[#111827] bg-[#F4F5F7] hover:bg-[#E8EAEE] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                ログアウト
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleLogin()}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                ログイン
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="flex-1">
        <AdminConsole
          user={user}
          isAdmin={isAdmin}
          onLogin={handleLogin}
          onDataChanged={() => void refreshPublicData()}
          onPreviewMerchant={(merchantId) => {
            navigateToPath(`/merchant?merchantId=${encodeURIComponent(merchantId)}`);
          }}
          onOpenStorefrontQr={(merchantId, qrId) => {
            navigateToPath(buildStorePath(merchantId, qrId));
          }}
        />
      </div>

      <footer className="no-print border-t border-[#E4E6EA] bg-white py-5 px-4 sm:px-6 lg:px-8">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6B7280]">
          <span>© 2026 ReelQR 運営管理コンソール</span>
          <button
            type="button"
            onClick={() => navigateToPath('/')}
            className="text-[#6B7280] hover:text-[#111827] transition-colors whitespace-nowrap"
          >
            ポータル入口へ戻る
          </button>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ReelQrApp />
    </ErrorBoundary>
  );
}
