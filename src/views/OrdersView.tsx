import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, MessageCircle, Printer, Search, Trash2 } from 'lucide-react';
import type { BonusType, Currency, Order } from '../types';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  buildOrderWhatsAppText,
  calcOrderMath,
  formatDualCurrency,
  formatMoney,
  getLocalToday,
  getWhatsAppUrl,
  makeId,
  matchesSmartSearch,
  offsetLocalDays,
  sumOrdersByCurrency,
} from '../lib/utils';
import { exportToExcel } from '../lib/excelAndPdf';
import { PrintPreviewModal } from '../components/ui/PrintPreviewModal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';

export const OrdersView: React.FC = () => {
  const { data, upsertOrder, deleteOrder, showToast } = useWorkspace();
  const isEn = data.settings.lang === 'en';
  const loc = data.settings.numLocale || 'en-US';
  const today = getLocalToday();

  // Bonus Calculator (FIX: reactive dual-currency switching!)
  const [cQty, setCQty] = useState('10');
  const [cBonus, setCBonus] = useState(String(data.settings.defaultBonus ?? 2));
  const [cBonusType, setCBonusType] = useState<BonusType>('units');
  const [cPrice, setCPrice] = useState('15000');
  const [cCurrency, setCCurrency] = useState<Currency>(data.settings.currency || 'IQD');
  const [cDisc, setCDisc] = useState(String(data.settings.defaultDisc ?? 0));

  // New Order Form (FIX: saves currency explicitly!)
  const [oPharmacy, setOPharmacy] = useState('');
  const [oProduct, setOProduct] = useState(data.products[0]?.name || '');
  const [oDue, setODue] = useState(offsetLocalDays(14));
  const [oQty, setOQty] = useState('10');
  const [oBonus, setOBonus] = useState(String(data.settings.defaultBonus ?? 2));
  const [oBonusType, setOBonusType] = useState<BonusType>('units');
  const [oPrice, setOPrice] = useState('15000');
  const [oCurrency, setOCurrency] = useState<Currency>(data.settings.currency || 'IQD');
  const [oDisc, setODisc] = useState(String(data.settings.defaultDisc ?? 0));

  const [printOpen, setPrintOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Order | null>(null);
  const [orderSearch, setOrderSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'overdue' | 'paid'>('all');

  const calc = useMemo(
    () =>
      calcOrderMath({
        qty: Number(cQty || 0),
        bonus: Number(cBonus || 0),
        bonusType: cBonusType,
        price: Number(cPrice || 0),
        disc: Number(cDisc || 0),
      }),
    [cQty, cBonus, cBonusType, cPrice, cDisc]
  );

  const paidTotals = useMemo(
    () => sumOrdersByCurrency(data.orders.filter((o) => o.status === 'مدفوعة')),
    [data.orders]
  );
  const unpaidTotals = useMemo(
    () => sumOrdersByCurrency(data.orders.filter((o) => o.status !== 'مدفوعة')),
    [data.orders]
  );

  const getDueDeltaDays = (dueStr: string): number => {
    const t0 = new Date(`${today}T00:00:00`).getTime();
    const t1 = new Date(`${dueStr}T00:00:00`).getTime();
    if (Number.isNaN(t1)) return 9999;
    return Math.round((t1 - t0) / 86400000);
  };

  const pharmacyDebts = useMemo(() => {
    const map = new Map<string, { pharmacy: string; count: number; IQD: number; USD: number; overdueCount: number }>();
    data.orders.forEach((o) => {
      if (o.status === 'مدفوعة') return;
      const key = o.pharmacy.trim();
      const entry = map.get(key) || { pharmacy: key, count: 0, IQD: 0, USD: 0, overdueCount: 0 };
      const m = calcOrderMath(o);
      entry.count += 1;
      if (o.currency === 'USD') entry.USD += m.total;
      else entry.IQD += m.total;
      if (getDueDeltaDays(o.due) < 0) entry.overdueCount += 1;
      map.set(key, entry);
    });
    return Array.from(map.values()).sort(
      (a, b) => b.overdueCount - a.overdueCount || b.IQD + b.USD * 1500 - (a.IQD + a.USD * 1500)
    );
  }, [data.orders, today]);

  const filteredOrders = useMemo(() => {
    return data.orders.filter((o) => {
      const isPaid = o.status === 'مدفوعة';
      if (statusFilter === 'paid' && !isPaid) return false;
      if (statusFilter === 'pending' && isPaid) return false;
      if (statusFilter === 'overdue' && (isPaid || getDueDeltaDays(o.due) >= 0)) return false;
      if (!orderSearch.trim()) return true;
      return matchesSmartSearch([o.pharmacy, o.product, o.notes, o.due, o.status], orderSearch);
    });
  }, [data.orders, statusFilter, orderSearch, today]);

  const calcQuoteText = useMemo(
    () =>
      buildOrderWhatsAppText(
        {
          id: 'quote',
          pharmacy: isEn ? 'Quote Estimate' : 'عرض سعر مبدئي',
          product: oProduct || data.products[0]?.name || '',
          qty: Math.max(0, Number(cQty || 0)),
          bonus: Math.max(0, Number(cBonus || 0)),
          bonusType: cBonusType,
          price: Math.max(0, Number(cPrice || 0)),
          currency: cCurrency,
          disc: Math.min(90, Math.max(0, Number(cDisc || 0))),
          due: today,
          status: 'آجل',
        },
        loc
      ),
    [oProduct, data.products, cQty, cBonus, cBonusType, cPrice, cCurrency, cDisc, today, loc, isEn]
  );

  const handleSaveOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!oPharmacy.trim()) return;
    const newOrder: Order = {
      id: makeId('ord'),
      pharmacy: oPharmacy.trim(),
      product: oProduct || data.products[0]?.name || '',
      qty: Math.max(1, Number(oQty || 1)),
      bonus: Math.max(0, Number(oBonus || 0)),
      bonusType: oBonusType,
      price: Math.max(0, Number(oPrice || 0)),
      currency: oCurrency,
      disc: Math.min(90, Math.max(0, Number(oDisc || 0))),
      due: oDue || offsetLocalDays(14),
      status: 'آجل',
    };
    upsertOrder(newOrder);
    setOPharmacy('');
    showToast(isEn ? 'Order saved.' : 'تم حفظ الطلبية بنجاح.');
  };

  return (
    <div className="space-y-5">
      {/* Instant Bonus & Discount Calculator */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isEn ? 'Bonus & Discount Calculator' : 'حاسبة البونص والخصم الفورية'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isEn
                ? 'Live unit cost and bonus percentage in IQD or USD.'
                : 'تحسب الإجمالي وصافي سعر العلبة ونسبة البونص الفعلية بالدينار أو الدولار.'}
            </p>
          </div>
          <a
            href={getWhatsAppUrl(calcQuoteText, data.settings.supervisorWa)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
          >
            <MessageCircle className="w-4 h-4" />
            <span>{isEn ? 'Share quote' : 'مشاركة الحساب'}</span>
          </a>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {isEn ? 'Quantity' : 'الكمية (علبة)'}
            </label>
            <input
              type="number"
              min={1}
              value={cQty}
              onChange={(e) => setCQty(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {isEn ? 'Bonus' : 'البونص'}
            </label>
            <div className="flex rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
              <input
                type="number"
                min={0}
                step="0.5"
                value={cBonus}
                onChange={(e) => setCBonus(e.target.value)}
                className="flex-1 min-h-[44px] px-3 bg-transparent text-sm font-mono outline-none min-w-0"
              />
              <button
                type="button"
                onClick={() => setCBonusType((t) => (t === 'units' ? 'percent' : 'units'))}
                className="px-2.5 bg-slate-100 dark:bg-slate-700 text-xs font-semibold text-teal-800 dark:text-teal-300 shrink-0"
                title={isEn ? 'Toggle units / %' : 'تبديل بين قطع أو نسبة %'}
              >
                {cBonusType === 'units' ? (isEn ? 'pcs' : 'قطع') : '%'}
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {isEn ? 'Unit price' : 'سعر العلبة'}
            </label>
            <div className="flex rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
              <input
                type="number"
                min={0}
                step="any"
                value={cPrice}
                onChange={(e) => setCPrice(e.target.value)}
                className="flex-1 min-h-[44px] px-3 bg-transparent text-sm font-mono outline-none min-w-0"
              />
              <button
                type="button"
                onClick={() => setCCurrency((c) => (c === 'IQD' ? 'USD' : 'IQD'))}
                className="px-2.5 bg-slate-100 dark:bg-slate-700 text-xs font-semibold text-teal-800 dark:text-teal-300 shrink-0"
              >
                {cCurrency === 'IQD' ? 'د.ع' : '$'}
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {isEn ? 'Discount (%)' : 'خصم إضافي (%)'}
            </label>
            <input
              type="number"
              min={0}
              max={90}
              step="0.5"
              value={cDisc}
              onChange={(e) => setCDisc(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400 block">
              {isEn ? 'Invoice total' : 'إجمالي الفاتورة'}
            </span>
            <strong className="text-base font-mono tabular-nums text-teal-700 dark:text-teal-400">
              {formatMoney(calc.total, cCurrency, loc)}
            </strong>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400 block">
              {isEn ? 'Total boxes' : 'مجموع العلب'}
            </span>
            <strong className="text-base font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {Number(calc.totalUnits.toFixed(2))}
            </strong>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block tabular-nums">
              {isEn ? 'Bonus' : 'منها بونص'}: {Number(calc.bonusUnits.toFixed(2))}
            </span>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400 block">
              {isEn ? 'Net / box' : 'الصافي للعلبة'}
            </span>
            <strong className="text-base font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatMoney(calc.net, cCurrency, loc)}
            </strong>
          </div>
          <div>
            <span className="text-xs text-slate-500 dark:text-slate-400 block">
              {isEn ? 'Effective bonus' : 'نسبة البونص الفعلية'}
            </span>
            <strong className="text-base font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {calc.bonusPct.toFixed(1)}%
            </strong>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block tabular-nums">
              {isEn ? 'Eq. discount' : 'تعادل خصم'}: {calc.eqDiscPct.toFixed(1)}%
            </span>
          </div>
        </div>
      </section>

      {/* Add Order Card */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
        <div className="mb-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {isEn ? 'Add Pharmacy / Warehouse Order' : 'إضافة طلبية صيدلية / مذخر'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {isEn ? 'Paid' : 'مدفوعة'}: {formatDualCurrency(paidTotals, loc)} ·{' '}
            {isEn ? 'Pending' : 'آجلة'}: {formatDualCurrency(unpaidTotals, loc)}
          </p>
        </div>

        <form onSubmit={handleSaveOrder} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Pharmacy / Warehouse' : 'اسم الصيدلية / المذخر'}
              </label>
              <input
                type="text"
                required
                value={oPharmacy}
                onChange={(e) => setOPharmacy(e.target.value)}
                placeholder="صيدلية الشفاء المركزية"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Product' : 'الصنف'}
              </label>
              <select
                value={oProduct}
                onChange={(e) => {
                  setOProduct(e.target.value);
                  const found = data.products.find((p) => p.name === e.target.value);
                  if (found) {
                    setOPrice(String(found.price || 0));
                    setOCurrency(found.priceCurrency || 'IQD');
                  }
                }}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {data.products.length === 0 && <option value="عام">{isEn ? 'General' : 'عام'}</option>}
                {data.products.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Due date' : 'تاريخ الاستحقاق'}
              </label>
              <input
                type="date"
                required
                value={oDue}
                onChange={(e) => setODue(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Quantity' : 'الكمية'}
              </label>
              <input
                type="number"
                min={1}
                required
                value={oQty}
                onChange={(e) => setOQty(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Bonus' : 'البونص'}
              </label>
              <div className="flex rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={oBonus}
                  onChange={(e) => setOBonus(e.target.value)}
                  className="flex-1 min-h-[44px] px-3 bg-transparent text-sm font-mono outline-none min-w-0"
                />
                <button
                  type="button"
                  onClick={() => setOBonusType((t) => (t === 'units' ? 'percent' : 'units'))}
                  className="px-2.5 bg-slate-100 dark:bg-slate-700 text-xs font-semibold text-teal-800 dark:text-teal-300 shrink-0"
                >
                  {oBonusType === 'units' ? (isEn ? 'pcs' : 'قطع') : '%'}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Unit price' : 'سعر العلبة'}
              </label>
              <div className="flex rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
                <input
                  type="number"
                  min={0}
                  step="any"
                  required
                  value={oPrice}
                  onChange={(e) => setOPrice(e.target.value)}
                  className="flex-1 min-h-[44px] px-3 bg-transparent text-sm font-mono outline-none min-w-0"
                />
                <button
                  type="button"
                  onClick={() => setOCurrency((c) => (c === 'IQD' ? 'USD' : 'IQD'))}
                  className="px-2.5 bg-slate-100 dark:bg-slate-700 text-xs font-semibold text-teal-800 dark:text-teal-300 shrink-0"
                >
                  {oCurrency === 'IQD' ? 'د.ع' : '$'}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Discount (%)' : 'خصم إضافي (%)'}
              </label>
              <input
                type="number"
                min={0}
                max={90}
                step="0.5"
                value={oDisc}
                onChange={(e) => setODisc(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
              />
            </div>
          </div>

          <button
            type="submit"
            className="min-h-[44px] px-6 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
          >
            {isEn ? 'Save Order' : 'حفظ الطلبية'}
          </button>
        </form>
      </section>

      {/* Pharmacy Debt Summary */}
      {pharmacyDebts.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isEn ? 'Pending Balances by Pharmacy' : 'متابعة الديون حسب الصيدلية'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {isEn ? 'Total unpaid' : 'إجمالي الآجل'}: {formatDualCurrency(unpaidTotals, loc)}
              </p>
            </div>
            <span className="text-xs font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
              {pharmacyDebts.reduce((s, p) => s + p.overdueCount, 0)}{' '}
              {isEn ? 'overdue' : 'متأخرة'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {pharmacyDebts.map((item) => (
              <div
                key={item.pharmacy}
                className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                  item.overdueCount > 0
                    ? 'border-rose-300 dark:border-rose-800/70 bg-rose-50/40 dark:bg-rose-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40'
                }`}
              >
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 dark:text-slate-100 truncate">
                    {item.pharmacy}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {item.count} {isEn ? 'orders' : 'طلبية'}
                    {item.overdueCount > 0
                      ? isEn
                        ? ` · ${item.overdueCount} overdue`
                        : ` · ${item.overdueCount} متأخرة`
                      : ''}
                  </p>
                </div>
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100 text-left shrink-0">
                  {formatDualCurrency({ IQD: item.IQD, USD: item.USD }, loc)}
                </strong>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Orders Log */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {isEn ? 'Orders Log' : 'سجل الطلبيات'} ({filteredOrders.length})
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!data.orders.length) {
                  showToast(isEn ? 'No orders to export.' : 'لا توجد طلبيات للتصدير.');
                  return;
                }
                exportToExcel(
                  `orders_${today}.xlsx`,
                  'سجل الطلبيات',
                  [
                    'الصيدلية / المذخر',
                    'الصنف',
                    'الكمية',
                    'البونص',
                    'الخصم %',
                    'العملة',
                    'سعر العلبة',
                    'الصافي للعلبة',
                    'الإجمالي',
                    'الاستحقاق',
                    'الحالة',
                  ],
                  data.orders.map((o) => {
                    const m = calcOrderMath(o);
                    return [
                      o.pharmacy,
                      o.product || '',
                      o.qty,
                      Number(m.bonusUnits.toFixed(1)),
                      m.disc,
                      o.currency,
                      o.price,
                      Number(m.net.toFixed(2)),
                      Number(m.total.toFixed(2)),
                      o.due,
                      o.status,
                    ];
                  })
                );
                showToast(isEn ? 'Excel exported.' : 'تم تصدير سجل الطلبيات.');
              }}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={() => setPrintOpen(true)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <Printer className="w-4 h-4" />
              <span>PDF</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <div className="relative sm:col-span-7">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
            <input
              type="search"
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder={isEn ? 'Search pharmacy or product...' : 'بحث ذكي عن صيدلية أو صنف...'}
              className="w-full min-h-[42px] pr-9 pl-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="sm:col-span-5 min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
          >
            <option value="all">{isEn ? 'All statuses' : 'جميع الطلبيات'}</option>
            <option value="pending">{isEn ? 'Pending only' : 'الآجلة فقط'}</option>
            <option value="overdue">{isEn ? 'Overdue only' : 'المتأخرة عن الاستحقاق'}</option>
            <option value="paid">{isEn ? 'Paid only' : 'المدفوعة فقط'}</option>
          </select>
        </div>

        {filteredOrders.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
            {data.orders.length === 0
              ? isEn
                ? 'No orders recorded yet.'
                : 'لا توجد طلبيات مسجلة بعد.'
              : isEn
                ? 'No matching orders.'
                : 'لا توجد طلبيات مطابقة للبحث.'}
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full min-w-[720px] text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400 text-xs">
                  <th className="p-3 text-right font-semibold">{isEn ? 'Pharmacy' : 'الصيدلية'}</th>
                  <th className="p-3 text-right font-semibold">{isEn ? 'Product' : 'الصنف'}</th>
                  <th className="p-3 text-right font-semibold">{isEn ? 'Qty + Bonus' : 'الكمية + البونص'}</th>
                  <th className="p-3 text-right font-semibold">{isEn ? 'Net / box' : 'الصافي'}</th>
                  <th className="p-3 text-right font-semibold">{isEn ? 'Total' : 'الإجمالي'}</th>
                  <th className="p-3 text-right font-semibold">{isEn ? 'Due' : 'الاستحقاق'}</th>
                  <th className="p-3 text-right font-semibold">{isEn ? 'Status' : 'الحالة'}</th>
                  <th className="p-3 text-right font-semibold">{isEn ? 'Actions' : 'إجراء'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredOrders.map((o) => {
                  const m = calcOrderMath(o);
                  const isPaid = o.status === 'مدفوعة';
                  const deltaDays = getDueDeltaDays(o.due);
                  const isOverdue = !isPaid && deltaDays < 0;
                  const isDueSoon = !isPaid && deltaDays >= 0 && deltaDays <= 3;
                  return (
                    <tr
                      key={o.id}
                      className={
                        isOverdue
                          ? 'bg-rose-50/40 dark:bg-rose-950/15'
                          : isDueSoon
                            ? 'bg-amber-50/40 dark:bg-amber-950/15'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                      }
                    >
                      <td className="p-3 font-semibold text-slate-900 dark:text-slate-100">
                        {o.pharmacy}
                      </td>
                      <td className="p-3">{o.product || '—'}</td>
                      <td className="p-3 tabular-nums">
                        {o.qty} + {m.bonusLabel}
                        {m.disc > 0 && (
                          <span className="block text-[11px] text-slate-500">
                            {isEn ? 'Disc' : 'خصم'} {m.disc}%
                          </span>
                        )}
                      </td>
                      <td className="p-3 font-mono tabular-nums whitespace-nowrap">
                        {formatMoney(m.net, o.currency, loc)}
                      </td>
                      <td className="p-3 font-mono font-semibold tabular-nums whitespace-nowrap">
                        {formatMoney(m.total, o.currency, loc)}
                      </td>
                      <td className="p-3 font-mono tabular-nums whitespace-nowrap">
                        <span>{o.due}</span>
                        {isOverdue && (
                          <span className="block text-[10px] font-sans font-semibold text-rose-700 dark:text-rose-400">
                            {isEn ? `${Math.abs(deltaDays)}d overdue` : `متأخرة ${Math.abs(deltaDays)} يوم`}
                          </span>
                        )}
                        {isDueSoon && (
                          <span className="block text-[10px] font-sans font-semibold text-amber-700 dark:text-amber-400">
                            {deltaDays === 0
                              ? isEn
                                ? 'Due today'
                                : 'مستحقة اليوم'
                              : isEn
                                ? `In ${deltaDays}d`
                                : `بعد ${deltaDays} يوم`}
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        <button
                          type="button"
                          onClick={() => {
                            upsertOrder({ ...o, status: isPaid ? 'آجل' : 'مدفوعة' });
                            showToast(
                              isPaid
                                ? isEn
                                  ? 'Marked pending.'
                                  : 'تم إرجاع الطلبية إلى آجل.'
                                : isEn
                                  ? 'Marked paid.'
                                  : 'تم تسديد الطلبية بنجاح.'
                            );
                          }}
                          className={`inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                            isPaid
                              ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40'
                              : 'text-white bg-teal-700 hover:bg-teal-800'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {isPaid
                              ? isEn
                                ? 'Paid'
                                : 'مدفوعة'
                              : isEn
                                ? 'Mark paid'
                                : 'تسديد'}
                          </span>
                        </button>
                      </td>
                      <td className="p-3">
                        <div className="flex items-center gap-1.5">
                          <a
                            href={getWhatsAppUrl(
                              buildOrderWhatsAppText(o, loc),
                              data.settings.supervisorWa
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                            title={isEn ? 'Share via WhatsApp' : 'مشاركة عبر واتساب'}
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(o)}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            title={isEn ? 'Delete' : 'حذف'}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <PrintPreviewModal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        title={isEn ? `Orders Report (${today})` : `سجل الطلبيات (${today})`}
        subtitle={`${data.orders.length} ${isEn ? 'orders' : 'طلبية'}`}
        headers={['الصيدلية / المذخر', 'الصنف', 'الكمية + البونص', 'الصافي', 'الإجمالي', 'الاستحقاق', 'الحالة']}
        rows={data.orders.map((o) => {
          const m = calcOrderMath(o);
          return [
            o.pharmacy,
            o.product || '',
            `${o.qty} + ${m.bonusLabel}`,
            formatMoney(m.net, o.currency, loc),
            formatMoney(m.total, o.currency, loc),
            o.due,
            o.status,
          ];
        })}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        message={
          deleteTarget
            ? isEn
              ? `Move order "${deleteTarget.pharmacy}" to trash?`
              : `نقل طلبية "${deleteTarget.pharmacy}" إلى المحذوفات؟`
            : ''
        }
        confirmLabel={isEn ? 'Move to Trash' : 'نقل للمحذوفات'}
        cancelLabel={isEn ? 'Cancel' : 'إلغاء'}
        onConfirm={() => {
          if (deleteTarget) {
            deleteOrder(deleteTarget.id);
            showToast(isEn ? 'Moved to trash.' : 'تم نقل الطلبية إلى المحذوفات.');
          }
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
