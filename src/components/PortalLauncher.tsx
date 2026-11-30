import { useState } from 'react';
import { ArrowRight, Building2, Check, Copy, QrCode, ShieldCheck } from 'lucide-react';
import { QrCodeRecord, Storefront } from '../types/models';
import {
  buildAdminConsoleUrl,
  buildMerchantPortalUrl,
  buildStorePath,
  buildStoreUrl,
  navigateToPath,
} from '../lib/routes';

interface PortalLauncherProps {
  storefronts: Storefront[];
  qrCodes: QrCodeRecord[];
}

export function PortalLauncher({ storefronts, qrCodes }: PortalLauncherProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const managementPortals = [
    {
      id: 'merchant',
      kicker: '取引先店舗向け · 閲覧専用',
      title: '取引先 管理画面',
      description:
        '導入店舗・企業様が24時間365日ログインできる専用ポータルです。QRアクセス数・DL数・売上推移・入金予定・Excel用CSV明細を確認できます。',
      pathLabel: '/merchant',
      fullUrl: buildMerchantPortalUrl(),
      targetPath: '/merchant',
      cta: '取引先画面を開く',
      icon: Building2,
    },
    {
      id: 'admin',
      kicker: '運営会社向け · 全体管理',
      title: '管理者 コンソール',
      description:
        '取引先の登録・手数料率設定・印刷用QRコード発行・動画管理・全売上管理・月次精算と銀行振込CSV出力・返金処理・操作履歴を一元管理します。',
      pathLabel: '/admin',
      fullUrl: buildAdminConsoleUrl(),
      targetPath: '/admin',
      cta: '管理者画面を開く',
      icon: ShieldCheck,
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#111827]">
      <header className="h-16 bg-white border-b border-[#E4E6EA]">
        <div className="max-w-[1200px] h-full mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-[#111827] whitespace-nowrap shrink-0">
            ReelQR
          </span>
          <span className="text-xs text-[#6B7280] whitespace-nowrap">
            動画QR販売システム · 独立ポータル入口
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-14 space-y-12">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-[#1E3A8A]">店舗別独立ストア ＆ 管理ポータル</p>
          <h1 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-[#111827]">
            利用する画面を選択してください
          </h1>
          <p className="mt-3 text-base text-[#525B6B] leading-relaxed">
            来店客向けサイトは各店舗ごとに独立した専用URL（<span className="font-mono text-sm text-[#111827]">/store/店舗ID</span>）で完全に分離されています。店内QRを読み取ったお客様には、その店舗専用のページのみが表示されます。
          </p>
        </div>

        {/* Section 1: Independent Per-Store Customer Sites */}
        <section>
          <div className="flex items-baseline justify-between gap-4 pb-4 border-b border-[#E4E6EA]">
            <div>
              <h2 className="text-lg font-bold text-[#111827]">店舗別 来店客購入サイト（会員登録不要）</h2>
              <p className="mt-1 text-xs text-[#525B6B]">
                各店舗のQRコードから直接アクセスされる独立ストアです。他店舗の情報は一切表示されません。
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#6B7280] whitespace-nowrap">
              {storefronts.length} 店舗稼働中
            </span>
          </div>

          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {storefronts.map((store) => {
              const storeQr =
                qrCodes.find((q) => q.merchantId === store.merchantId && q.isActive) ||
                qrCodes.find((q) => q.qrId === store.activeQrId);
              const qrId = storeQr?.qrId || store.activeQrId;
              const targetPath = buildStorePath(store.merchantId, qrId);
              const fullUrl = buildStoreUrl(store.merchantId, qrId);
              const copyKey = `store-${store.merchantId}`;

              return (
                <div
                  key={store.merchantId}
                  className="bg-white border border-[#E4E6EA] rounded-xl p-6 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <div className="w-9 h-9 rounded-lg bg-[#1E3A8A]/[0.08] text-[#1E3A8A] flex items-center justify-center shrink-0">
                        <QrCode className="w-4 h-4" />
                      </div>
                      <span className="text-xs font-mono text-[#6B7280]">{store.merchantId}</span>
                    </div>
                    <h3 className="mt-4 text-lg font-bold text-[#111827]">{store.name}</h3>
                    <p className="mt-1 text-xs text-[#6B7280]">{store.location}</p>
                    <p className="mt-2.5 text-sm text-[#525B6B] leading-relaxed line-clamp-2">
                      {store.description}
                    </p>
                  </div>

                  <div className="mt-6 pt-4 border-t border-[#F0F1F4]">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-[#374151] truncate">
                        /store/{store.merchantId}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(copyKey, fullUrl)}
                        className="inline-flex items-center gap-1 text-[#525B6B] hover:text-[#111827] whitespace-nowrap shrink-0"
                      >
                        {copiedId === copyKey ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#15803D]" />
                            <span className="text-[#15803D]">コピー済</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>URLコピー</span>
                          </>
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigateToPath(targetPath)}
                      className="mt-3.5 w-full h-10 px-4 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap"
                    >
                      <span>この店舗サイトを開く</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Section 2: Merchant & Admin Portals */}
        <section>
          <div className="pb-4 border-b border-[#E4E6EA]">
            <h2 className="text-lg font-bold text-[#111827]">取引先・運営管理者向け 管理画面</h2>
            <p className="mt-1 text-xs text-[#525B6B]">
              取引先ポータルと運営管理者コンソールはそれぞれ独立した認証・画面構成です。
            </p>
          </div>

          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            {managementPortals.map((portal) => {
              const Icon = portal.icon;
              return (
                <div
                  key={portal.id}
                  className="bg-white border border-[#E4E6EA] rounded-xl p-6 sm:p-7 flex flex-col justify-between"
                >
                  <div>
                    <div className="w-10 h-10 rounded-lg bg-[#1E3A8A]/[0.08] text-[#1E3A8A] flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <p className="mt-4 text-xs text-[#6B7280]">{portal.kicker}</p>
                    <h3 className="mt-1 text-xl font-bold text-[#111827]">{portal.title}</h3>
                    <p className="mt-2.5 text-sm text-[#525B6B] leading-relaxed">
                      {portal.description}
                    </p>
                  </div>

                  <div className="mt-6 pt-4 border-t border-[#F0F1F4]">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-[#374151]">{portal.pathLabel}</span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(portal.id, portal.fullUrl)}
                        className="inline-flex items-center gap-1 text-[#525B6B] hover:text-[#111827] whitespace-nowrap shrink-0"
                      >
                        {copiedId === portal.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#15803D]" />
                            <span className="text-[#15803D]">コピー済</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>URLコピー</span>
                          </>
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigateToPath(portal.targetPath)}
                      className="mt-3.5 w-full h-10 px-4 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap"
                    >
                      <span>{portal.cta}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E4E6EA] bg-white py-5 px-4 sm:px-6 lg:px-8">
        <div className="max-w-[1200px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6B7280]">
          <span>© 2026 ReelQR 動画QR販売システム</span>
          <span>PCI DSS準拠トークン決済対応 · 24時間365日稼働</span>
        </div>
      </footer>
    </div>
  );
}
