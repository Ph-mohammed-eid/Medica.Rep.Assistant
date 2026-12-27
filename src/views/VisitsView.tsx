import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, MessageCircle, Mic, MicOff, Printer, Search, Trash2 } from 'lucide-react';
import type { Doctor } from '../types';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  buildVisitWhatsAppText,
  getLocalToday,
  getWhatsAppUrl,
  makeId,
  matchesSmartSearch,
} from '../lib/utils';
import { exportToExcel } from '../lib/excelAndPdf';
import { PrintPreviewModal } from '../components/ui/PrintPreviewModal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';

interface VisitsViewProps {
  preselectedDoctor?: Doctor | null;
  onClearPreselected?: () => void;
}

export const VisitsView: React.FC<VisitsViewProps> = ({
  preselectedDoctor,
  onClearPreselected,
}) => {
  const { data, addVisit, deleteVisit, showToast } = useWorkspace();
  const isEn = data.settings.lang === 'en';
  const today = getLocalToday();

  const [vDate, setVDate] = useState(today);
  const [vDoctorId, setVDoctorId] = useState('');
  const [vProduct, setVProduct] = useState('');
  const [vSamples, setVSamples] = useState('2');
  const [vUnits, setVUnits] = useState('0');
  const [vNotes, setVNotes] = useState('');
  const [listening, setListening] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [restoreOnDelete, setRestoreOnDelete] = useState(true);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [visitSearch, setVisitSearch] = useState('');
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const visibleDoctors = useMemo(() => {
    const hidden = new Set(data.settings.hiddenSpecialties || []);
    const list = data.doctors.filter((d) => !hidden.has((d.specialty || 'غير محدد').trim()));
    return list.length ? list : data.doctors;
  }, [data.doctors, data.settings.hiddenSpecialties]);

  useEffect(() => {
    if (preselectedDoctor) {
      setVDoctorId(preselectedDoctor.id);
      setVDate(today);
      onClearPreselected?.();
    } else if (!vDoctorId && visibleDoctors.length) {
      setVDoctorId(visibleDoctors[0].id);
    }
  }, [preselectedDoctor, visibleDoctors, vDoctorId, today, onClearPreselected]);

  useEffect(() => {
    if (!vProduct && data.products.length) setVProduct(data.products[0].name);
  }, [data.products, vProduct]);

  const toggleDictation = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };

    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) {
      showToast(isEn ? 'Voice dictation not supported here.' : 'الإملاء الصوتي غير مدعوم في هذا المتصفح.');
      return;
    }

    try {
      const rec = new SpeechCtor();
      rec.lang = isEn ? 'en-US' : 'ar-IQ';
      rec.continuous = false;
      rec.interimResults = false;
      rec.onresult = (e) => {
        const transcript = e.results?.[0]?.[0]?.transcript || '';
        if (transcript) setVNotes((prev) => (prev ? `${prev} ${transcript}` : transcript));
      };
      rec.onerror = () => {
        setListening(false);
        showToast(isEn ? 'Voice capture error.' : 'تعذر التقاط الصوت — تأكد من إذن الميكروفون.');
      };
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      showToast(isEn ? 'Could not start microphone.' : 'تعذر تشغيل الميكروفون.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const doc = data.doctors.find((d) => d.id === vDoctorId);
    if (!doc) {
      showToast(isEn ? 'Add a doctor first.' : 'أضف طبيباً أولاً في دليل الأطباء.');
      return;
    }
    const product = vProduct || data.products[0]?.name || 'عام';
    addVisit({
      id: makeId('vis'),
      date: vDate || today,
      doctorId: doc.id,
      doctor: doc.name,
      specialty: doc.specialty || '',
      cls: doc.cls || '',
      region: doc.region || '',
      product,
      samples: Math.max(0, Number(vSamples || 0)),
      units: Math.max(0, Number(vUnits || 0)),
      notes: vNotes.trim(),
    });
    setVNotes('');
    setVUnits('0');
    showToast(isEn ? 'Visit saved.' : 'تم حفظ الزيارة وخصم العينات تلقائياً.');
  };

  const targetVisit = deleteTargetId ? data.visits.find((v) => v.id === deleteTargetId) : null;
  const filteredVisits = useMemo(
    () =>
      data.visits.filter((v) =>
        matchesSmartSearch([v.doctor, v.specialty, v.product, v.notes, v.date, v.region], visitSearch)
      ),
    [data.visits, visitSearch]
  );

  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isEn ? 'Log Field Visit' : 'تسجيل زيارة'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isEn
                ? 'Updates last visit date, notes, and deducts samples automatically.'
                : 'يحدّث آخر زيارة وملاحظات الطبيب ويخصم العينات من المخزون.'}
            </p>
          </div>
          <button
            type="button"
            onClick={toggleDictation}
            className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
              listening
                ? 'bg-rose-600 text-white'
                : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span>{listening ? (isEn ? 'Stop' : 'إيقاف') : isEn ? 'Voice note' : 'إملاء صوتي'}</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Visit date' : 'تاريخ الزيارة'}
              </label>
              <input
                type="date"
                required
                value={vDate}
                onChange={(e) => setVDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Doctor' : 'اسم الطبيب'}
              </label>
              <select
                required
                value={vDoctorId}
                onChange={(e) => setVDoctorId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {visibleDoctors.length === 0 && (
                  <option value="">{isEn ? 'Add a doctor first' : 'أضف طبيباً أولاً'}</option>
                )}
                {visibleDoctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} {d.specialty ? `— ${d.specialty}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Product' : 'الصنف الدوائي'}
              </label>
              <select
                value={vProduct}
                onChange={(e) => setVProduct(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {data.products.length === 0 && <option value="عام">{isEn ? 'General' : 'عام'}</option>}
                {data.products.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name} ({isEn ? 'Stock' : 'عينات'}: {p.stock})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Samples given' : 'العينات الموزّعة'}
              </label>
              <input
                type="number"
                min={0}
                value={vSamples}
                onChange={(e) => setVSamples(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Order (boxes)' : 'الطلبية (علبة)'}
              </label>
              <input
                type="number"
                min={0}
                value={vUnits}
                onChange={(e) => setVUnits(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors"
              >
                {isEn ? 'Save Visit' : 'حفظ الزيارة'}
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {isEn ? 'Visit notes' : 'ملاحظات الزيارة'}
            </label>
            <textarea
              rows={3}
              value={vNotes}
              onChange={(e) => setVNotes(e.target.value)}
              placeholder={
                isEn
                  ? 'Key discussion points or follow-up requests...'
                  : 'اكتب أبرز نقاط النقاش وطلبات الطبيب...'
              }
              className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm outline-none focus:border-teal-600"
            />
          </div>
        </form>
      </section>

      {/* Visits Log */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isEn ? 'Visits Log' : 'سجل الزيارات'} ({data.visits.length})
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!data.visits.length) {
                  showToast(isEn ? 'No visits to export.' : 'لا توجد زيارات للتصدير.');
                  return;
                }
                exportToExcel(
                  `visits_${today}.xlsx`,
                  'سجل الزيارات',
                  ['التاريخ', 'اسم الطبيب', 'الاختصاص', 'الصنف', 'العينات', 'الطلبية', 'الملاحظات'],
                  data.visits.map((v) => [
                    v.date,
                    v.doctor,
                    v.specialty || '',
                    v.product,
                    v.samples,
                    v.units,
                    v.notes || '',
                  ])
                );
                showToast(isEn ? 'Excel exported.' : 'تم تصدير سجل الزيارات بصيغة Excel.');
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

        {data.visits.length > 0 && (
          <div className="relative mb-3">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
            <input
              type="search"
              value={visitSearch}
              onChange={(e) => setVisitSearch(e.target.value)}
              placeholder={isEn ? 'Smart search visits...' : 'بحث ذكي في الزيارات (الطبيب، الصنف، الملاحظات)...'}
              className="w-full min-h-[42px] pr-9 pl-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
        )}

        {filteredVisits.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
            {data.visits.length === 0
              ? isEn
                ? 'No visits recorded yet.'
                : 'لا توجد زيارات مسجلة بعد.'
              : isEn
                ? 'No matching visits.'
                : 'لا توجد زيارات مطابقة للبحث.'}
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full min-w-[640px] text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400 text-xs">
                  <th className="p-3 text-right font-semibold">{isEn ? 'Date' : 'التاريخ'}</th>
                  <th className="p-3 text-right font-semibold">{isEn ? 'Doctor' : 'الطبيب'}</th>
                  <th className="p-3 text-right font-semibold">{isEn ? 'Product' : 'الصنف'}</th>
                  <th className="p-3 text-right font-semibold">{isEn ? 'Samples' : 'عينات'}</th>
                  <th className="p-3 text-right font-semibold">{isEn ? 'Order' : 'طلبية'}</th>
                  <th className="p-3 text-right font-semibold">{isEn ? 'Notes' : 'الملاحظات'}</th>
                  <th className="p-3 text-right font-semibold">{isEn ? 'Actions' : 'إجراء'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredVisits.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="p-3 font-mono tabular-nums whitespace-nowrap">{v.date}</td>
                    <td className="p-3 font-semibold text-slate-900 dark:text-slate-100">
                      {v.doctor}
                    </td>
                    <td className="p-3">{v.product}</td>
                    <td className="p-3 font-mono tabular-nums">{v.samples}</td>
                    <td className="p-3 font-mono tabular-nums">{v.units}</td>
                    <td className="p-3 max-w-[220px] truncate">{v.notes || '—'}</td>
                    <td className="p-3">
                      <div className="flex items-center gap-1.5">
                        <a
                          href={getWhatsAppUrl(buildVisitWhatsAppText(v), data.settings.supervisorWa)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                          title={isEn ? 'Share via WhatsApp' : 'مشاركة عبر واتساب'}
                        >
                          <MessageCircle className="w-4 h-4" />
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setRestoreOnDelete(true);
                            setDeleteTargetId(v.id);
                          }}
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          title={isEn ? 'Delete' : 'حذف'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <PrintPreviewModal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        title={isEn ? `Visits Report (${today})` : `سجل الزيارات (${today})`}
        subtitle={`${data.visits.length} ${isEn ? 'records' : 'زيارة'}`}
        headers={['التاريخ', 'الطبيب', 'الصنف', 'عينات', 'طلبية', 'الملاحظات']}
        rows={data.visits.map((v) => [
          v.date,
          v.doctor,
          v.product,
          v.samples,
          v.units,
          v.notes || '',
        ])}
      />

      <ConfirmDialog
        open={!!targetVisit}
        title={isEn ? 'Delete Visit' : 'حذف الزيارة'}
        message={
          targetVisit
            ? isEn
              ? `Move visit for "${targetVisit.doctor}" (${targetVisit.date}) to trash?`
              : `نقل زيارة "${targetVisit.doctor}" (${targetVisit.date}) إلى المحذوفات؟`
            : ''
        }
        confirmLabel={isEn ? 'Move to Trash' : 'نقل للمحذوفات'}
        cancelLabel={isEn ? 'Cancel' : 'إلغاء'}
        onConfirm={() => {
          if (targetVisit) {
            deleteVisit(targetVisit.id, restoreOnDelete);
            showToast(
              restoreOnDelete && targetVisit.samples > 0
                ? 'تم حذف الزيارة وإرجاع العينات إلى المخزون.'
                : 'تم نقل الزيارة إلى المحذوفات.'
            );
          }
          setDeleteTargetId(null);
        }}
        onCancel={() => setDeleteTargetId(null)}
      />
    </div>
  );
};
