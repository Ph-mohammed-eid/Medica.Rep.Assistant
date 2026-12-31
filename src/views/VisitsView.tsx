import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  MessageCircle,
  Mic,
  MicOff,
  Minus,
  Plus,
  Printer,
  Search,
  Trash2,
} from 'lucide-react';
import type { Doctor } from '../types';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  buildVisitWhatsAppText,
  getLocalToday,
  getWhatsAppUrl,
  makeId,
  matchesSmartSearch,
  offsetLocalDays,
} from '../lib/utils';
import { exportToExcel } from '../lib/excelAndPdf';
import { PrintPreviewModal } from '../components/ui/PrintPreviewModal';
import { Modal } from '../components/ui/Modal';

interface VisitsViewProps {
  preselectedDoctor?: Doctor | null;
  onClearPreselected?: () => void;
}

type DateFilter = 'all' | 'today' | 'week' | 'month';

const QUICK_NOTE_CHIPS_AR = [
  'زيارة روتينية',
  'الطبيب مشغول',
  'طلب عينات',
  'متابعة سعر',
  'وعد بوصفة',
];
const QUICK_NOTE_CHIPS_EN = [
  'Routine visit',
  'Doctor busy',
  'Requested samples',
  'Price follow-up',
  'Promised Rx',
];

