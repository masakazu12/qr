import { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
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
  Download,
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  LogIn,
  Search,
  Settings,
  Wallet,
} from 'lucide-react';
import {
  AccessLog,
  DownloadLog,
  Merchant,
  OrderRecord,
  SettlementRecord,
} from '../types/models';
import {
  exportMerchantOrdersCsv,
  formatJapaneseDate,
  formatYen,
  getPaymentMethodLabel,
  getPayoutDueDate,
  getTodayStrings,
} from '../lib/finance';
import {
  fetchMerchantDashboardData,
  fetchMerchantOwnedList,
} from '../lib/firestoreApi';

interface MerchantPortalProps {
  user: User | null;
  isAdmin: boolean;
  preselectedMerchantId?: string | null;
  onLogin: () => Promise<void>;
}

type MerchantTab = 'dashboard' | 'orders' | 'payouts' | 'settings';

export function MerchantPortal({
  user,
  isAdmin,
  preselectedMerchantId,
  onLogin,
}: MerchantPortalProps) {
  const [activeTab, setActiveTab] = useState<MerchantTab>('dashboard');
  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [selectedMerchantId, setSelectedMerchantId] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const [accessLogs, setAccessLogs] = useState<AccessLog[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [downloadLogs, setDownloadLogs] = useState<DownloadLog[]>([]);
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);

  const [chartGranularity, setChartGranularity] = useState<'daily' | 'monthly'>('daily');
  const [orderSearch, setOrderSearch] = useState('');
  const [resetNotice, setResetNotice] = useState('');

  useEffect(() => {
    if (!user || !user.email) return;
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const list = await fetchMerchantOwnedList(user.email!, isAdmin);
        if (!cancelled) {
          setMerchants(list);
          if (preselectedMerchantId && list.some((m) => m.merchantId === preselectedMerchantId)) {
            setSelectedMerchantId(preselectedMerchantId);
          } else if (list.length > 0) {
            setSelectedMerchantId((prev) =>
              prev && list.some((m) => m.merchantId === prev) ? prev : list[0].merchantId,
            );
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, isAdmin, preselectedMerchantId]);

  const activeMerchant = useMemo(
    () => merchants.find((m) => m.merchantId === selectedMerchantId) || null,
    [merchants, selectedMerchantId],
  );

  useEffect(() => {
    if (!activeMerchant || !user?.email) return;
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const data = await fetchMerchantDashboardData(
          activeMerchant.merchantId,
          activeMerchant.ownerEmail,
          isAdmin,
        );
        if (!cancelled) {
          setAccessLogs(data.accessLogs);
          setOrders(data.orders);
          setDownloadLogs(data.downloadLogs);
          setSettlements(data.settlements);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeMerchant, user, isAdmin]);

  const currentMonth = getTodayStrings().monthStr;

  const monthlyStats = useMemo(() => {
    const monthAccess = accessLogs.filter((a) => a.monthStr === currentMonth).length;
    const monthOrders = orders.filter((o) => o.monthStr === currentMonth && o.status === 'paid');
    const monthDownloads =
      monthOrders.reduce((s, o) => s + o.downloadCount, 0) ||
      downloadLogs.filter((d) => d.monthStr === currentMonth).length;
    const monthGross = monthOrders.reduce((s, o) => s + o.amount, 0);
    const monthPayout = monthOrders.reduce((s, o) => s + o.merchantPayout, 0);
    const monthFees = monthGross - monthPayout;

    return {
      monthAccess,
      monthDownloads,
      monthGross,
      monthPayout,
      monthFees,
      orderCount: monthOrders.length,
      nextPayoutDate: getPayoutDueDate(currentMonth),
    };
  }, [accessLogs, orders, downloadLogs, currentMonth]);

  const chartData = useMemo(() => {
    const map = new Map<string, { label: string; access: number; sales: number; downloads: number }>();

    const keyFor = (dateStr: string, monthStr: string) =>
      chartGranularity === 'daily' ? dateStr.slice(5) : monthStr;

    for (const a of accessLogs) {
      if (chartGranularity === 'daily' && a.monthStr !== currentMonth) continue;
      const k = keyFor(a.dateStr, a.monthStr);
      const cur = map.get(k) || { label: k, access: 0, sales: 0, downloads: 0 };
      cur.access += 1;
      map.set(k, cur);
    }

    for (const o of orders) {
      if (o.status !== 'paid') continue;
      if (chartGranularity === 'daily' && o.monthStr !== currentMonth) continue;
      const k = keyFor(o.dateStr, o.monthStr);
      const cur = map.get(k) || { label: k, access: 0, sales: 0, downloads: 0 };
      cur.sales += o.amount;
      cur.downloads += o.downloadCount;
      map.set(k, cur);
    }

    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [accessLogs, orders, chartGranularity, currentMonth]);

  const videoRanking = useMemo(() => {
    const map = new Map<
      string,
      { videoId: string; title: string; salesCount: number; downloads: number; gross: number; payout: number }
    >();
    for (const o of orders) {
      if (o.status !== 'paid') continue;
      const cur = map.get(o.videoId) || {
        videoId: o.videoId,
        title: o.videoTitle,
        salesCount: 0,
        downloads: 0,
        gross: 0,
        payout: 0,
      };
      cur.salesCount += 1;
      cur.downloads += o.downloadCount;
      cur.gross += o.amount;
      cur.payout += o.merchantPayout;
      map.set(o.videoId, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.gross - a.gross);
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.orderId.toLowerCase().includes(q) ||
        o.videoTitle.toLowerCase().includes(q) ||
        o.dateStr.includes(q),
    );
  }, [orders, orderSearch]);

  // M-1: Login Gate
  if (!user) {
    return (
      <div className="max-w-md mx-auto my-16 px-4">
        <div className="bg-white border border-[#E4E6EA] rounded-xl p-8">
          <div className="w-10 h-10 rounded-lg bg-[#1E3A8A]/10 text-[#1E3A8A] flex items-center justify-center">
            <Building2 className="w-5 h-5" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-[#111827]">取引先専用 管理画面ログイン</h1>
          <p className="mt-2 text-sm text-[#525B6B] leading-relaxed">
            24時間365日、店舗QRのアクセス数・動画DL数・売上・次回入金予定をご確認いただけます。管理者より登録されたGoogleアカウントでログインしてください。
          </p>
          <button
            type="button"
            onClick={() => void onLogin()}
            className="mt-6 w-full h-11 px-4 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors"
          >
            <LogIn className="w-4 h-4" />
            <span>Googleアカウントでログイン</span>
          </button>
          <p className="mt-4 text-xs text-[#6B7280] leading-relaxed">
            ※ 取引先画面は閲覧専用です。お客様の個人情報（メールアドレス・カード情報等）は一切表示されません。
          </p>
        </div>
      </div>
    );
  }

  if (!loading && merchants.length === 0) {
    return (
      <div className="max-w-lg mx-auto my-16 px-4">
        <div className="bg-white border border-[#E4E6EA] rounded-xl p-8">
          <h1 className="text-lg font-bold text-[#111827]">紐づく取引先アカウントが見つかりません</h1>
          <p className="mt-2 text-sm text-[#525B6B] leading-relaxed">
            現在ログイン中のアカウント（<span className="font-mono">{user.email}</span>）に割り当てられた店舗データがありません。管理者画面から取引先を登録するか、初期データを投入してください。
          </p>
        </div>
      </div>
    );
  }

  const navItems: { id: MerchantTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'dashboard', label: 'ダッシュボード', icon: LayoutDashboard },
    { id: 'orders', label: '売上・DL明細', icon: FileSpreadsheet },
    { id: 'payouts', label: '入金予定・履歴', icon: Wallet },
    { id: 'settings', label: '設定・口座情報', icon: Settings },
  ];

  const currentTabLabel = navItems.find((i) => i.id === activeTab)?.label || '';

  return (
    <div className="max-w-[1440px] mx-auto flex flex-col lg:flex-row min-h-[calc(100vh-65px)]">
      {/* Sidebar Navigation (3_saas_dashboard.md: 248px flat border) */}
      <aside className="w-full lg:w-[248px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-[#E4E6EA] p-4 flex flex-col">
        <div className="pb-4 border-b border-[#E4E6EA]">
          <p className="text-xs text-[#6B7280]">取引先ポータル（閲覧専用）</p>
          {merchants.length > 1 ? (
            <select
              aria-label="表示店舗を選択"
              value={selectedMerchantId}
              onChange={(e) => setSelectedMerchantId(e.target.value)}
              className="mt-2 w-full h-9 px-2.5 bg-[#F8F9FA] border border-[#D1D5DB] rounded-lg text-sm font-semibold text-[#111827]"
            >
              {merchants.map((m) => (
                <option key={m.merchantId} value={m.merchantId}>
                  {m.name}
                </option>
              ))}
            </select>
          ) : (
            <p className="mt-1 text-sm font-bold text-[#111827] truncate">
              {activeMerchant?.name || '読み込み中...'}
            </p>
          )}
          {activeMerchant && (
            <p className="mt-1 text-xs font-mono text-[#6B7280]">
              ID: {activeMerchant.loginId} · 手数料 {activeMerchant.feeRate}%
            </p>
          )}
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
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 p-5 sm:p-8 min-w-0">
        {/* Contextual Breadcrumb Header + Primary Action */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E4E6EA]">
          <div>
            <p className="text-xs text-[#6B7280]">
              取引先画面 / {activeMerchant?.name || '—'} / {currentTabLabel}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-[#111827]">{currentTabLabel}</h1>
          </div>
          {activeMerchant && (
            <button
              type="button"
              onClick={() => exportMerchantOrdersCsv(activeMerchant.name, orders)}
              className="h-10 px-4 inline-flex items-center gap-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <Download className="w-4 h-4" />
              <span>売上明細CSVを出力</span>
            </button>
          )}
        </div>

        {/* ========================================================= */}
        {/* TAB 1: DASHBOARD (M-2, M-3, M-4, M-5)                     */}
        {/* ========================================================= */}
        {activeTab === 'dashboard' && (
          <div className="mt-6 space-y-8">
            {/* 4-Column Flat KPI Strip matching Section 9 spec */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white border border-[#E4E6EA] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#E4E6EA]">
              <div className="p-5">
                <p className="text-xs text-[#525B6B]">今月のアクセス ({currentMonth})</p>
                <p className="mt-2 text-3xl font-bold font-mono tabular-nums text-[#111827]">
                  {monthlyStats.monthAccess.toLocaleString()}
                </p>
                <p className="mt-1 text-xs text-[#6B7280]">QRコード経由の閲覧数</p>
              </div>
              <div className="p-5">
                <p className="text-xs text-[#525B6B]">今月のDL数</p>
                <p className="mt-2 text-3xl font-bold font-mono tabular-nums text-[#111827]">
                  {monthlyStats.monthDownloads.toLocaleString()}
                </p>
                <p className="mt-1 text-xs text-[#6B7280]">購入完了 {monthlyStats.orderCount}件</p>
              </div>
              <div className="p-5">
                <p className="text-xs text-[#525B6B]">今月の売上</p>
                <p className="mt-2 text-3xl font-bold font-mono tabular-nums text-[#111827]">
                  {formatYen(monthlyStats.monthGross)}
                </p>
                <p className="mt-1 text-xs text-[#6B7280]">
                  手数料計 {formatYen(monthlyStats.monthFees)}
                </p>
              </div>
              <div className="p-5">
                <p className="text-xs text-[#525B6B]">受取予定額</p>
                <p className="mt-2 text-3xl font-bold font-mono tabular-nums text-[#1E3A8A]">
                  {formatYen(monthlyStats.monthPayout)}
                </p>
                <p className="mt-1 text-xs text-[#6B7280] font-mono tabular-nums">
                  次回入金予定日: {formatJapaneseDate(monthlyStats.nextPayoutDate)}
                </p>
              </div>
            </div>

            {/* Interactive Daily / Monthly Trend Chart */}
            <section className="bg-white border border-[#E4E6EA] rounded-xl p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[#111827]">
                    売上・QRアクセス推移
                  </h2>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    QR読み取りによるアクセス数と販売金額の推移
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-[#F1F3F6] rounded-lg self-start">
                  <button
                    type="button"
                    onClick={() => setChartGranularity('daily')}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      chartGranularity === 'daily'
                        ? 'bg-white text-[#111827] shadow-xs'
                        : 'text-[#525B6B] hover:text-[#111827]'
                    }`}
                  >
                    日別 ({currentMonth})
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartGranularity('monthly')}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      chartGranularity === 'monthly'
                        ? 'bg-white text-[#111827] shadow-xs'
                        : 'text-[#525B6B] hover:text-[#111827]'
                    }`}
                  >
                    月別
                  </button>
                </div>
              </div>

              <div className="mt-6 h-72 w-full">
                {chartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-[#6B7280]">
                    対象期間のデータがまだありません。
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#ECEEF2" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#6B7280' }} />
                      <YAxis
                        yAxisId="sales"
                        tick={{ fontSize: 12, fill: '#6B7280' }}
                        tickFormatter={(v: number) => `¥${v.toLocaleString()}`}
                      />
                      <YAxis
                        yAxisId="access"
                        orientation="right"
                        tick={{ fontSize: 12, fill: '#6B7280' }}
                      />
                      <Tooltip
                        formatter={(value, name) => [
                          name === 'sales'
                            ? formatYen(Number(value ?? 0))
                            : `${Number(value ?? 0)}件`,
                          name === 'sales' ? '売上金額' : 'QRアクセス',
                        ]}
                      />
                      <Bar
                        yAxisId="sales"
                        dataKey="sales"
                        name="sales"
                        fill="#1E3A8A"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={36}
                      />
                      <Bar
                        yAxisId="access"
                        dataKey="access"
                        name="access"
                        fill="#94A3B8"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={24}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </section>

            {/* Video-by-Video Download & Sales Ranking */}
            <section className="bg-white border border-[#E4E6EA] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#E4E6EA]">
                <h2 className="text-base font-semibold text-[#111827]">動画別 販売・DLランキング</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E4E6EA] bg-[#F8F9FA] text-xs text-[#525B6B]">
                      <th className="py-3 px-6 text-left font-medium">動画タイトル</th>
                      <th className="py-3 px-4 text-right font-medium">販売件数</th>
                      <th className="py-3 px-4 text-right font-medium">DL回数</th>
                      <th className="py-3 px-4 text-right font-medium">売上合計</th>
                      <th className="py-3 px-6 text-right font-medium">取引先受取額</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F1F4]">
                    {videoRanking.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-sm text-[#6B7280]">
                          販売実績はまだありません。
                        </td>
                      </tr>
                    ) : (
                      videoRanking.map((row) => (
                        <tr key={row.videoId} className="hover:bg-[#FAFAFA]">
                          <td className="py-3.5 px-6 font-medium text-[#111827]">{row.title}</td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#374151]">
                            {row.salesCount}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#374151]">
                            {row.downloads}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#111827]">
                            {formatYen(row.gross)}
                          </td>
                          <td className="py-3.5 px-6 text-right font-mono tabular-nums font-semibold text-[#1E3A8A]">
                            {formatYen(row.payout)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB 2: SALES & DOWNLOAD LEDGER (M-3, M-4, M-6 — ZERO PII) */}
        {/* ========================================================= */}
        {activeTab === 'orders' && (
          <div className="mt-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="注文ID・動画タイトル・日付で検索"
                  className="w-full h-10 pl-9 pr-3 bg-white border border-[#D1D5DB] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/25 focus:border-[#1E3A8A]"
                />
              </div>
              <p className="text-xs text-[#6B7280]">
                ※ お客様の個人情報（メール・カード情報）は非表示です
              </p>
            </div>

            <div className="bg-white border border-[#E4E6EA] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E4E6EA] bg-[#F8F9FA] text-xs text-[#525B6B]">
                      <th className="py-3 px-5 text-left font-medium">注文ID</th>
                      <th className="py-3 px-4 text-left font-medium">購入日</th>
                      <th className="py-3 px-4 text-left font-medium">動画タイトル</th>
                      <th className="py-3 px-4 text-left font-medium">決済手段</th>
                      <th className="py-3 px-4 text-left font-medium">状態</th>
                      <th className="py-3 px-4 text-right font-medium">売上</th>
                      <th className="py-3 px-4 text-right font-medium">手数料計</th>
                      <th className="py-3 px-4 text-right font-medium">受取額</th>
                      <th className="py-3 px-5 text-right font-medium">DL数</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F1F4]">
                    {filteredOrders.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-10 text-center text-sm text-[#6B7280]">
                          該当する売上明細がありません。
                        </td>
                      </tr>
                    ) : (
                      filteredOrders.map((o) => (
                        <tr key={o.orderId} className="hover:bg-[#FAFAFA]">
                          <td className="py-3 px-5 font-mono text-xs text-[#374151] whitespace-nowrap">
                            {o.orderId}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#525B6B] whitespace-nowrap">
                            {o.dateStr}
                          </td>
                          <td className="py-3 px-4 text-[#111827] max-w-xs truncate">
                            {o.videoTitle}
                          </td>
                          <td className="py-3 px-4 text-xs text-[#525B6B] whitespace-nowrap">
                            {getPaymentMethodLabel(o.paymentMethod)}
                          </td>
                          <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                            <span
                              className={
                                o.status === 'paid' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                              }
                            >
                              {o.status === 'paid' ? '決済完了' : '返金済'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827]">
                            {formatYen(o.amount)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#6B7280]">
                            {formatYen(o.paymentFee + o.platformFee)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#1E3A8A]">
                            {o.status === 'paid' ? formatYen(o.merchantPayout) : '¥0'}
                          </td>
                          <td className="py-3 px-5 text-right font-mono tabular-nums text-[#374151]">
                            {o.downloadCount} / {o.maxDownloads}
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
        {/* TAB 3: PAYOUT SCHEDULE & HISTORY (M-5)                    */}
        {/* ========================================================= */}
        {activeTab === 'payouts' && activeMerchant && (
          <div className="mt-6 space-y-6">
            <div className="bg-white border border-[#E4E6EA] rounded-xl p-6">
              <h2 className="text-sm font-semibold text-[#111827]">精算ルール（月末締め・翌月末払い）</h2>
              <p className="mt-1 text-xs text-[#525B6B]">
                お客様の支払額から決済サービス手数料（{activeMerchant.paymentFeeRate}%）および管理者フィー（{activeMerchant.feeRate}%）を差し引いた金額が貴社へ振り込まれます。返金が発生した場合は精算額から控除されます。
              </p>
            </div>

            <div className="bg-white border border-[#E4E6EA] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E4E6EA] bg-[#F8F9FA] text-xs text-[#525B6B]">
                      <th className="py-3 px-5 text-left font-medium">対象月</th>
                      <th className="py-3 px-4 text-right font-medium">件数 / 返金</th>
                      <th className="py-3 px-4 text-right font-medium">売上合計</th>
                      <th className="py-3 px-4 text-right font-medium">決済手数料</th>
                      <th className="py-3 px-4 text-right font-medium">管理者フィー</th>
                      <th className="py-3 px-4 text-right font-medium">受取金額</th>
                      <th className="py-3 px-4 text-left font-medium">入金予定日</th>
                      <th className="py-3 px-5 text-left font-medium">ステータス</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F1F4]">
                    {settlements.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-10 text-center text-sm text-[#6B7280]">
                          精算履歴はまだありません。
                        </td>
                      </tr>
                    ) : (
                      settlements.map((s) => (
                        <tr key={s.settlementId} className="hover:bg-[#FAFAFA]">
                          <td className="py-3.5 px-5 font-mono tabular-nums font-semibold text-[#111827]">
                            {s.periodMonth}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-[#525B6B]">
                            {s.orderCount}件 / {s.refundCount}件
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#111827]">
                            {formatYen(s.grossSales)}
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
                          <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-[#374151]">
                            {formatJapaneseDate(s.payoutDueDate)}
                          </td>
                          <td className="py-3.5 px-5 text-xs font-semibold">
                            <span
                              className={
                                s.status === 'paid' ? 'text-[#15803D]' : 'text-[#B45309]'
                              }
                            >
                              {s.status === 'paid' ? '振込済' : '入金予定'}
                            </span>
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
        {/* TAB 4: SETTINGS & CREDENTIAL RESET (M-7)                  */}
        {/* ========================================================= */}
        {activeTab === 'settings' && activeMerchant && (
          <div className="mt-6 max-w-2xl space-y-6">
            <div className="bg-white border border-[#E4E6EA] rounded-xl p-6">
              <h2 className="text-base font-semibold text-[#111827]">ご契約・登録口座情報</h2>
              <p className="mt-1 text-xs text-[#6B7280]">
                口座情報や手数料率の変更が必要な場合は、運営管理者までご連絡ください。
              </p>
              <dl className="mt-5 divide-y divide-[#F0F1F4] text-sm">
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#525B6B]">取引先名</dt>
                  <dd className="font-medium text-[#111827]">{activeMerchant.name}</dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#525B6B]">専用ログインID</dt>
                  <dd className="font-mono text-[#111827]">{activeMerchant.loginId}</dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#525B6B]">ログイン認証メール</dt>
                  <dd className="font-mono text-[#111827]">{activeMerchant.ownerEmail}</dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#525B6B]">契約手数料率</dt>
                  <dd className="font-mono tabular-nums text-[#111827]">
                    管理者フィー {activeMerchant.feeRate}% / 決済手数料 {activeMerchant.paymentFeeRate}%
                  </dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#525B6B]">振込先金融機関</dt>
                  <dd className="text-[#111827]">
                    {activeMerchant.bankName} {activeMerchant.bankBranch}（{activeMerchant.accountType}）
                  </dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#525B6B]">口座番号（下3桁のみ表示）</dt>
                  <dd className="font-mono tabular-nums text-[#111827]">
                    ****{activeMerchant.accountNumber.slice(-3)}
                  </dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#525B6B]">口座名義</dt>
                  <dd className="text-[#111827]">{activeMerchant.accountHolder}</dd>
                </div>
              </dl>
            </div>

            <div className="bg-white border border-[#E4E6EA] rounded-xl p-6">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#1E3A8A]" />
                <h2 className="text-base font-semibold text-[#111827]">パスワード・ログイン情報の再設定</h2>
              </div>
              <p className="mt-2 text-xs text-[#525B6B] leading-relaxed">
                Googleアカウント認証を利用しています。認証情報の再設定やアカウント変更申請を行う場合は、下のボタンから案内メール（または再設定手続き）を実行できます。
              </p>
              <button
                type="button"
                onClick={() =>
                  setResetNotice(
                    `${activeMerchant.ownerEmail} 宛のログイン再設定ガイドを発行しました。Googleアカウントのセキュリティ設定からパスワード変更を行えます。`,
                  )
                }
                className="mt-4 px-4 py-2 text-xs font-semibold text-[#111827] bg-[#F4F5F7] hover:bg-[#E8EAEE] rounded-lg transition-colors"
              >
                認証情報の再設定手続きを開始
              </button>
              {resetNotice && <p className="mt-3 text-xs text-[#15803D]">{resetNotice}</p>}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
