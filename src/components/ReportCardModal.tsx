import React, { useMemo, useState } from 'react';
import { Copy, MessageCircle, Printer } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  formatDualCurrency,
  getDisplayUserName,
  getLocalToday,
  getWhatsAppUrl,
  sumOrdersByCurrency,
} from '../lib/utils';
import { Modal } from './ui/Modal';

interface Props {
  open: boolean;
  onClose: () => void;
}

export const ReportCardModal: React.FC<Props> = ({ open, onClose }) => {
  const { data, user, showToast } = useWorkspace();
  const isEn = data.settings.lang === 'en';
  const loc = data.settings.numLocale || 'en-US';
  const today = getLocalToday();
  const thisMonth = today.slice(0, 7);

  const [scope, setScope] = useState<'daily' | 'monthly'>('daily');

  const stats = useMemo(() => {
    const visits = data.visits.filter((v) =>
      scope === 'daily' ? v.date === today : v.date.startsWith(thisMonth)
    );
    const uniqueDoctors = new Set(visits.map((v) => v.doctorId || v.doctor)).size;
    const samplesGiven = visits.reduce((s, v) => s + Number(v.samples || 0), 0);
    const visitUnits = visits.reduce((s, v) => s + Number(v.units || 0), 0);

    const pendingOrders = data.orders.filter((o) => o.status !== 'مدفوعة');
    const paidOrders = data.orders.filter((o) => o.status === 'مدفوعة');
    const overdueCount = pendingOrders.filter((o) => o.due < today).length;

    const totalTarget = data.products.reduce((s, p) => s + Number(p.target || 0), 0);
    const totalSold = data.products.reduce((s, p) => {
      const u = data.visits
        .filter((v) => v.product === p.name)
        .reduce((acc, v) => acc + Number(v.units || 0), 0);
      return s + Number(p.baseSold || 0) + u;
    }, 0);
    const targetPct = totalTarget > 0 ? Math.round((totalSold / totalTarget) * 100) : 0;

    const byProduct = new Map<string, { visits: number; samples: number; units: number }>();
    visits.forEach((v) => {
      const key = v.product || 'عام';
      const cur = byProduct.get(key) || { visits: 0, samples: 0, units: 0 };
      cur.visits += 1;
      cur.samples += Number(v.samples || 0);
      cur.units += Number(v.units || 0);
      byProduct.set(key, cur);
    });

    return {
      visits,
      uniqueDoctors,
      samplesGiven,
      visitUnits,
      pendingTotals: sumOrdersByCurrency(pendingOrders),
      paidTotals: sumOrdersByCurrency(paidOrders),
      overdueCount,
      targetPct,
      totalSold,
      totalTarget,
      byProduct: Array.from(byProduct.entries()).sort((a, b) => b[1].visits - a[1].visits),
    };
  }, [data.visits, data.orders, data.products, scope, today, thisMonth]);

  const repLabel = getDisplayUserName(data.settings.repName, user?.displayName, user?.email);

  const reportText = useMemo(() => {
    const title =
      scope === 'daily'
        ? `تقرير العمل اليومي (${today})`
        : `تقرير العمل الشهري (${thisMonth})`;
    const lines = [
      title,
      repLabel ? `المندوب: ${repLabel}` : '',
      data.settings.companyName ? `الشركة: ${data.settings.companyName}` : '',
      '—',
      `• إجمالي الزيارات: ${stats.visits.length}`,
      `• أطباء تمت تغطيتهم: ${stats.uniqueDoctors}`,
      `• العينات المسلّمة: ${stats.samplesGiven}`,
      `• الطلبيات من الزيارات: ${stats.visitUnits} علبة`,
      `• تحقيق الهدف: ${stats.targetPct}% (${stats.totalSold}/${stats.totalTarget})`,
      `• الطلبيات المدفوعة: ${formatDualCurrency(stats.paidTotals, loc)}`,
      `• الطلبيات الآجلة: ${formatDualCurrency(stats.pendingTotals, loc)}${
        stats.overdueCount > 0 ? ` (${stats.overdueCount} متأخرة)` : ''
      }`,
    ].filter(Boolean);

    if (stats.byProduct.length) {
      lines.push('', 'توزيع الأصناف:');
      stats.byProduct.slice(0, 8).forEach(([prod, info]) => {
        lines.push(`- ${prod}: ${info.visits} زيارة | ${info.samples} عينة | ${info.units} علبة`);
      });
    }
    return lines.join('\n');
  }, [scope, today, thisMonth, repLabel, data.settings.companyName, stats, loc]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(reportText);
      showToast(isEn ? 'Report copied.' : 'تم نسخ التقرير بنجاح.');
    } catch {
      showToast(isEn ? 'Copy failed.' : 'تعذر النسخ التلقائي.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEn ? 'Supervisor Report Card' : 'بطاقة التقرير للمشرف'}
      subtitle={scope === 'daily' ? today : thisMonth}
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 gap-1">
          <button
            type="button"
            onClick={() => setScope('daily')}
            className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold ${
              scope === 'daily'
                ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {isEn ? 'Daily Report' : 'تقرير اليوم'}
          </button>
          <button
            type="button"
            onClick={() => setScope('monthly')}
            className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold ${
              scope === 'monthly'
                ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {isEn ? 'Monthly Report' : 'تقرير الشهر'}
          </button>
        </div>

        {/* Printable Report Card */}
        <div className="rounded-2xl border border-teal-200 dark:border-teal-800/80 bg-gradient-to-br from-teal-50/80 via-white to-slate-50 dark:from-teal-950/30 dark:via-slate-900 dark:to-slate-900 p-4 space-y-4 print-only-root">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-teal-200/70 dark:border-teal-800/60">
            <div>
              <h3 className="text-sm font-bold text-teal-900 dark:text-teal-200">
                {scope === 'daily'
                  ? isEn
                    ? 'Daily Field Summary'
                    : 'ملخص النزول اليومي'
                  : isEn
                    ? 'Monthly Performance Summary'
                    : 'ملخص الأداء الشهري'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {[repLabel, data.settings.companyName].filter(Boolean).join(' • ') ||
                  (isEn ? 'Medical Representative' : 'مندوب علمي')}
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-teal-800 dark:text-teal-300 tabular-nums">
              {scope === 'daily' ? today : thisMonth}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-center">
            <div className="p-3 rounded-xl bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                {isEn ? 'Visits' : 'الزيارات'}
              </span>
              <strong className="text-xl font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {stats.visits.length}
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                {isEn ? 'Doctors covered' : 'أطباء مغطون'}
              </span>
              <strong className="text-xl font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {stats.uniqueDoctors}
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                {isEn ? 'Samples given' : 'العينات المسلّمة'}
              </span>
              <strong className="text-xl font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {stats.samplesGiven}
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                {isEn ? 'Target progress' : 'تحقيق الهدف'}
              </span>
              <strong className="text-xl font-mono tabular-nums text-teal-700 dark:text-teal-400">
                {stats.targetPct}%
              </strong>
            </div>
          </div>

          <div className="space-y-1.5 text-xs pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">
                {isEn ? 'Paid orders' : 'الطلبيات المدفوعة'}
              </span>
              <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatDualCurrency(stats.paidTotals, loc)}
              </strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">
                {isEn ? 'Pending orders' : 'الطلبيات الآجلة'}
              </span>
              <strong className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
                {formatDualCurrency(stats.pendingTotals, loc)}
                {stats.overdueCount > 0 ? ` (${stats.overdueCount})` : ''}
              </strong>
            </div>
          </div>

          {stats.byProduct.length > 0 && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isEn ? 'By product' : 'ملخص حسب الصنف'}
              </p>
              {stats.byProduct.slice(0, 6).map(([prod, info]) => (
                <div key={prod} className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                    {prod}
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                    {info.visits} {isEn ? 'v' : 'ز'} · {info.samples} {isEn ? 's' : 'ع'} ·{' '}
                    {info.units} {isEn ? 'b' : 'ق'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <a
            href={getWhatsAppUrl(reportText, data.settings.supervisorWa)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-semibold"
          >
            <MessageCircle className="w-4 h-4" />
            <span>{isEn ? 'Send WhatsApp' : 'إرسال للمشرف واتساب'}</span>
          </a>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
          >
            <Copy className="w-4 h-4" />
            <span>{isEn ? 'Copy' : 'نسخ'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            <Printer className="w-4 h-4" />
            <span>PDF</span>
          </button>
        </div>
      </div>
    </Modal>
  );
};