export const VisitsView: React.FC<VisitsViewProps> = ({
  preselectedDoctor,
  onClearPreselected,
}) => {
  const { data, addVisit, deleteVisit, setDraftDirty, showToast } = useWorkspace();
  const isEn = data.settings.lang === 'en';
  const today = getLocalToday();
  const weekStart = offsetLocalDays(-6);
  const monthPrefix = today.slice(0, 7);

  const [vDate, setVDate] = useState(today);
  const [vDoctorId, setVDoctorId] = useState('');
  const [docSearch, setDocSearch] = useState('');
  const [vProduct, setVProduct] = useState('');
  const [vSamples, setVSamples] = useState('2');
  const [vUnits, setVUnits] = useState('0');
  const [vNotes, setVNotes] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [dictationHint, setDictationHint] = useState<string | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [restoreOnDelete, setRestoreOnDelete] = useState(true);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [visitSearch, setVisitSearch] = useState('');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const recognitionRef = useRef<{ stop: () => void; abort?: () => void } | null>(null);
  const notesRef = useRef<HTMLTextAreaElement | null>(null);
  const manualStopRef = useRef(false);
  const lastFinalChunkRef = useRef('');
  const langIdxRef = useRef(0);

  const visibleDoctors = useMemo(() => {
    const hidden = new Set(data.settings.hiddenSpecialties || []);
    const list = data.doctors.filter((d) => !hidden.has((d.specialty || 'غير محدد').trim()));
    return list.length ? list : data.doctors;
  }, [data.doctors, data.settings.hiddenSpecialties]);

  const pickerDoctors = useMemo(() => {
    if (!docSearch.trim()) return visibleDoctors;
    const hits = visibleDoctors.filter((d) =>
      matchesSmartSearch([d.name, d.specialty, d.pharmacy, d.region], docSearch)
    );
    const selected = visibleDoctors.find((d) => d.id === vDoctorId);
    if (selected && !hits.some((h) => h.id === selected.id)) return [selected, ...hits];
    return hits;
  }, [visibleDoctors, docSearch, vDoctorId]);

  useEffect(() => {
    if (preselectedDoctor) {
      setVDoctorId(preselectedDoctor.id);
      setDocSearch('');
      setVDate(today);
      onClearPreselected?.();
    } else if (!vDoctorId && visibleDoctors.length) {
      setVDoctorId(visibleDoctors[0].id);
    }
  }, [preselectedDoctor, visibleDoctors, vDoctorId, today, onClearPreselected]);

  useEffect(() => {
    if (!vProduct && data.products.length) setVProduct(data.products[0].name);
  }, [data.products, vProduct]);

  useEffect(() => {
    const dirty = Boolean(vNotes.trim() || Number(vUnits || 0) > 0 || vDate !== today);
    setDraftDirty('visitForm', dirty);
  }, [vNotes, vUnits, vDate, today, setDraftDirty]);

  useEffect(() => {
    return () => {
      setDraftDirty('visitForm', false);
      manualStopRef.current = true;
      try {
        recognitionRef.current?.abort?.();
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
      recognitionRef.current = null;
    };
  }, [setDraftDirty]);

  const stopDictation = () => {
    manualStopRef.current = true;
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore stop errors
    }
    setListening(false);
    setInterimText('');
  };

  const toggleDictation = () => {
    type SpeechRecInstance = {
      lang: string;
      continuous: boolean;
      interimResults: boolean;
      maxAlternatives?: number;
      onresult: (e: {
        resultIndex?: number;
        results: ArrayLike<{ isFinal?: boolean; 0: { transcript: string } }>;
      }) => void;
      onerror: (e: { error?: string }) => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
      abort?: () => void;
    };
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };

    if (listening) {
      stopDictation();
      return;
    }

    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) {
      const msg = isEn
        ? 'Browser voice dictation unavailable — use the microphone icon on your phone keyboard.'
        : 'الإملاء المباشر غير مدعوم في هذا المتصفح — اضغط أيقونة الميكروفون في لوحة مفاتيح هاتفك.';
      setDictationHint(msg);
      notesRef.current?.focus();
      showToast(msg);
      return;
    }

    if (!window.isSecureContext) {
      const msg = isEn
        ? 'Microphone requires a secure HTTPS connection — use your keyboard mic instead.'
        : 'الميكروفون يتطلب اتصالاً آمناً (HTTPS) — استخدم ميكروفون الكيبورد.';
      setDictationHint(msg);
      notesRef.current?.focus();
      showToast(msg);
      return;
    }

    const langs = isEn ? ['en-US', 'en'] : ['ar-IQ', 'ar-SA', 'ar-EG', 'ar'];
    setDictationHint(null);
    manualStopRef.current = false;
    lastFinalChunkRef.current = '';
    langIdxRef.current = 0;

    const startWithLang = (idx: number) => {
      try {
        const rec = new SpeechCtor();
        rec.lang = langs[idx];
        rec.continuous = true;
        rec.interimResults = true;
        if ('maxAlternatives' in rec) rec.maxAlternatives = 1;

        rec.onresult = (e) => {
          const startIdx = typeof e.resultIndex === 'number' ? e.resultIndex : 0;
          let finalAdded = '';
          let liveInterim = '';
          for (let i = startIdx; i < e.results.length; i++) {
            const res = e.results[i];
            const text = (res?.[0]?.transcript || '').trim();
            if (!text) continue;
            if (res.isFinal) {
              if (text !== lastFinalChunkRef.current) {
                finalAdded = finalAdded ? `${finalAdded} ${text}` : text;
                lastFinalChunkRef.current = text;
              }
            } else {
              liveInterim = liveInterim ? `${liveInterim} ${text}` : text;
            }
          }
          if (finalAdded) {
            setVNotes((prev) => (prev.trim() ? `${prev.trim()} ${finalAdded}` : finalAdded));
          }
          setInterimText(liveInterim);
        };

        rec.onerror = (e) => {
          if (recognitionRef.current !== rec) return;
          const code = e?.error || '';
          if (code === 'aborted' && manualStopRef.current) {
            setListening(false);
            setInterimText('');
            return;
          }
          if (code === 'language-not-supported' && idx + 1 < langs.length) {
            langIdxRef.current = idx + 1;
            recognitionRef.current = null;
            try {
              rec.abort?.();
            } catch {
              // Ignore abort errors
            }
            startWithLang(idx + 1);
            return;
          }
          setListening(false);
          setInterimText('');
          manualStopRef.current = true;
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            const msg = isEn
              ? 'Microphone permission denied — enable it in settings or use keyboard mic.'
              : 'تم رفض إذن الميكروفون — فعّله من إعدادات المتصفح أو استخدم ميكروفون الكيبورد.';
            setDictationHint(msg);
            notesRef.current?.focus();
            showToast(msg);
          } else if (code === 'audio-capture') {
            const msg = isEn
              ? 'No microphone detected on this device.'
              : 'لم يتم العثور على ميكروفون متاح في هذا الجهاز.';
            setDictationHint(msg);
            notesRef.current?.focus();
            showToast(msg);
          } else if (code === 'no-speech') {
            showToast(
              isEn
                ? 'No speech heard — try speaking closer to the mic.'
                : 'لم يُسمَع صوت — اقترب من الميكروفون وتحدث بوضوح.'
            );
          } else if (code === 'network') {
            const msg = isEn
              ? 'Voice dictation needs internet — type or tap the microphone icon on your phone keyboard.'
              : 'الإملاء الصوتي يحتاج إنترنت — يمكنك الكتابة الآن أو استخدام زر الميكروفون في كيبورد الهاتف.';
            setDictationHint(msg);
            notesRef.current?.focus();
            showToast(msg);
          } else {
            const msg = isEn
              ? 'Voice capture stopped — retry or use your keyboard microphone.'
              : 'توقف الإملاء الصوتي — أعد المحاولة أو استخدم ميكروفون الكيبورد.';
            setDictationHint(msg);
            notesRef.current?.focus();
            showToast(msg);
          }
        };

        rec.onend = () => {
          if (recognitionRef.current !== rec) return;
          setInterimText('');
          setListening(false);
          recognitionRef.current = null;
        };

        recognitionRef.current = rec;
        setListening(true);
        setInterimText('');
        rec.start();
      } catch {
        setListening(false);
        setInterimText('');
        const msg = isEn
          ? 'Could not start microphone — try again or use your keyboard mic.'
          : 'تعذر تشغيل الميكروفون — أعد المحاولة أو استخدم ميكروفون الكيبورد.';
        setDictationHint(msg);
        notesRef.current?.focus();
        showToast(msg);
      }
    };

    startWithLang(0);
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
    setVDate(today);
    setDocSearch('');
    setDictationHint(null);
    showToast(isEn ? 'Visit saved.' : 'تم حفظ الزيارة وخصم العينات تلقائياً.');
  };

  const targetVisit = deleteTargetId ? data.visits.find((v) => v.id === deleteTargetId) : null;

  const filteredVisits = useMemo(() => {
    return data.visits.filter((v) => {
      if (dateFilter === 'today' && v.date !== today) return false;
      if (dateFilter === 'week' && v.date < weekStart) return false;
      if (dateFilter === 'month' && !v.date.startsWith(monthPrefix)) return false;
      return matchesSmartSearch(
        [v.doctor, v.specialty, v.product, v.notes, v.date, v.region],
        visitSearch
      );
    });
  }, [data.visits, dateFilter, today, weekStart, monthPrefix, visitSearch]);

  const adjustSamples = (delta: number) => {
    const next = Math.max(0, Number(vSamples || 0) + delta);
    setVSamples(String(next));
  };

  const adjustUnits = (delta: number) => {
    const next = Math.max(0, Number(vUnits || 0) + delta);
    setVUnits(String(next));
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
        <div className="mb-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {isEn ? 'Log Field Visit' : 'تسجيل زيارة'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isEn
              ? 'Updates last visit date, notes, and deducts samples automatically.'
              : 'يحدّث آخر زيارة وملاحظات الطبيب ويخصم العينات من المخزون تلقائياً.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Step 1: Doctor (searchable) & Product */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Doctor' : 'اسم الطبيب'}
              </label>
              {visibleDoctors.length > 5 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
                  <input
                    type="search"
                    value={docSearch}
                    onChange={(e) => {
                      const q = e.target.value;
                      setDocSearch(q);
                      const first = visibleDoctors.find((d) =>
                        matchesSmartSearch([d.name, d.specialty, d.pharmacy, d.region], q)
                      );
                      if (first) setVDoctorId(first.id);
                    }}
                    placeholder={isEn ? 'Filter doctors...' : 'تصفية سريعة باسم الطبيب أو الصيدلية...'}
                    className="w-full min-h-[38px] pr-8 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs outline-none focus:border-teal-600"
                  />
                </div>
              )}
              <select
                required
                value={vDoctorId}
                onChange={(e) => setVDoctorId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                {pickerDoctors.length === 0 && (
                  <option value="">{isEn ? 'No matching doctor' : 'لا يوجد طبيب مطابق'}</option>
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
                    {p.name} ({isEn ? 'Stock' : 'متبقٍ'}: {p.stock})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Step 2: Fast-path Samples & Order steppers */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Samples given' : 'العينات الموزّعة'}
              </label>
              <div className="flex rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => adjustSamples(-1)}
                  className="min-w-[40px] min-h-[44px] flex items-center justify-center bg-slate-100 dark:bg-slate-700/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                  aria-label="إنقاص"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="number"
                  min={0}
                  value={vSamples}
                  onChange={(e) => setVSamples(e.target.value)}
                  className="flex-1 min-w-0 min-h-[44px] text-center bg-transparent text-sm font-mono font-semibold outline-none"
                />
                <button
                  type="button"
                  onClick={() => adjustSamples(1)}
                  className="min-w-[40px] min-h-[44px] flex items-center justify-center bg-slate-100 dark:bg-slate-700/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                  aria-label="زيادة"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Order (boxes)' : 'الطلبية (علبة)'}
              </label>
              <div className="flex rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => adjustUnits(-1)}
                  className="min-w-[40px] min-h-[44px] flex items-center justify-center bg-slate-100 dark:bg-slate-700/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                  aria-label="إنقاص"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="number"
                  min={0}
                  value={vUnits}
                  onChange={(e) => setVUnits(e.target.value)}
                  className="flex-1 min-w-0 min-h-[44px] text-center bg-transparent text-sm font-mono font-semibold outline-none"
                />
                <button
                  type="button"
                  onClick={() => adjustUnits(1)}
                  className="min-w-[40px] min-h-[44px] flex items-center justify-center bg-slate-100 dark:bg-slate-700/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                  aria-label="زيادة"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Step 3: One-tap quick note chips + Notes + Voice Dictation */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Visit notes' : 'ملاحظات الزيارة'}
              </label>
              <button
                type="button"
                onClick={toggleDictation}
                className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-xl text-xs font-semibold transition-colors ${
                  listening
                    ? 'bg-rose-600 text-white'
                    : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                <span>{listening ? (isEn ? 'Stop' : 'إيقاف') : isEn ? 'Voice note' : 'إملاء صوتي'}</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(isEn ? QUICK_NOTE_CHIPS_EN : QUICK_NOTE_CHIPS_AR).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() =>
                    setVNotes((prev) => {
                      const trimmed = prev.trim();
                      if (!trimmed) return chip;
                      if (trimmed.includes(chip)) return prev;
                      return `${trimmed} • ${chip}`;
                    })
                  }
                  className="min-h-[32px] px-2.5 rounded-xl bg-slate-100 hover:bg-teal-50 dark:bg-slate-800 dark:hover:bg-teal-950/40 text-slate-700 hover:text-teal-800 dark:text-slate-200 dark:hover:text-teal-300 text-xs font-medium border border-slate-200/80 dark:border-slate-700 transition-colors"
                >
                  + {chip}
                </button>
              ))}
            </div>
            <textarea
              ref={notesRef}
              rows={3}
              value={vNotes}
              onChange={(e) => {
                setVNotes(e.target.value);
                if (dictationHint) setDictationHint(null);
              }}
              placeholder={
                isEn
                  ? 'Key discussion points or follow-up requests...'
                  : 'اكتب أبرز نقاط النقاش وطلبات الطبيب...'
              }
              className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm outline-none focus:border-teal-600"
            />
            {listening && (
              <p className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse shrink-0" />
                <span className="truncate">
                  {interimText || (isEn ? 'Listening... speak now' : 'جاري الاستماع... تحدث الآن ثم اضغط إيقاف')}
                </span>
              </p>
            )}
            {!listening && dictationHint && (
              <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl px-3 py-2 leading-relaxed">
                {dictationHint}
              </p>
            )}
          </div>

          {/* Progressive Disclosure: Extra Details (Visit Date) */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setDetailsOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-teal-700 dark:hover:text-teal-300"
            >
              {detailsOpen ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              <span>
                {isEn ? 'Additional details' : 'تفاصيل إضافية'}{' '}
                <span className="font-mono text-slate-500">({vDate})</span>
              </span>
            </button>
            {detailsOpen && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 max-w-xs space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Visit date' : 'تاريخ الزيارة'}
                </label>
                <input
                  type="date"
                  required
                  value={vDate}
                  onChange={(e) => setVDate(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
            )}
          </div>

          {/* Step 4: Save Button firmly at the bottom after all inputs */}
          <button
            type="submit"
            className="w-full sm:w-auto sm:min-w-[200px] min-h-[46px] px-6 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold transition-colors"
          >
            {isEn ? 'Save Visit' : 'حفظ الزيارة'}
          </button>
        </form>
      </section>

      {/* Visits Log */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {isEn ? 'Visits Log' : 'سجل الزيارات'} ({filteredVisits.length})
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!filteredVisits.length) {
                  showToast(isEn ? 'No visits to export.' : 'لا توجد زيارات للتصدير.');
                  return;
                }
                exportToExcel(
                  `visits_${today}.xlsx`,
                  'سجل الزيارات',
                  ['التاريخ', 'اسم الطبيب', 'الاختصاص', 'الصنف', 'العينات', 'الطلبية', 'الملاحظات'],
                  filteredVisits.map((v) => [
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
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={() => setPrintOpen(true)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <Printer className="w-4 h-4" />
              <span>PDF</span>
            </button>
          </div>
        </div>

        {data.visits.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', isEn ? 'All' : 'الكل'],
                  ['today', isEn ? 'Today' : 'اليوم'],
                  ['week', isEn ? '7 days' : 'آخر 7 أيام'],
                  ['month', isEn ? 'This month' : 'هذا الشهر'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDateFilter(id)}
                  className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold transition-colors ${
                    dateFilter === id
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
              <input
                type="search"
                value={visitSearch}
                onChange={(e) => setVisitSearch(e.target.value)}
                placeholder={
                  isEn
                    ? 'Smart search visits...'
                    : 'بحث ذكي في الزيارات (الطبيب، الصنف، الملاحظات)...'
                }
                className="w-full min-h-[42px] pr-9 pl-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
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
          <>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-2.5">
              {filteredVisits.map((v) => (
                <div
                  key={v.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {v.doctor}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {v.product}
                        {v.specialty ? ` · ${v.specialty}` : ''}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                      {v.date}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                    <span>
                      {isEn ? 'Samples:' : 'عينات:'}{' '}
                      <strong className="font-mono">{v.samples}</strong>
                    </span>
                    <span>
                      {isEn ? 'Order:' : 'طلبية:'}{' '}
                      <strong className="font-mono">{v.units}</strong>
                    </span>
                  </div>
                  {v.notes && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {v.notes}
                    </p>
                  )}
                  <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <a
                      href={getWhatsAppUrl(buildVisitWhatsAppText(v), data.settings.supervisorWa)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-semibold"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Share' : 'واتساب'}</span>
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
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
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
          </>
        )}
      </section>

      <PrintPreviewModal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        title={isEn ? `Visits Report (${today})` : `سجل الزيارات (${today})`}
        subtitle={`${filteredVisits.length} ${isEn ? 'records' : 'زيارة'}`}
        headers={['التاريخ', 'الطبيب', 'الصنف', 'عينات', 'طلبية', 'الملاحظات']}
        rows={filteredVisits.map((v) => [
          v.date,
          v.doctor,
          v.product,
          v.samples,
          v.units,
          v.notes || '',
        ])}
      />

      <Modal
        open={!!targetVisit}
        onClose={() => setDeleteTargetId(null)}
        title={isEn ? 'Delete Visit' : 'حذف الزيارة'}
        maxWidth="max-w-sm"
      >
        {targetVisit && (
          <div className="space-y-4 text-sm">
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
              {isEn
                ? `Move visit for "${targetVisit.doctor}" (${targetVisit.date}) to trash?`
                : `نقل زيارة "${targetVisit.doctor}" (${targetVisit.date}) إلى سلة المحذوفات؟`}
            </p>
            {targetVisit.samples > 0 && (
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl">
                <input
                  type="checkbox"
                  checked={restoreOnDelete}
                  onChange={(e) => setRestoreOnDelete(e.target.checked)}
                />
                <span>
                  {isEn
                    ? `Return ${targetVisit.samples} samples back to stock`
                    : `إرجاع العينات (${targetVisit.samples}) إلى المخزون تلقائياً`}
                </span>
              </label>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTargetId(null)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                {isEn ? 'Cancel' : 'إلغاء'}
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteVisit(targetVisit.id, restoreOnDelete);
                  showToast(
                    restoreOnDelete && targetVisit.samples > 0
                      ? 'تم حذف الزيارة وإرجاع العينات إلى المخزون.'
                      : 'تم نقل الزيارة إلى المحذوفات.'
                  );
                  setDeleteTargetId(null);
                }}
                className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                {isEn ? 'Move to Trash' : 'نقل للمحذوفات'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
