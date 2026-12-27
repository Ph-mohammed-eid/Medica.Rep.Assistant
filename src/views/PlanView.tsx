import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type { Currency, PlanPeriod, Product } from '../types';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  buildDailySummaryText,
  formatMoney,
  getDoctorMapsUrl,
  getLocalToday,
  getWhatsAppUrl,
  makeId,
  matchesSmartSearch,
} from '../lib/utils';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Modal } from '../components/ui/Modal';

const WEEK_DAYS = ['السبت', 'الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];

type PlanSubTab = 'plan' | 'products' | 'summary';

export const PlanView: React.FC = () => {
  const {
    data,
    upsertPlanEntry,
    deletePlanEntry,
    upsertProduct,
    deleteProduct,
    setDailySummaryText,
    showToast,
  } = useWorkspace();
  const isEn = data.settings.lang === 'en';
  const loc = data.settings.numLocale || 'en-US';
  const today = getLocalToday();

  const [subTab, setSubTab] = useState<PlanSubTab>('plan');
  const [period, setPeriod] = useState<PlanPeriod>('daily');
  const [planFormOpen, setPlanFormOpen] = useState(false);

  const [plDoctorId, setPlDoctorId] = useState('');
  const [plDocSearch, setPlDocSearch] = useState('');
  const [plProduct, setPlProduct] = useState('');
  const [plDay, setPlDay] = useState('السبت');
  const [plDate, setPlDate] = useState(today);
  const [plSamples, setPlSamples] = useState('2');
  const [plNote, setPlNote] = useState('');

  // Product modal form state
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [pEditId, setPEditId] = useState<string | null>(null);
  const [pName, setPName] = useState('');
  const [pGeneric, setPGeneric] = useState('');
  const [pPrice, setPPrice] = useState('15000');
  const [pPriceCurrency, setPPriceCurrency] = useState<Currency>(data.settings.currency || 'IQD');
  const [pTarget, setPTarget] = useState('200');
  const [pStock, setPStock] = useState('20');
  const [pDoses, setPDoses] = useState('');
  const [pSamplesPerDose, setPSamplesPerDose] = useState('');
  const [pBonus, setPBonus] = useState('');
  const [pDeal, setPDeal] = useState('');
  const [pDealCurrency, setPDealCurrency] = useState<Currency>(data.settings.currency || 'IQD');
  const [pExpiry, setPExpiry] = useState('');

  const [summaryDraft, setSummaryDraft] = useState('');
  const [confirmState, setConfirmState] = useState<{ msg: string; onConfirm: () => void } | null>(
    null
  );

  const visibleDoctors = useMemo(() => {
    const hidden = new Set(data.settings.hiddenSpecialties || []);
    const filtered = data.doctors.filter((d) => !hidden.has((d.specialty || 'غير محدد').trim()));
    return filtered.length ? filtered : data.doctors;
  }, [data.doctors, data.settings.hiddenSpecialties]);

  const pickerDoctors = useMemo(() => {
    if (!plDocSearch.trim()) return visibleDoctors;
    const hits = visibleDoctors.filter((d) =>
      matchesSmartSearch([d.name, d.specialty, d.pharmacy, d.region], plDocSearch)
    );
    const selected = visibleDoctors.find((d) => d.id === plDoctorId);
    if (selected && !hits.some((h) => h.id === selected.id)) return [selected, ...hits];
    return hits;
  }, [visibleDoctors, plDocSearch, plDoctorId]);

  useEffect(() => {
    if (!plDoctorId && visibleDoctors.length) setPlDoctorId(visibleDoctors[0].id);
  }, [visibleDoctors, plDoctorId]);

  useEffect(() => {
    if (!plProduct && data.products.length) setPlProduct(data.products[0].name);
  }, [data.products, plProduct]);

  const repFooter = useMemo(() => {
    const parts = [data.settings.repName, data.settings.companyName, data.settings.repPhone]
      .map((s) => s.trim())
      .filter(Boolean);
    return parts.length ? `\n—\n${parts.join(' | ')}` : '';
  }, [data.settings]);

  useEffect(() => {
    setSummaryDraft(data.dailySummaryText || buildDailySummaryText(data.visits, today, repFooter));
  }, [data.dailySummaryText, data.visits, today, repFooter]);

  const entries = data.planEntries.filter((e) => e.period === period);
  const showPlanForm = planFormOpen || entries.length === 0;

  const handleAddPlan = (e: React.FormEvent) => {
    e.preventDefault();
    const doc = data.doctors.find((d) => d.id === plDoctorId);
    if (!doc) {
      showToast(isEn ? 'Add a doctor first.' : 'أضف طبيباً إلى الدليل أولاً.');
      return;
    }
    upsertPlanEntry({
      id: makeId('pl'),
      period,
      day: period === 'daily' ? '' : plDay,
      doctorId: doc.id,
      doctor: doc.name,
      product: plProduct || data.products[0]?.name || 'عام',
      date: plDate || today,
      samples: Math.max(0, Number(plSamples || 0)),
      note: plNote.trim(),
      done: false,
    });
    setPlNote('');
    setPlDocSearch('');
    setPlanFormOpen(false);
    showToast(isEn ? 'Added to plan.' : 'تمت الإضافة إلى الخطة.');
  };

  const resetProductForm = () => {
    setPEditId(null);
    setPName('');
    setPGeneric('');
    setPPrice('15000');
    setPPriceCurrency(data.settings.currency || 'IQD');
    setPTarget('200');
    setPStock('20');
    setPDoses('');
    setPSamplesPerDose('');
    setPBonus('');
    setPDeal('');
    setPDealCurrency(data.settings.currency || 'IQD');
    setPExpiry('');
  };

  const openAddProduct = () => {
    resetProductForm();
    setProductModalOpen(true);
  };

  const startEditProduct = (p: Product) => {
    setPEditId(p.id);
    setPName(p.name);
    setPGeneric(p.generic || '');
    setPPrice(String(p.price || 0));
    setPPriceCurrency(p.priceCurrency || 'IQD');
    setPTarget(String(p.target || 0));
    setPStock(String(p.stock || 0));
    setPDoses(p.doses || '');
    setPSamplesPerDose(p.samplesPerDose || '');
    setPBonus(p.bonus || '');
    setPDeal(p.deal ? String(p.deal) : '');
    setPDealCurrency(p.dealCurrency || 'IQD');
    setPExpiry(p.expiry || '');
    setProductModalOpen(true);
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pName.trim()) return;
    const prevProd = pEditId ? data.products.find((p) => p.id === pEditId) : null;
    const item: Product = {
      id: pEditId || makeId('prod'),
      name: pName.trim(),
      generic: pGeneric.trim(),
      price: Math.max(0, Number(pPrice || 0)),
      priceCurrency: pPriceCurrency,
      target: Math.max(0, Number(pTarget || 0)),
      stock: Math.max(0, Number(pStock || 0)),
      doses: pDoses.trim(),
      samplesPerDose: pSamplesPerDose.trim(),
      bonus: pBonus.trim(),
      deal: Math.max(0, Number(pDeal || 0)),
      dealCurrency: pDealCurrency,
      expiry: pExpiry,
      baseSold: prevProd?.baseSold || 0,
    };
    upsertProduct(item);
    resetProductForm();
    setProductModalOpen(false);
    showToast(
      pEditId ? (isEn ? 'Product updated.' : 'تم تحديث الصنف.') : isEn ? 'Product saved.' : 'تم حفظ الصنف.'
    );
  };

  const adjustProductStock = (p: Product, delta: number) => {
    upsertProduct({ ...p, stock: Math.max(0, Number(p.stock || 0) + delta) });
  };

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(summaryDraft);
      showToast(isEn ? 'Summary copied.' : 'تم نسخ رسالة الملخص اليومي.');
    } catch {
      showToast(isEn ? 'Copy failed.' : 'تعذر النسخ التلقائي.');
    }
  };

  const periodLabels: Record<PlanPeriod, string> = {
    daily: isEn ? 'Daily' : 'يومية',
    weekly: isEn ? 'Weekly' : 'أسبوعية',
    monthly: isEn ? 'Monthly' : 'شهرية',
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation Tabs */}
      <div className="grid grid-cols-3 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80 gap-1">
        {(
          [
            ['plan', isEn ? 'Work Plan' : 'خطة العمل', data.planEntries.filter((e) => e.period === 'daily').length],
            ['products', isEn ? 'Products' : 'الأصناف والمخزون', data.products.length],
            ['summary', isEn ? 'Summary' : 'الملخص اليومي', null],
          ] as const
        ).map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`min-h-[42px] px-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
              subTab === id
                ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {label}
            {count !== null && <span className="font-mono text-[11px] ms-1 opacity-75">({count})</span>}
          </button>
        ))}
      </div>

      {/* Tab 1: Work Plan */}
      {subTab === 'plan' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 gap-1">
              {(['daily', 'weekly', 'monthly'] as PlanPeriod[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                    period === p
                      ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {periodLabels[p]}
                </button>
              ))}
            </div>
            {entries.length > 0 && (
              <button
                type="button"
                onClick={() => setPlanFormOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
              >
                <Plus className="w-4 h-4" />
                <span>{isEn ? 'Add to Plan' : 'إضافة للخطة'}</span>
                {showPlanForm ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>

          {showPlanForm && (
            <form
              onSubmit={handleAddPlan}
              className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/70 space-y-3"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {isEn ? 'Doctor' : 'الطبيب'}
                  </label>
                  {visibleDoctors.length > 5 && (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
                      <input
                        type="search"
                        value={plDocSearch}
                        onChange={(e) => {
                          const q = e.target.value;
                          setPlDocSearch(q);
                          const first = visibleDoctors.find((d) =>
                            matchesSmartSearch([d.name, d.specialty, d.pharmacy, d.region], q)
                          );
                          if (first) setPlDoctorId(first.id);
                        }}
                        placeholder={isEn ? 'Filter doctors...' : 'تصفية سريعة باسم الطبيب...'}
                        className="w-full min-h-[38px] pr-8 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                    </div>
                  )}
                  <select
                    value={plDoctorId}
                    onChange={(e) => setPlDoctorId(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                    required
                  >
                    {pickerDoctors.length === 0 && (
                      <option value="">{isEn ? 'No doctors found' : 'لا يوجد طبيب مطابق'}</option>
                    )}
                    {pickerDoctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} {d.specialty ? `— ${d.specialty}` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5 flex flex-col justify-end">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {isEn ? 'Product / Sample' : 'الأيتم / العينة'}
                  </label>
                  <select
                    value={plProduct}
                    onChange={(e) => setPlProduct(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                  >
                    {data.products.length === 0 && <option value="عام">{isEn ? 'General' : 'عام'}</option>}
                    {data.products.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {period !== 'daily' && (
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      {isEn ? 'Day' : 'اليوم'}
                    </label>
                    <select
                      value={plDay}
                      onChange={(e) => setPlDay(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                    >
                      {WEEK_DAYS.map((day) => (
                        <option key={day} value={day}>
                          {day}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {isEn ? 'Target date' : 'التاريخ'}
                  </label>
                  <input
                    type="date"
                    value={plDate}
                    onChange={(e) => setPlDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {isEn ? 'Samples' : 'العينات'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={plSamples}
                    onChange={(e) => setPlSamples(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono"
                  />
                </div>
                <div className={`space-y-1 ${period === 'daily' ? 'col-span-2' : 'col-span-2 sm:col-span-1'}`}>
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {isEn ? 'Goal / note' : 'هدف الزيارة / ملاحظة'}
                  </label>
                  <input
                    type="text"
                    value={plNote}
                    onChange={(e) => setPlNote(e.target.value)}
                    placeholder={isEn ? 'e.g. Evening dose' : 'مثال: تسليم عينات...'}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full sm:w-auto min-h-[44px] px-6 inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{isEn ? 'Save to Plan' : 'إدراج في الخطة'}</span>
              </button>
            </form>
          )}

          {entries.length === 0 ? (
            <div className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
              {isEn ? 'No entries in this plan yet.' : `لا توجد زيارات في الخطة ال${periodLabels[period]} بعد.`}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {entries.map((item) => {
                const doc = data.doctors.find(
                  (d) => d.id === item.doctorId || d.name === item.doctor
                );
                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3 ${
                      item.done ? 'opacity-65' : ''
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{[item.day, item.date].filter(Boolean).join(' · ')}</span>
                        <span
                          className={
                            item.done
                              ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                              : 'text-teal-700 dark:text-teal-400 font-semibold'
                          }
                        >
                          {item.done ? (isEn ? 'Done' : 'مكتملة') : isEn ? 'Planned' : 'مجدولة'}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {item.doctor}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {item.product || 'عام'} · {isEn ? 'Samples' : 'عينات'}: {item.samples || 0}
                      </p>
                      {item.note && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 pt-1">{item.note}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => upsertPlanEntry({ ...item, done: !item.done })}
                        className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{item.done ? (isEn ? 'Reopen' : 'إعادة') : isEn ? 'Done' : 'تم'}</span>
                      </button>
                      {doc && (
                        <a
                          href={getDoctorMapsUrl(doc, data.settings.defaultDistrict)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Map' : 'الخريطة'}</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            msg: isEn
                              ? `Move "${item.doctor}" from plan to trash?`
                              : `نقل مهمة "${item.doctor}" إلى المحذوفات؟`,
                            onConfirm: () => {
                              deletePlanEntry(item.id);
                              showToast(isEn ? 'Moved to trash.' : 'تم النقل إلى المحذوفات.');
                            },
                          })
                        }
                        className="ms-auto min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        aria-label="حذف"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Products & Inventory (clean cards first, Modal form!) */}
      {subTab === 'products' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isEn ? 'Products & Sample Inventory' : 'الأصناف والعينات والمخزون'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isEn
                  ? 'Tap - / + to adjust sample count instantly.'
                  : 'عدّل عدد العينات مباشرةً بزر - / + أو أضف صنفاً جديداً.'}
              </p>
            </div>
            <button
              type="button"
              onClick={openAddProduct}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold"
            >
              <Plus className="w-4 h-4" />
              <span>{isEn ? 'Add Product' : 'إضافة صنف'}</span>
            </button>
          </div>

          {data.products.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl space-y-3">
              <p>{isEn ? 'No products added yet.' : 'لا توجد أصناف مضافة بعد.'}</p>
              <button
                type="button"
                onClick={openAddProduct}
                className="min-h-[42px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
              >
                {isEn ? 'Add first product' : 'إضافة أول صنف'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {data.products.map((p) => {
                const isLow = Number(p.stock) <= Number(data.settings.lowStockThreshold || 10);
                return (
                  <div
                    key={p.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {p.name}
                        </h3>
                        <span
                          className={`text-xs font-mono font-bold tabular-nums shrink-0 ${
                            isLow
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {p.stock} {isEn ? 'left' : 'عينة'}
                        </span>
                      </div>
                      {p.generic && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">{p.generic}</p>
                      )}
                      <p className="text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                        {formatMoney(p.price, p.priceCurrency || 'IQD', loc)} ·{' '}
                        {isEn ? 'Target' : 'الهدف'}: {p.target}
                        {p.bonus ? ` · ${isEn ? 'Bonus' : 'بونص'}: ${p.bonus}` : ''}
                      </p>
                      {(p.doses || p.samplesPerDose) && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {p.doses ? `${isEn ? 'Doses' : 'الجرع'}: ${p.doses}` : ''}
                          {p.doses && p.samplesPerDose ? ' · ' : ''}
                          {p.samplesPerDose
                            ? `${isEn ? 'Per dose' : 'لكل جرعة'}: ${p.samplesPerDose}`
                            : ''}
                        </p>
                      )}
                      {(Number(p.deal) > 0 || p.expiry) && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {Number(p.deal) > 0
                            ? `${isEn ? 'Deal' : 'الصفقة'}: ${formatMoney(Number(p.deal), p.dealCurrency, loc)}`
                            : ''}
                          {Number(p.deal) > 0 && p.expiry ? ' · ' : ''}
                          {p.expiry ? `${isEn ? 'Exp' : 'انتهاء'}: ${p.expiry}` : ''}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => adjustProductStock(p, -1)}
                          className="min-w-[34px] min-h-[34px] flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                          aria-label="سحب عينة"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2 text-xs font-mono tabular-nums">{p.stock}</span>
                        <button
                          type="button"
                          onClick={() => adjustProductStock(p, 1)}
                          className="min-w-[34px] min-h-[34px] flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                          aria-label="إضافة عينة"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEditProduct(p)}
                          className="min-h-[34px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                        >
                          {isEn ? 'Edit' : 'تعديل'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              msg: isEn
                                ? `Move product "${p.name}" to trash?`
                                : `نقل الصنف "${p.name}" إلى المحذوفات؟`,
                              onConfirm: () => {
                                deleteProduct(p.id);
                                showToast(isEn ? 'Moved to trash.' : 'تم نقل الصنف إلى المحذوفات.');
                              },
                            })
                          }
                          className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          aria-label="حذف"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Tab 3: Daily Summary */}
      {subTab === 'summary' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isEn ? 'Daily Field Summary' : 'الملخص اليومي للمشرف'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isEn ? 'Editable before copying or sharing.' : 'قابل للتعديل المباشر قبل النسخ أو الإرسال.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const text = buildDailySummaryText(data.visits, today, repFooter);
                setSummaryDraft(text);
                setDailySummaryText(text);
                showToast(isEn ? 'Summary regenerated.' : 'تم تحديث نص الملخص اليومي.');
              }}
              className="self-start inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isEn ? 'Regenerate' : 'توليد تلقائي'}</span>
            </button>
          </div>
          <textarea
            value={summaryDraft}
            onChange={(e) => {
              setSummaryDraft(e.target.value);
              setDailySummaryText(e.target.value);
            }}
            rows={8}
            className="w-full p-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-sm leading-relaxed outline-none focus:border-teal-600"
          />
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={getWhatsAppUrl(summaryDraft, data.settings.supervisorWa)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-semibold"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{isEn ? 'Send via WhatsApp' : 'إرسال عبر واتساب'}</span>
            </a>
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold"
            >
              <Copy className="w-4 h-4" />
              <span>{isEn ? 'Copy text' : 'نسخ النص'}</span>
            </button>
          </div>
        </section>
      )}

      {/* Add/Edit Product Modal (cleanly grouped!) */}
      <Modal
        open={productModalOpen}
        onClose={() => {
          setProductModalOpen(false);
          resetProductForm();
        }}
        title={
          pEditId
            ? isEn
              ? 'Edit Product'
              : 'تعديل بيانات الصنف'
            : isEn
              ? 'Add New Product'
              : 'إضافة صنف جديد'
        }
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveProduct} className="space-y-4">
          <fieldset className="space-y-2.5">
            <legend className="text-xs font-bold text-teal-800 dark:text-teal-300">
              {isEn ? 'Basic info' : 'البيانات الأساسية'}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Brand name *' : 'اسم الصنف التجاري *'}
                </label>
                <input
                  type="text"
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="CardioGuard 10mg"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Active ingredients' : 'المواد العلمية'}
                </label>
                <input
                  type="text"
                  value={pGeneric}
                  onChange={(e) => setPGeneric(e.target.value)}
                  placeholder="Rosuvastatin, Ezetimibe"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            </div>
          </fieldset>

          <fieldset className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
            <legend className="text-xs font-bold text-teal-800 dark:text-teal-300">
              {isEn ? 'Target & samples' : 'الهدف والعينات والجرع'}
            </legend>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Monthly target (boxes)' : 'الهدف الشهري (علبة)'}
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={pTarget}
                  onChange={(e) => setPTarget(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Available samples' : 'العينات المتوفرة'}
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={pStock}
                  onChange={(e) => setPStock(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Available doses' : 'الجرع المتوفرة'}
                </label>
                <input
                  type="text"
                  value={pDoses}
                  onChange={(e) => setPDoses(e.target.value)}
                  placeholder="10mg, 20mg, 40mg"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Samples per dose' : 'العينات لكل جرعة'}
                </label>
                <input
                  type="text"
                  value={pSamplesPerDose}
                  onChange={(e) => setPSamplesPerDose(e.target.value)}
                  placeholder="10mg:10, 20mg:6"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            </div>
          </fieldset>

          <fieldset className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
            <legend className="text-xs font-bold text-teal-800 dark:text-teal-300">
              {isEn ? 'Pricing, bonus & expiry' : 'السعر والبونص وتاريخ الانتهاء'}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Unit price' : 'سعر العلبة'}
                </label>
                <div className="flex rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={pPrice}
                    onChange={(e) => setPPrice(e.target.value)}
                    className="flex-1 min-h-[44px] px-3 bg-transparent text-sm font-mono outline-none min-w-0"
                  />
                  <select
                    value={pPriceCurrency}
                    onChange={(e) => setPPriceCurrency(e.target.value as Currency)}
                    className="px-2.5 bg-slate-100 dark:bg-slate-700 text-xs font-semibold outline-none"
                  >
                    <option value="IQD">د.ع</option>
                    <option value="USD">$</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Available bonus' : 'البونص المتوفر'}
                </label>
                <input
                  type="text"
                  value={pBonus}
                  onChange={(e) => setPBonus(e.target.value)}
                  placeholder="10+2 أو 20%"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Deal price' : 'سعر الصفقة'}
                </label>
                <div className="flex rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={pDeal}
                    onChange={(e) => setPDeal(e.target.value)}
                    placeholder="0"
                    className="flex-1 min-h-[44px] px-3 bg-transparent text-sm font-mono outline-none min-w-0"
                  />
                  <select
                    value={pDealCurrency}
                    onChange={(e) => setPDealCurrency(e.target.value as Currency)}
                    className="px-2.5 bg-slate-100 dark:bg-slate-700 text-xs font-semibold outline-none"
                  >
                    <option value="IQD">د.ع</option>
                    <option value="USD">$</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Expiry date' : 'تاريخ الانتهاء'}
                </label>
                <input
                  type="date"
                  value={pExpiry}
                  onChange={(e) => setPExpiry(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
            </div>
          </fieldset>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setProductModalOpen(false);
                resetProductForm();
              }}
              className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium"
            >
              {isEn ? 'Cancel' : 'إلغاء'}
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-6 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
            >
              {pEditId ? (isEn ? 'Update Product' : 'تحديث الصنف') : isEn ? 'Save Product' : 'حفظ الصنف'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!confirmState}
        message={confirmState?.msg || ''}
        confirmLabel={isEn ? 'Move to Trash' : 'نقل للمحذوفات'}
        cancelLabel={isEn ? 'Cancel' : 'إلغاء'}
        onConfirm={() => confirmState?.onConfirm()}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
};
