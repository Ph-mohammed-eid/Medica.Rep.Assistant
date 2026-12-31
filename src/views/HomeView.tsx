import React, { useMemo, useState } from 'react';
import { CalendarCheck2, Check, ChevronLeft, LocateFixed, MapPin, PenSquare, Users } from 'lucide-react';
import { DEFAULT_HOME_SECTION_ORDER, type Doctor, type HomeSectionId, type TabId } from '../types';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  daysBetween,
  formatDualCurrency,
  formatMoney,
  getDoctorMapsUrl,
  getLocalToday,
  isDoctorMissingExactPin,
  matchesSmartSearch,
  offsetLocalDays,
  sumOrdersByCurrency,
} from '../lib/utils';
import { BreakdownBarChart, TargetVsActualChart, WeeklyActivityChart } from '../components/Charts';
import { CardMolecularWatermark } from '../components/LuxuryBackdrop';
import { Modal } from '../components/ui/Modal';
import { exportToExcel } from '../lib/excelAndPdf';
import pharmaHeroBanner from '../assets/images/pharma_hero_banner_1798722417180.jpg';

interface HomeViewProps {
  onNavigate: (tab: TabId) => void;
  onQuickVisit: (doctor: Doctor) => void;
  onOpenOnMap: (doctor: Doctor) => void;
  onOpenDoctorsFilter: (filter: 'all' | 'never' | 'overdue' | 'needs_pin') => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  onNavigate,
  onQuickVisit,
  onOpenOnMap,
  onOpenDoctorsFilter,
}) => {
  const { data, upsertPlanEntry, showToast } = useWorkspace();
  const isEn = data.settings.lang === 'en';
  const today = getLocalToday();
  const loc = data.settings.numLocale || 'en-US';

  const [covMode, setCovMode] = useState<'selected' | 'all'>('selected');
  const [chartMetric, setChartMetric] = useState<'doctors' | 'visits' | 'coverage' | 'classA'>('doctors');
  const [neverVisitedOpen, setNeverVisitedOpen] = useState(false);
  const [nvSearch, setNvSearch] = useState('');

  const soldByProduct = useMemo(() => {
    const map = new Map<string, number>();
    data.products.forEach((p) => {
      const visitsUnits = data.visits
        .filter((v) => v.product === p.name)
        .reduce((s, v) => s + Number(v.units || 0), 0);
      map.set(p.name, Number(p.baseSold || 0) + visitsUnits);
    });
    return map;
  }, [data.products, data.visits]);

  const totalTarget = data.products.reduce((s, p) => s + Number(p.target || 0), 0);
  const totalSold = data.products.reduce((s, p) => s + (soldByProduct.get(p.name) || 0), 0);
  const targetPct = totalTarget > 0 ? Math.round((totalSold / totalTarget) * 100) : 0;

  const hiddenSet = new Set(data.settings.hiddenSpecialties || []);
  const covPool =
    covMode === 'selected'
      ? data.doctors.filter((d) => !hiddenSet.has((d.specialty || 'غير محدد').trim()))
      : data.doctors;
  const coveredCount = covPool.filter(
    (d) => d.lastVisit && daysBetween(d.lastVisit, today) <= Number(data.settings.revisitDays || 14)
  ).length;
  const covPct = covPool.length > 0 ? Math.round((coveredCount / covPool.length) * 100) : 0;

  const dailyGoal = Math.max(1, Number(data.settings.dailyVisitTarget || 10));
  const todayVisitsDone = data.visits.filter((v) => v.date === today).length;
  const remainingToday = Math.max(0, dailyGoal - todayVisitsDone);
  const dailyPlans = useMemo(
    () => data.planEntries.filter((p) => p.period === 'daily' && (!p.date || p.date === today)),
    [data.planEntries, today]
  );
  const overdueDailyPlans = useMemo(
    () =>
      data.planEntries.filter(
        (p) => p.period === 'daily' && Boolean(p.date) && p.date < today && !p.done
      ),
    [data.planEntries, today]
  );
  const dailyPlansDone = dailyPlans.filter((p) => p.done).length;
  const missingExactPinCount = useMemo(
    () =>
      data.doctors.filter(
        (d) => !hiddenSet.has((d.specialty || 'غير محدد').trim()) && isDoctorMissingExactPin(d)
      ).length,
    [data.doctors, hiddenSet]
  );
  const nextDoctor = useMemo(() => {
    const nextPlan = dailyPlans.find((p) => !p.done);
    if (nextPlan) {
      const matched = data.doctors.find(
        (d) => d.id === nextPlan.doctorId || d.name === nextPlan.doctor
      );
      if (matched) return { doctor: matched, fromPlan: true };
    }
    const candidates = data.doctors
      .filter((d) => !hiddenSet.has((d.specialty || 'غير محدد').trim()))
      .sort((a, b) => {
        const aDays = a.lastVisit ? daysBetween(a.lastVisit, today) : 99999;
        const bDays = b.lastVisit ? daysBetween(b.lastVisit, today) : 99999;
        return bDays - aDays;
      });
    return candidates.length ? { doctor: candidates[0], fromPlan: false } : null;
  }, [dailyPlans, data.doctors, hiddenSet, today]);

  const neverVisitedDocs = useMemo(
    () =>
      data.doctors
        .filter((d) => !d.lastVisit && Number(d.visits || 0) === 0)
        .sort((a, b) =>
          (a.specialty || 'غير محدد').localeCompare(b.specialty || 'غير محدد', 'ar') ||
          a.name.localeCompare(b.name, 'ar')
        ),
    [data.doctors]
  );

  const unpaidOrders = useMemo(
    () => data.orders.filter((o) => o.status !== 'مدفوعة'),
    [data.orders]
  );
  const unpaidTotals = useMemo(() => sumOrdersByCurrency(unpaidOrders), [unpaidOrders]);

  const targetChartItems = useMemo(
    () =>
      data.products.map((p) => ({
        label: p.name.split(' ')[0],
        target: Number(p.target || 0),
        sold: soldByProduct.get(p.name) || 0,
      })),
    [data.products, soldByProduct]
  );

  const specialtyItems = useMemo(() => {
    const counts = new Map<string, number>();
    if (chartMetric === 'visits') {
      data.visits.forEach((v) => {
        const k = (v.specialty || 'غير محدد').trim();
        if (!hiddenSet.has(k)) counts.set(k, (counts.get(k) || 0) + 1);
      });
    } else if (chartMetric === 'classA') {
      data.doctors.forEach((d) => {
        const k = (d.specialty || 'غير محدد').trim();
        if (!hiddenSet.has(k) && (d.cls === 'A+' || d.cls === 'A')) {
          counts.set(k, (counts.get(k) || 0) + 1);
        }
      });
    } else if (chartMetric === 'coverage') {
      const tot = new Map<string, number>();
      const vis = new Map<string, number>();
      data.doctors.forEach((d) => {
        const k = (d.specialty || 'غير محدد').trim();
        if (hiddenSet.has(k)) return;
        tot.set(k, (tot.get(k) || 0) + 1);
        if (d.lastVisit || d.visits > 0) vis.set(k, (vis.get(k) || 0) + 1);
      });
      tot.forEach((total, k) => {
        counts.set(k, Math.round(((vis.get(k) || 0) / total) * 100));
      });
    } else {
      data.doctors.forEach((d) => {
        const k = (d.specialty || 'غير محدد').trim();
        if (!hiddenSet.has(k)) counts.set(k, (counts.get(k) || 0) + 1);
      });
    }

    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([label, value]) => ({
        label,
        value,
        suffix: chartMetric === 'coverage' ? '%' : '',
      }));
  }, [data.doctors, data.visits, chartMetric, hiddenSet]);

  const weeklyDays = useMemo(() => {
    const arr = [];
    for (let i = 6; i >= 0; i--) {
      const ds = offsetLocalDays(-i);
      arr.push({
        label: ds.slice(5),
        count: data.visits.filter((v) => v.date === ds).length,
      });
    }
    return arr;
  }, [data.visits]);

  const classCoverageItems = useMemo(() => {
    const order = ['A+', 'A', 'A-C', 'B', 'B-C', 'C', 'D'];
    const map = new Map<string, { total: number; visited: number }>();
    data.doctors.forEach((d) => {
      const k = (d.cls || 'غير مصنّف').trim() || 'غير مصنّف';
      const entry = map.get(k) || { total: 0, visited: 0 };
      entry.total += 1;
      if (d.lastVisit || d.visits > 0) entry.visited += 1;
      map.set(k, entry);
    });
    return Array.from(map.entries())
      .sort(
        (a, b) =>
          (order.indexOf(a[0]) === -1 ? 99 : order.indexOf(a[0])) -
          (order.indexOf(b[0]) === -1 ? 99 : order.indexOf(b[0]))
      )
      .map(([cls, info]) => ({
        label: `${isEn ? 'Class' : 'الصنف'} ${cls}`,
        value: info.total > 0 ? Math.round((info.visited / info.total) * 100) : 0,
        suffix: `% (${info.visited}/${info.total})`,
      }));
  }, [data.doctors, isEn]);

  const alerts = useMemo(() => {
    const list: { kind: string; text: string; tone: 'rose' | 'amber' | 'sky' }[] = [];
    const lowLim = Number(data.settings.lowStockThreshold || 10);
    const expLim = Number(data.settings.expiryAlertDays || 45);

    data.products.forEach((p) => {
      if (Number(p.stock) <= lowLim) {
        list.push({
          kind: isEn ? 'Low stock' : 'مخزون منخفض',
          text: `${p.name} · ${isEn ? 'Left' : 'متبقٍ'} ${p.stock}`,
          tone: 'rose',
        });
      }
      if (p.expiry) {
        const diff = Math.floor(
          (new Date(`${p.expiry}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) /
            86400000
        );
        if (Number.isFinite(diff) && diff <= expLim) {
          list.push({
            kind: isEn ? 'Expiring' : 'قريب الانتهاء',
            text: `${p.name} · ${p.expiry}`,
            tone: 'amber',
          });
        }
      }
    });

    unpaidOrders.slice(0, 4).forEach((o) => {
      list.push({
        kind: isEn ? 'Due order' : 'استحقاق آجل',
        text: `${o.pharmacy} · ${formatMoney(
          o.qty * o.price * (1 - o.disc / 100),
          o.currency,
          loc
        )} · ${o.due}`,
        tone: 'sky',
      });
    });
    return list;
  }, [data.products, unpaidOrders, data.settings, today, loc, isEn]);

  const filteredNeverVisited = neverVisitedDocs.filter((d) =>
    matchesSmartSearch(
      [d.name, d.specialty, d.pharmacy, d.region, d.lastNote],
      nvSearch
    )
  );

  const sectionOrder: HomeSectionId[] = useMemo(() => {
    const valid = (data.settings.homeSectionOrder || []).filter((id): id is HomeSectionId =>
      DEFAULT_HOME_SECTION_ORDER.includes(id)
    );
    const missing = DEFAULT_HOME_SECTION_ORDER.filter((id) => !valid.includes(id));
    return [...valid, ...missing];
  }, [data.settings.homeSectionOrder]);

  const sections: Record<HomeSectionId, React.ReactNode> = {
    morning: (
      <section key="morning" className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <button
          type="button"
          onClick={() => onNavigate('visits')}
          className="group relative overflow-hidden text-right rounded-2xl bg-[#073a37] text-white p-5 flex flex-col justify-between gap-2.5 ring-1 ring-[#c29b4d]/45 shadow-lg shadow-teal-950/15 hover:ring-[#d6b267]/70 transition-all"
        >
          <img
            src={pharmaHeroBanner}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover opacity-80 group-hover:scale-[1.03] transition-transform duration-500"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-l from-[#063330]/92 via-[#094a45]/78 to-[#0a4f4a]/50"
          />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-teal-100">
              {isEn ? 'Remaining visits today' : 'كم زيارة متبقية لك اليوم؟'}
            </span>
            <span className="w-6 h-[1px] bg-[#d6b267]/75" aria-hidden="true" />
          </div>
          <div className="relative z-10 flex items-baseline justify-between gap-2">
            <span className="text-4xl font-bold font-mono tabular-nums tracking-tight text-white">
              {remainingToday}
            </span>
            <span className="text-xs text-[#f0d89e] font-mono tabular-nums font-medium">
              {todayVisitsDone} / {dailyGoal}
            </span>
          </div>
          <span className="relative z-10 text-[11px] text-teal-50/90">
            {remainingToday === 0
              ? isEn
                ? 'Daily goal complete!'
                : 'ممتاز! أنجزت هدف اليوم بالكامل'
              : isEn
                ? `${dailyPlans.length - dailyPlansDone} scheduled in today's plan`
                : `المتبقي من خطة اليوم: ${Math.max(0, dailyPlans.length - dailyPlansDone)}`}
          </span>
        </button>

        <div className="luxury-card relative overflow-hidden rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 p-5 flex flex-col justify-between gap-2">
          <CardMolecularWatermark className="w-36 h-24 absolute -bottom-3 -left-3 text-teal-700/[0.08] dark:text-teal-300/[0.08]" />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isEn ? 'Next doctor' : 'الطبيب التالي الآن'}
            </span>
            {nextDoctor && (
              <span className="text-[11px] font-semibold text-teal-700 dark:text-teal-400">
                {nextDoctor.fromPlan
                  ? isEn
                    ? 'From plan'
                    : 'من الخطة'
                  : isEn
                    ? 'Priority'
                    : 'أولوية'}
              </span>
            )}
          </div>
          {nextDoctor ? (
            <>
              <div className="relative z-10 min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {nextDoctor.doctor.name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {[nextDoctor.doctor.specialty, nextDoctor.doctor.pharmacy || nextDoctor.doctor.mainStreet]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </p>
              </div>
              <div className="relative z-10 flex items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onQuickVisit(nextDoctor.doctor)}
                  className="inline-flex items-center justify-center gap-1 flex-1 min-h-[36px] px-3 rounded-lg bg-gradient-to-l from-teal-700 to-teal-800 hover:brightness-105 text-white text-xs font-semibold shadow-xs"
                >
                  <PenSquare className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Visit' : 'زيارة'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenOnMap(nextDoctor.doctor)}
                  className="inline-flex items-center justify-center gap-1 min-h-[36px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:border-teal-600/50 transition-colors"
                >
                  <MapPin className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  <span>{isEn ? 'Map' : 'خريطة'}</span>
                </button>
              </div>
            </>
          ) : (
            <p className="relative z-10 text-xs text-slate-500 dark:text-slate-400 py-2">
              {isEn ? 'Add doctors to start your morning route.' : 'أضف أطباء ليظهر طبيبك التالي هنا.'}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => onOpenDoctorsFilter('needs_pin')}
          className="luxury-card relative overflow-hidden text-right rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 hover:border-[#c29b4d]/60 p-5 flex flex-col justify-between gap-2 transition-colors"
        >
          <CardMolecularWatermark className="w-36 h-24 absolute -top-4 -left-4 text-[#c29b4d]/[0.12] dark:text-[#d6b267]/[0.1]" />
          <span className="relative z-10 text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <LocateFixed className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>{isEn ? 'Missing exact door GPS' : 'أطباء بحاجة لتثبيت دبوس الباب'}</span>
          </span>
          <span
            className={`relative z-10 text-3xl font-bold font-mono tabular-nums ${
              missingExactPinCount > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {missingExactPinCount}
          </span>
          <span className="relative z-10 text-xs text-teal-700 dark:text-teal-400 inline-flex items-center gap-0.5">
            {missingExactPinCount > 0
              ? isEn
                ? 'Review approx / unpinned doctors'
                : 'عرض الأطباء التقريبيين أو بدون موقع'
              : isEn
                ? 'All doctors pinned accurately!'
                : 'ممتاز! كل الدبابيس دقيقة'}
            <ChevronLeft className="w-3.5 h-3.5" />
          </span>
        </button>
      </section>
    ),
    kpis: (
      <div key="kpis" className="space-y-3">
        <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('plan')}
            className="luxury-card text-right rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 hover:border-[#c29b4d]/60 p-4 flex flex-col justify-between gap-2 transition-colors"
          >
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isEn ? 'Target achieved' : 'تحقيق الهدف'}
            </span>
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {targetPct}%
            </span>
            <span className="text-xs text-teal-700 dark:text-teal-400 tabular-nums">
              {totalSold} / {totalTarget} {isEn ? 'boxes' : 'علبة'}
            </span>
          </button>

          <div className="luxury-card rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {isEn ? 'Coverage' : 'تغطية الأطباء'}
              </span>
              <button
                type="button"
                onClick={() => setCovMode((m) => (m === 'selected' ? 'all' : 'selected'))}
                className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
              >
                {covMode === 'selected' ? (isEn ? 'Line' : 'اللاين') : isEn ? 'All' : 'الكل'}
              </button>
            </div>
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {covPct}%
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {coveredCount} / {covPool.length} {isEn ? 'doctors' : 'طبيب'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('visits')}
            className="luxury-card text-right rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 hover:border-[#c29b4d]/60 p-4 flex flex-col justify-between gap-2 transition-colors"
          >
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isEn ? 'Today’s progress' : 'إنجاز اليوم'}
            </span>
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {todayVisitsDone} / {dailyGoal}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {isEn ? 'Plan done' : 'خطة مكتملة'}: {dailyPlansDone}/{dailyPlans.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setNeverVisitedOpen(true)}
            className="luxury-card text-right rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 hover:border-[#c29b4d]/60 p-4 flex flex-col justify-between gap-2 transition-colors"
          >
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isEn ? 'Never visited' : 'لم يُزاروا أبداً'}
            </span>
            <span
              className={`text-2xl font-bold font-mono tabular-nums ${
                neverVisitedDocs.length > 0
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {neverVisitedDocs.length}
            </span>
            <span className="text-xs text-teal-700 dark:text-teal-400 inline-flex items-center gap-0.5">
              {isEn ? 'View list' : 'عرض القائمة'}
              <ChevronLeft className="w-3.5 h-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="luxury-card col-span-2 lg:col-span-1 text-right rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 hover:border-[#c29b4d]/60 p-4 flex flex-col justify-between gap-2 transition-colors"
          >
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isEn ? 'Pending orders' : 'الطلبيات الآجلة'}
            </span>
            <span className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 leading-snug">
              {formatDualCurrency(unpaidTotals, loc)}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {unpaidOrders.length} {isEn ? 'unpaid orders' : 'طلبية آجلة'}
            </span>
          </button>
        </section>

        <section className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => onNavigate('visits')}
            className="min-h-[40px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
          >
            <PenSquare className="w-3.5 h-3.5" />
            <span>{isEn ? 'Log Visit' : 'تسجيل زيارة'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-500/50 text-slate-800 dark:text-slate-200 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            {isEn ? 'Orders & Debts' : 'الطلبيات والديون'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('doctors')}
            className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-500/50 text-slate-800 dark:text-slate-200 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            {isEn ? 'Doctors' : 'دليل الأطباء'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('map')}
            className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-500/50 text-slate-800 dark:text-slate-200 text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
          >
            <MapPin className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
            <span>{isEn ? 'Field Map' : 'الخريطة القريبة'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('library')}
            className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-500/50 text-slate-800 dark:text-slate-200 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            {isEn ? 'Library' : 'المكتبة العلمية'}
          </button>
        </section>
      </div>
    ),
    plan: (
      <section
        key="plan"
        className="luxury-card overflow-hidden rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 p-4 sm:p-5"
      >
        <div className="h-[2px] -mx-4 sm:-mx-5 -mt-4 sm:-mt-5 mb-4 gold-rule opacity-70" aria-hidden="true" />
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isEn ? 'Today’s Visit Plan' : 'خطة اليوم'}
              {overdueDailyPlans.length > 0 && (
                <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 ms-2">
                  ({overdueDailyPlans.length} {isEn ? 'previous pending' : 'مؤجلة من أيام سابقة'})
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isEn
                ? 'Quick access to log visits, view maps, and mark progress.'
                : 'سجّل الزيارة أو افتح الموقع مباشرةً من قائمة اليوم.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('plan')}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            {isEn ? 'Manage Plan' : 'إدارة الخطة'}
          </button>
        </div>

        {dailyPlans.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
            <CalendarCheck2 className="w-7 h-7 mx-auto mb-2 opacity-50" />
            <p>
              {isEn
                ? 'No visits scheduled for today yet.'
                : 'لا توجد زيارات مجدولة في خطة اليوم بعد.'}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('plan')}
              className="mt-3 min-h-[40px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
            >
              {isEn ? 'Add to Plan' : 'إضافة للخطة'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {dailyPlans.map((entry) => {
              const doc = data.doctors.find(
                (d) => d.id === entry.doctorId || d.name === entry.doctor
              );
              return (
                <div
                  key={entry.id}
                  className={`rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3 transition-opacity ${
                    entry.done ? 'opacity-65' : ''
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {entry.doctor}
                      </h3>
                      <span
                        className={`text-xs font-semibold shrink-0 ${
                          entry.done
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-teal-700 dark:text-teal-400'
                        }`}
                      >
                        {entry.done ? (isEn ? 'Done' : 'مكتملة') : isEn ? 'Pending' : 'مجدولة'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {[doc?.specialty, doc?.pharmacy, entry.product]
                        .filter(Boolean)
                        .join(' · ')}
                      {entry.samples ? ` · ${entry.samples} ${isEn ? 'samples' : 'عينات'}` : ''}
                    </p>
                    {entry.note && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
                        {entry.note}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {doc && (
                      <button
                        type="button"
                        onClick={() => onQuickVisit(doc)}
                        className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                      >
                        <PenSquare className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Log' : 'زيارة'}</span>
                      </button>
                    )}
                    {doc && (
                      <a
                        href={getDoctorMapsUrl(doc, data.settings.defaultDistrict)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Map' : 'الموقع'}</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => upsertPlanEntry({ ...entry, done: !entry.done })}
                      className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 ms-auto"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{entry.done ? (isEn ? 'Undo' : 'إعادة') : isEn ? 'Done' : 'تم'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    ),
    alerts:
      alerts.length > 0 ? (
        <section
          key="alerts"
          className="luxury-card rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 p-4 sm:p-5 flex flex-col"
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isEn ? 'Urgent Alerts' : 'تنبيهات مهمة'} ({alerts.length})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              {isEn ? 'Orders' : 'الطلبيات'}
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 divide-y md:divide-y-0 divide-slate-100 dark:divide-slate-800">
            {alerts.map((a, i) => (
              <div
                key={i}
                className="py-2.5 flex items-start justify-between gap-2 text-xs md:border-b md:border-slate-100 dark:md:border-slate-800"
              >
                <span className="text-slate-800 dark:text-slate-200 tabular-nums leading-relaxed">
                  {a.text}
                </span>
                <span
                  className={`font-semibold shrink-0 whitespace-nowrap ${
                    a.tone === 'rose'
                      ? 'text-rose-700 dark:text-rose-400'
                      : a.tone === 'amber'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-sky-700 dark:text-sky-400'
                  }`}
                >
                  {a.kind}
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null,
    charts: (
      <section key="charts" className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="luxury-card rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 p-4 sm:p-5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
            {isEn ? 'Target vs Actual Sales' : 'الهدف مقابل المبيعات الفعلية'}
          </h2>
          <TargetVsActualChart items={targetChartItems} isEn={isEn} />
        </div>

        <div className="luxury-card rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isEn ? 'Breakdown by Specialty' : 'التوزيع حسب الاختصاص'}
            </h2>
            <select
              value={chartMetric}
              onChange={(e) => setChartMetric(e.target.value as typeof chartMetric)}
              className="min-h-[36px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <option value="doctors">{isEn ? 'Doctors' : 'عدد الأطباء'}</option>
              <option value="visits">{isEn ? 'Visits' : 'عدد الزيارات'}</option>
              <option value="coverage">{isEn ? 'Coverage %' : 'نسبة التغطية %'}</option>
              <option value="classA">{isEn ? 'Class A+ / A' : 'صنف A+ / A'}</option>
            </select>
          </div>
          <BreakdownBarChart items={specialtyItems} isEn={isEn} />
        </div>

        <div className="luxury-card rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isEn ? 'Last 7 Days Activity' : 'نشاط الزيارات (آخر 7 أيام)'}
            </h2>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {weeklyDays.reduce((s, d) => s + d.count, 0)} {isEn ? 'visits' : 'زيارة'}
            </span>
          </div>
          <WeeklyActivityChart days={weeklyDays} dailyGoal={dailyGoal} isEn={isEn} />
        </div>

        <div className="luxury-card rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 p-4 sm:p-5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
            {isEn ? 'Coverage by Class' : 'تغطية الأطباء حسب الصنف'}
          </h2>
          <BreakdownBarChart items={classCoverageItems} isEn={isEn} />
        </div>
      </section>
    ),
  };

  return (
    <div className="space-y-4">
      {sectionOrder.map((id) => sections[id])}

      {/* Never Visited Modal */}
      <Modal
        open={neverVisitedOpen}
        onClose={() => setNeverVisitedOpen(false)}
        title={`${isEn ? 'Never Visited Doctors' : 'أطباء لم يُزاروا أبداً'} (${neverVisitedDocs.length})`}
        subtitle={isEn ? 'Sorted by specialty' : 'مرتبون حسب الاختصاص'}
        maxWidth="max-w-2xl"
      >
        <div className="flex flex-col sm:flex-row gap-2 mb-4">
          <input
            type="search"
            value={nvSearch}
            onChange={(e) => setNvSearch(e.target.value)}
            placeholder={isEn ? 'Search doctors...' : 'ابحث بالاسم أو الاختصاص أو الصيدلية...'}
            className="flex-1 min-h-[42px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <button
            type="button"
            onClick={() => {
              exportToExcel(
                `never_visited_${today}.xlsx`,
                'غير المزارين',
                ['الاسم', 'الاختصاص', 'الصيدلية', 'الصنف', 'المنطقة', 'الهاتف', 'ملاحظات'],
                filteredNeverVisited.map((d) => [
                  d.name,
                  d.specialty || '',
                  d.pharmacy || '',
                  d.cls || '',
                  d.region || '',
                  d.phone || d.workPhone || '',
                  d.lastNote || '',
                ])
              );
              showToast('تم تصدير القائمة بنجاح.');
            }}
            className="min-h-[42px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap"
          >
            {isEn ? 'Export Excel' : 'تصدير Excel'}
          </button>
        </div>

        {filteredNeverVisited.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            <Users className="w-7 h-7 mx-auto mb-2 opacity-50" />
            {neverVisitedDocs.length === 0
              ? isEn
                ? 'All doctors have been visited.'
                : 'ممتاز! تمت زيارة جميع الأطباء.'
              : isEn
                ? 'No matching doctors.'
                : 'لا توجد نتائج مطابقة.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredNeverVisited.map((d) => (
              <div key={d.id} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {d.name}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {[d.specialty, d.pharmacy, d.cls ? `Class ${d.cls}` : '']
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNeverVisitedOpen(false);
                    onQuickVisit(d);
                  }}
                  className="min-h-[38px] px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold shrink-0"
                >
                  {isEn ? 'Log visit' : 'تسجيل زيارة'}
                </button>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
};
