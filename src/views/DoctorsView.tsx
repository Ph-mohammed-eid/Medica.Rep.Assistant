import React, { useMemo, useRef, useState } from 'react';
import {
  CalendarPlus,
  ChevronDown,
  Download,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  LocateFixed,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Phone,
  Plus,
  Printer,
  Search,
  Sparkles,
  Stethoscope,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ClassOption, ColorOption, Doctor, DoctorSortMode } from '../types';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  buildDoctorWhatsAppText,
  daysBetween,
  extractCoordsWithMeta,
  extractExactCoords,
  getDoctorMapsUrl,
  getLocalToday,
  getWhatsAppUrl,
  isShortMapsUrl,
  makeId,
  matchesSmartSearch,
  normalizeMapInput,
  resolveShortMapUrl,
} from '../lib/utils';
import {
  downloadDoctorsTemplate,
  exportToExcel,
  parseDoctorsSpreadsheet,
} from '../lib/excelAndPdf';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { PrintPreviewModal } from '../components/ui/PrintPreviewModal';

interface DoctorsViewProps {
  onStartVisit: (doctor: Doctor) => void;
  onOpenOnMap: (doctor: Doctor) => void;
}

const TONE_SWATCH: Record<ColorOption['tone'], string> = {
  red: 'bg-rose-500',
  yellow: 'bg-amber-400',
  green: 'bg-emerald-500',
  blue: 'bg-sky-500',
  teal: 'bg-teal-500',
};

const EMPTY_FORM = {
  id: '',
  name: '',
  specialty: '',
  pharmacy: '',
  district: '',
  mainStreet: '',
  subStreet: '',
  cls: '',
  color: '',
  workPhone: '',
  phone: '',
  mapLink: '',
  coords: '',
  lastNote: '',
};

const CLASS_RANK: Record<string, number> = {
  'A+': 1,
  A: 2,
  'A-C': 3,
  B: 4,
  'B-C': 5,
  C: 6,
  D: 7,
};

export const DoctorsView: React.FC<DoctorsViewProps> = ({ onStartVisit, onOpenOnMap }) => {
  const {
    data,
    isOnline,
    upsertDoctor,
    deleteDoctor,
    importDoctors,
    clearAllDoctors,
    upsertPlanEntry,
    setClassOptions,
    setColorOptions,
    updateSettings,
    showToast,
  } = useWorkspace();

  const isEn = data.settings.lang === 'en';
  const today = getLocalToday();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [queryText, setQueryText] = useState('');
  const [sortBy, setSortBy] = useState<DoctorSortMode>(data.settings.doctorSort || 'default');
  const [classFilter, setClassFilter] = useState('');
  const [specFilter, setSpecFilter] = useState('');
  const [visitFilter, setVisitFilter] = useState<'all' | 'never' | 'overdue'>('all');
  const [toolsOpen, setToolsOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [resolving, setResolving] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [coordsPrecision, setCoordsPrecision] = useState<'exact' | 'approx' | null>(null);

  const [detailDoc, setDetailDoc] = useState<Doctor | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Doctor | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);

  // Import merge vs replace dialog
  const [pendingImport, setPendingImport] = useState<Doctor[] | null>(null);

  // Inline Class / Color option editors
  const [editClassesOpen, setEditClassesOpen] = useState(false);
  const [newClassVal, setNewClassVal] = useState('');
  const [newClassLabel, setNewClassLabel] = useState('');
  const [editColorsOpen, setEditColorsOpen] = useState(false);
  const [newColorVal, setNewColorVal] = useState('');
  const [newColorLabel, setNewColorLabel] = useState('');
  const [newColorTone, setNewColorTone] = useState<ColorOption['tone']>('teal');

  const colorToneMap = useMemo(() => {
    const m = new Map<string, ColorOption['tone']>();
    data.colorOptions.forEach((c) => m.set(c.value, c.tone));
    return m;
  }, [data.colorOptions]);

  const hiddenSpecs = useMemo(
    () => new Set(data.settings.hiddenSpecialties || []),
    [data.settings.hiddenSpecialties]
  );

  const specialties = useMemo(() => {
    const s = new Set<string>();
    data.doctors.forEach((d) => {
      const sp = (d.specialty || '').trim();
      if (sp && !hiddenSpecs.has(sp)) s.add(sp);
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [data.doctors, hiddenSpecs]);

  const revisitLimit = Number(data.settings.revisitDays || 14);

  const filteredDoctors = useMemo(() => {
    const list = data.doctors.filter((d) => {
      if (hiddenSpecs.has((d.specialty || 'غير محدد').trim())) return false;
      if (classFilter && (d.cls || '') !== classFilter) return false;
      if (specFilter && (d.specialty || '').trim() !== specFilter) return false;
      if (visitFilter === 'never' && (d.lastVisit || Number(d.visits || 0) > 0)) return false;
      if (visitFilter === 'overdue') {
        if (!d.lastVisit) return true;
        if (daysBetween(d.lastVisit, today) <= revisitLimit) return false;
      }
      if (!queryText.trim()) return true;
      return matchesSmartSearch(
        [
          d.name,
          d.specialty,
          d.pharmacy,
          d.district,
          d.mainStreet,
          d.subStreet,
          d.region,
          d.cls,
          d.color,
          d.workPhone,
          d.phone,
          d.lastNote,
        ],
        queryText
      );
    });

    const sorted = [...list];
    if (sortBy === 'name') {
      sorted.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    } else if (sortBy === 'cls') {
      sorted.sort((a, b) => (CLASS_RANK[a.cls || ''] || 99) - (CLASS_RANK[b.cls || ''] || 99));
    } else if (sortBy === 'specialty') {
      sorted.sort((a, b) => (a.specialty || '').localeCompare(b.specialty || '', 'ar'));
    } else if (sortBy === 'oldest') {
      sorted.sort((a, b) => (a.lastVisit || '').localeCompare(b.lastVisit || ''));
    }
    return sorted;
  }, [data.doctors, hiddenSpecs, classFilter, specFilter, visitFilter, today, revisitLimit, queryText, sortBy]);

  const hiddenCount = data.doctors.filter((d) =>
    hiddenSpecs.has((d.specialty || 'غير محدد').trim())
  ).length;

  const openAdd = () => {
    setForm({
      ...EMPTY_FORM,
      district: data.settings.defaultDistrict || '',
    });
    setFormOpen(true);
  };

  const openEdit = (d: Doctor) => {
    setForm({
      id: d.id,
      name: d.name || '',
      specialty: d.specialty || '',
      pharmacy: d.pharmacy || '',
      district: d.district || '',
      mainStreet: d.mainStreet || '',
      subStreet: d.subStreet || '',
      cls: d.cls || '',
      color: d.color || '',
      workPhone: d.workPhone || '',
      phone: d.phone || '',
      mapLink: d.mapLink || '',
      coords: d.coords || '',
      lastNote: d.lastNote || '',
    });
    setDetailDoc(null);
    setFormOpen(true);
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      showToast(isEn ? 'GPS unavailable on this device.' : 'خدمة تحديد الموقع غير متوفرة.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = `${pos.coords.latitude.toFixed(6)},${pos.coords.longitude.toFixed(6)}`;
        setForm((prev) => ({
          ...prev,
          coords,
          mapLink: prev.mapLink || `https://www.google.com/maps?q=${coords}`,
        }));
        setGpsLoading(false);
        showToast(isEn ? 'Current location captured.' : 'تم التقاط الإحداثيات الحالية بنجاح.');
      },
      () => {
        setGpsLoading(false);
        showToast(
          isEn
            ? 'Could not read GPS — allow location permission.'
            : 'تعذر قراءة الموقع — تأكد من منح إذن GPS.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const runResolveValue = async (rawInput: string, silentIfUnchanged = false) => {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      if (!silentIfUnchanged) {
        showToast(isEn ? 'Paste a Google Maps link first.' : 'ألصق رابط خرائط كوكل أولاً.');
      }
      return;
    }
    const normalized = normalizeMapInput(trimmed);
    const direct = extractCoordsWithMeta(trimmed);
    if (direct) {
      setForm((prev) => ({
        ...prev,
        coords: direct.coords,
        mapLink: /^https?:\/\//i.test(normalized) ? normalized : prev.mapLink || trimmed,
      }));
      setCoordsPrecision('exact');
      const srcLabel =
        direct.source === 'dms'
          ? 'DMS'
          : direct.source === 'pluscode'
            ? 'Plus Code'
            : 'GPS';
      showToast(
        isEn
          ? `Coordinates extracted (${srcLabel}): ${direct.coords}`
          : `تم استخراج الإحداثيات الدقيقة (${srcLabel}): ${direct.coords}`
      );
      return;
    }
    if (!isOnline) {
      if (!silentIfUnchanged) {
        showToast(
          isEn
            ? 'Internet needed to expand short links.'
            : 'يلزم توفر الإنترنت لفك الروابط المختصرة.'
        );
      }
      return;
    }
    const hint = [form.pharmacy, form.mainStreet, form.district].filter(Boolean).join(' ');
    setResolving(true);
    const res = await resolveShortMapUrl(trimmed, hint);
    setResolving(false);
    if (res.coords) {
      setForm((prev) => ({
        ...prev,
        coords: res.coords || prev.coords,
        mapLink: res.resolvedUrl || normalized || prev.mapLink,
      }));
      setCoordsPrecision(res.precision || 'exact');
      if (res.precision === 'approx') {
        showToast(
          isEn
            ? `Approximate location found: ${res.coords}`
            : `تم العثور على موقع تقريبي (${res.coords}) — يُرجى مراجعة الدبوس على الخريطة.`
        );
      } else {
        showToast(
          isEn
            ? `Exact location resolved: ${res.coords}`
            : `تم فك الرابط وحفظ خط الطول والعرض بدقة: ${res.coords}`
        );
      }
    } else {
      if (res.resolvedUrl && /^https?:\/\//i.test(res.resolvedUrl)) {
        setForm((prev) => ({ ...prev, mapLink: res.resolvedUrl || normalized }));
      }
      if (!silentIfUnchanged) {
        showToast(res.error || (isEn ? 'Could not resolve link.' : 'تعذر فك الرابط المختصر.'));
      }
    }
  };

  const handleResolveLink = async () => {
    await runResolveValue(form.mapLink, false);
  };

  const handleSaveDoctor = (e: React.FormEvent) => {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) {
      showToast(isEn ? 'Doctor name is required.' : 'يرجى إدخال اسم الطبيب.');
      return;
    }
    const existing = form.id ? data.doctors.find((d) => d.id === form.id) : null;
    const extracted = extractExactCoords(form.coords) || extractExactCoords(form.mapLink) || '';
    const region = [form.district, form.mainStreet, form.subStreet]
      .map((x) => x.trim())
      .filter(Boolean)
      .join(' - ');

    upsertDoctor({
      id: existing?.id || makeId('doc'),
      serial: existing?.serial || '',
      name,
      specialty: form.specialty.trim(),
      medicalCategory: form.specialty.trim(),
      pharmacy: form.pharmacy.trim(),
      district: form.district.trim(),
      mainStreet: form.mainStreet.trim(),
      subStreet: form.subStreet.trim(),
      branch: existing?.branch || '',
      region,
      cls: form.cls.trim(),
      color: form.color.trim(),
      rawType: existing?.rawType || '',
      mapLink: normalizeMapInput(form.mapLink),
      coords: extracted,
      workPhone: form.workPhone.trim(),
      phone: form.phone.trim(),
      lastNote: form.lastNote.trim(),
      lastVisit: existing?.lastVisit || '',
      visits: existing?.visits || 0,
    });
    setFormOpen(false);
    showToast(existing ? 'تم تحديث بيانات الطبيب.' : 'تمت إضافة الطبيب إلى الدليل.');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await parseDoctorsSpreadsheet(file);
      if (!parsed.length) {
        showToast(
          isEn
            ? 'No doctor rows detected in file.'
            : 'لم يتم العثور على صفوف أطباء واضحة داخل الملف.'
        );
        return;
      }
      if (data.doctors.length > 0) {
        setPendingImport(parsed);
      } else {
        importDoctors(parsed, 'replace');
        showToast(`تم استيراد ${parsed.length} طبيباً بنجاح.`);
      }
    } catch {
      showToast(isEn ? 'Failed to read spreadsheet.' : 'تعذر قراءة ملف Excel / CSV.');
    }
  };

  const handleExport = () => {
    if (!filteredDoctors.length) {
      showToast(isEn ? 'No doctors to export.' : 'لا توجد بيانات أطباء للتصدير.');
      return;
    }
    exportToExcel(
      `doctors_${today}.xlsx`,
      'دليل الأطباء',
      [
        'اسم الطبيب',
        'الاختصاص',
        'الصيدلية',
        'القضاء',
        'المنطقة / الشارع',
        'الفرع',
        'الصنف',
        'اللون',
        'هاتف العمل',
        'هاتف شخصي',
        'رابط الخريطة',
        'الإحداثيات',
        'آخر زيارة',
        'عدد الزيارات',
        'ملاحظات',
      ],
      filteredDoctors.map((d) => [
        d.name,
        d.specialty || '',
        d.pharmacy || '',
        d.district || '',
        d.mainStreet || '',
        d.subStreet || '',
        d.cls || '',
        d.color || '',
        d.workPhone || '',
        d.phone || '',
        d.mapLink || '',
        d.coords || '',
        d.lastVisit || '',
        d.visits || 0,
        d.lastNote || '',
      ])
    );
    showToast(isEn ? 'Doctors exported.' : 'تم تصدير دليل الأطباء بصيغة Excel.');
  };

  const handleAddToDailyPlan = (d: Doctor) => {
    upsertPlanEntry({
      id: makeId('pl'),
      period: 'daily',
      day: '',
      doctorId: d.id,
      doctor: d.name,
      product: data.products[0]?.name || '',
      date: today,
      samples: 2,
      note: '',
      done: false,
    });
    setDetailDoc(null);
    showToast(`تمت إضافة ${d.name} إلى خطة اليوم.`);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isEn ? 'Doctors Directory' : 'دليل الأطباء'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {isEn
                ? `${filteredDoctors.length} of ${data.doctors.length} shown`
                : `يظهر ${filteredDoctors.length} من أصل ${data.doctors.length} طبيباً`}
              {hiddenCount > 0 &&
                (isEn
                  ? ` (${hiddenCount} filtered by specialty)`
                  : ` (${hiddenCount} مخفي حسب الاختصاص)`)}
            </p>
          </div>
          <div className="flex items-center gap-2 relative">
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => void handleFileChange(e)}
            />
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold"
            >
              <Plus className="w-4 h-4" />
              <span>{isEn ? 'Add Doctor' : 'إضافة طبيب'}</span>
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setToolsOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <MoreHorizontal className="w-4 h-4" />
                <span>{isEn ? 'Tools' : 'أدوات'}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </button>
              {toolsOpen && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setToolsOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute left-0 mt-1.5 w-48 z-30 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-1.5 space-y-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setToolsOpen(false);
                        fileRef.current?.click();
                      }}
                      className="w-full min-h-[38px] px-3 rounded-xl flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-slate-800 dark:text-slate-100"
                    >
                      <Upload className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                      <span>{isEn ? 'Import Excel' : 'استيراد Excel'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setToolsOpen(false);
                        downloadDoctorsTemplate();
                      }}
                      className="w-full min-h-[38px] px-3 rounded-xl flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-slate-800 dark:text-slate-100"
                    >
                      <Download className="w-4 h-4 text-slate-500" />
                      <span>{isEn ? 'Download template' : 'تحميل قالب Excel'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setToolsOpen(false);
                        handleExport();
                      }}
                      className="w-full min-h-[38px] px-3 rounded-xl flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-emerald-700 dark:text-emerald-400"
                    >
                      <FileSpreadsheet className="w-4 h-4" />
                      <span>{isEn ? 'Export Excel' : 'تصدير Excel'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setToolsOpen(false);
                        setPrintOpen(true);
                      }}
                      className="w-full min-h-[38px] px-3 rounded-xl flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-slate-800 dark:text-slate-100"
                    >
                      <Printer className="w-4 h-4 text-slate-500" />
                      <span>{isEn ? 'Print PDF' : 'طباعة PDF'}</span>
                    </button>
                    {data.doctors.length > 0 && (
                      <div className="pt-1 mt-1 border-t border-slate-200 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => {
                            setToolsOpen(false);
                            setClearOpen(true);
                          }}
                          className="w-full min-h-[38px] px-3 rounded-xl flex items-center gap-2 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold text-rose-600 dark:text-rose-400"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>{isEn ? 'Clear all doctors' : 'مسح جميع الأطباء'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Quick Visit Status Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', isEn ? 'All' : 'الكل'],
              ['never', isEn ? 'Never visited' : 'لم يُزاروا'],
              ['overdue', isEn ? `Overdue (>${revisitLimit}d)` : `متأخرون (+${revisitLimit}ي)`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setVisitFilter(id)}
              className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold transition-colors ${
                visitFilter === id
                  ? id === 'all'
                    ? 'bg-teal-700 text-white'
                    : 'bg-rose-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Search + Specialty + Class + Sort */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <div className="relative sm:col-span-5">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
            <input
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder={
                isEn
                  ? 'Search name, pharmacy, street...'
                  : 'بحث ذكي بالاسم، الصيدلية، المنطقة...'
              }
              className="w-full min-h-[42px] pr-9 pl-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm outline-none focus:border-teal-600"
            />
          </div>
          <div className="sm:col-span-2">
            <select
              value={specFilter}
              onChange={(e) => setSpecFilter(e.target.value)}
              className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="">{isEn ? 'All specialties' : 'كل الاختصاصات'}</option>
              {specialties.map((sp) => (
                <option key={sp} value={sp}>
                  {sp}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="">{isEn ? 'All classes' : 'كل الأصناف'}</option>
              {data.classOptions
                .filter((c) => c.value)
                .map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <select
              value={sortBy}
              onChange={(e) => {
                const next = e.target.value as DoctorSortMode;
                setSortBy(next);
                updateSettings({ doctorSort: next });
              }}
              className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="default">{isEn ? 'Default order' : 'الترتيب الافتراضي'}</option>
              <option value="name">{isEn ? 'Name (A-Z)' : 'حسب الاسم'}</option>
              <option value="cls">{isEn ? 'By Class' : 'حسب الصنف (A+ → D)'}</option>
              <option value="specialty">{isEn ? 'By Specialty' : 'حسب الاختصاص'}</option>
              <option value="oldest">{isEn ? 'Least recently visited' : 'الأقدم زيارة أولاً'}</option>
            </select>
          </div>
        </div>
      </section>

      {/* Doctors list */}
      {filteredDoctors.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 py-14 px-4 text-center space-y-3">
          <Stethoscope className="w-9 h-9 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            {data.doctors.length === 0
              ? isEn
                ? 'Your doctor directory is empty. Add a doctor or import your Excel list.'
                : 'دليل الأطباء فارغ حالياً. أضف طبيباً يدوياً أو استورد ملف Excel الخاص بك.'
              : isEn
                ? 'No doctors match your search.'
                : 'لا توجد نتائج مطابقة للبحث أو الفلتر.'}
          </p>
          {data.doctors.length === 0 && (
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={openAdd}
                className="min-h-[44px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
              >
                {isEn ? 'Add first doctor' : 'إضافة أول طبيب'}
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold"
              >
                {isEn ? 'Import Excel' : 'استيراد من Excel'}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredDoctors.map((d) => {
            const tone = d.color ? colorToneMap.get(d.color) : undefined;
            const hasCoords = Boolean(d.coords || extractExactCoords(d.mapLink));
            return (
              <article
                key={d.id}
                onClick={() => setDetailDoc(d)}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 cursor-pointer hover:border-teal-500/60 dark:hover:border-teal-600/60 transition-colors flex flex-col gap-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {tone && (
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${TONE_SWATCH[tone]}`}
                          title={d.color}
                        />
                      )}
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {d.name}
                      </h3>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {[d.specialty, d.pharmacy].filter(Boolean).join(' • ') ||
                        (isEn ? 'No specialty set' : 'غير محدد')}
                    </p>
                  </div>
                  {d.cls && (
                    <span className="text-xs font-mono font-bold text-teal-700 dark:text-teal-300 shrink-0 tabular-nums">
                      {d.cls}
                    </span>
                  )}
                </div>

                {(d.region || d.mainStreet || d.district) && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 truncate flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{d.region || [d.district, d.mainStreet].filter(Boolean).join(' - ')}</span>
                  </p>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <span className="tabular-nums font-mono">
                    {d.lastVisit
                      ? `${isEn ? 'Last:' : 'آخر زيارة:'} ${d.lastVisit}`
                      : isEn
                        ? 'Never visited'
                        : 'لم يُزَر بعد'}
                  </span>
                  <div
                    className="flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onStartVisit(d)}
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40"
                      title={isEn ? 'Log visit' : 'تسجيل زيارة'}
                    >
                      <Stethoscope className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenOnMap(d)}
                      className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 ${
                        hasCoords ? 'text-sky-600 dark:text-sky-400' : 'text-slate-400'
                      }`}
                      title={isEn ? 'Show on map' : 'عرض على الخريطة'}
                    >
                      <MapPin className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(d)}
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      title={isEn ? 'Edit' : 'تعديل'}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Doctor Detail Sheet */}
      <Modal
        open={!!detailDoc}
        onClose={() => setDetailDoc(null)}
        title={detailDoc?.name || ''}
        subtitle={[detailDoc?.specialty, detailDoc?.cls].filter(Boolean).join(' • ')}
      >
        {detailDoc && (
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-2 gap-3 bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl text-xs">
              <div>
                <dt className="text-slate-500 dark:text-slate-400">{isEn ? 'Pharmacy' : 'الصيدلية'}</dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {detailDoc.pharmacy || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">{isEn ? 'Personality' : 'نمط الشخصية'}</dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5 flex items-center gap-1.5">
                  {detailDoc.color && colorToneMap.get(detailDoc.color) && (
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${TONE_SWATCH[colorToneMap.get(detailDoc.color)!]}`}
                    />
                  )}
                  <span>{detailDoc.color || '—'}</span>
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500 dark:text-slate-400">{isEn ? 'Location' : 'العنوان / المنطقة'}</dt>
                <dd className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                  {detailDoc.region ||
                    [detailDoc.district, detailDoc.mainStreet, detailDoc.subStreet]
                      .filter(Boolean)
                      .join(' - ') ||
                    '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">{isEn ? 'Visits count' : 'عدد الزيارات'}</dt>
                <dd className="font-mono font-bold tabular-nums mt-0.5">{detailDoc.visits || 0}</dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">{isEn ? 'Last visit' : 'آخر زيارة'}</dt>
                <dd className="font-mono tabular-nums mt-0.5">{detailDoc.lastVisit || '—'}</dd>
              </div>
              {detailDoc.lastNote && (
                <div className="col-span-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                  <dt className="text-slate-500 dark:text-slate-400">{isEn ? 'Last note' : 'آخر ملاحظة'}</dt>
                  <dd className="text-slate-800 dark:text-slate-200 mt-0.5 leading-relaxed">
                    {detailDoc.lastNote}
                  </dd>
                </div>
              )}
            </dl>

            {(detailDoc.workPhone || detailDoc.phone) && (
              <div className="flex flex-wrap gap-2">
                {detailDoc.workPhone && (
                  <a
                    href={`tel:${detailDoc.workPhone}`}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold font-mono"
                  >
                    <Phone className="w-3.5 h-3.5 text-teal-700" />
                    <span>السكرتير: {detailDoc.workPhone}</span>
                  </a>
                )}
                {detailDoc.phone && (
                  <a
                    href={`tel:${detailDoc.phone}`}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold font-mono"
                  >
                    <Phone className="w-3.5 h-3.5 text-sky-600" />
                    <span>شخصي: {detailDoc.phone}</span>
                  </a>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  const d = detailDoc;
                  setDetailDoc(null);
                  onStartVisit(d);
                }}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold"
              >
                <Stethoscope className="w-4 h-4" />
                <span>{isEn ? 'Log Visit' : 'تسجيل زيارة'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddToDailyPlan(detailDoc)}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-teal-700 text-teal-700 dark:text-teal-300 text-xs sm:text-sm font-semibold"
              >
                <CalendarPlus className="w-4 h-4" />
                <span>{isEn ? 'Add to Plan' : 'إضافة لخطة اليوم'}</span>
              </button>
              <a
                href={getDoctorMapsUrl(detailDoc, data.settings.defaultDistrict)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold"
              >
                <ExternalLink className="w-4 h-4" />
                <span>{isEn ? 'Google Maps' : 'فتح بالخرائط'}</span>
              </a>
              <a
                href={getWhatsAppUrl(
                  buildDoctorWhatsAppText(detailDoc, data.settings.defaultDistrict),
                  data.settings.supervisorWa
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-semibold"
              >
                <MessageCircle className="w-4 h-4" />
                <span>{isEn ? 'WhatsApp' : 'مشاركة واتساب'}</span>
              </a>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => openEdit(detailDoc)}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Edit3 className="w-4 h-4" />
                <span>{isEn ? 'Edit details' : 'تعديل البيانات'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = detailDoc;
                  setDetailDoc(null);
                  setDeleteTarget(target);
                }}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isEn ? 'Move to trash' : 'حذف الطبيب'}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add/Edit Doctor Modal (cleanly grouped into 3 fieldsets) */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={form.id ? (isEn ? 'Edit Doctor' : 'تعديل بيانات الطبيب') : isEn ? 'Add Doctor' : 'إضافة طبيب جديد'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveDoctor} className="space-y-4">
          <fieldset className="space-y-2.5">
            <legend className="text-xs font-bold text-teal-800 dark:text-teal-300">
              {isEn ? 'Basic info' : 'المعلومات الأساسية'}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Doctor name *' : 'اسم الطبيب *'}
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="د. ..."
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Specialty' : 'الاختصاص'}
                </label>
                <input
                  type="text"
                  value={form.specialty}
                  onChange={(e) => setForm({ ...form, specialty: e.target.value })}
                  placeholder={isEn ? 'Cardiology, Pediatrics...' : 'باطنية، أطفال، قلبية...'}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {isEn ? 'Class' : 'الصنف (Class)'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setEditClassesOpen(true)}
                    className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    {isEn ? 'Edit list' : 'تعديل القائمة'}
                  </button>
                </div>
                <select
                  value={form.cls}
                  onChange={(e) => setForm({ ...form, cls: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  {data.classOptions.map((c) => (
                    <option key={c.value || 'empty'} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {isEn ? 'Personality color' : 'لون الطبيب (شخصيته)'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setEditColorsOpen(true)}
                    className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    {isEn ? 'Edit list' : 'تعديل القائمة'}
                  </button>
                </div>
                <select
                  value={form.color}
                  onChange={(e) => setForm({ ...form, color: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="">{isEn ? 'Not set' : 'غير محدد'}</option>
                  {data.colorOptions.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </fieldset>

          <fieldset className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
            <legend className="text-xs font-bold text-teal-800 dark:text-teal-300">
              {isEn ? 'Clinic & contact' : 'الصيدلية والتواصل'}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Pharmacy' : 'اسم الصيدلية'}
                </label>
                <input
                  type="text"
                  value={form.pharmacy}
                  onChange={(e) => setForm({ ...form, pharmacy: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Secretary phone' : 'هاتف السكرتير'}
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  value={form.workPhone}
                  onChange={(e) => setForm({ ...form, workPhone: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-left"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Personal phone' : 'الهاتف الشخصي'}
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-left"
                />
              </div>
            </div>
          </fieldset>

          <fieldset className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
            <legend className="text-xs font-bold text-teal-800 dark:text-teal-300">
              {isEn ? 'Location & Google Maps' : 'الموقع والخريطة'}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'District / City' : 'القضاء / المدينة'}
                </label>
                <input
                  type="text"
                  value={form.district}
                  onChange={(e) => setForm({ ...form, district: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Main street / Zone' : 'الشارع الرئيسي / المنطقة'}
                </label>
                <input
                  type="text"
                  value={form.mainStreet}
                  onChange={(e) => setForm({ ...form, mainStreet: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Sub-street / Landmark' : 'أقرب نقطة دالة'}
                </label>
                <input
                  type="text"
                  value={form.subStreet}
                  onChange={(e) => setForm({ ...form, subStreet: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Google Maps link or coordinates' : 'رابط خرائط كوكل أو الإحداثيات'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={form.mapLink}
                onChange={(e) => {
                  const val = e.target.value;
                  const direct = extractExactCoords(val);
                  setForm((prev) => ({
                    ...prev,
                    mapLink: val,
                    coords: direct || prev.coords,
                  }));
                  if (direct) setCoordsPrecision('exact');
                }}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData('text');
                  if (!pasted?.trim()) return;
                  const direct = extractExactCoords(pasted);
                  if (direct) {
                    setCoordsPrecision('exact');
                  } else if (isShortMapsUrl(pasted) && isOnline) {
                    window.setTimeout(() => {
                      void runResolveValue(pasted, true);
                    }, 80);
                  }
                }}
                placeholder="https://maps.app.goo.gl/... | 33.3406,44.4009 | 33°20'N 44°24'E | Plus Code"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-left"
              />
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCaptureGps}
                  disabled={gpsLoading}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-60"
                >
                  <LocateFixed className="w-3.5 h-3.5 text-teal-700" />
                  <span>
                    {gpsLoading
                      ? isEn
                        ? 'Locating...'
                        : 'جاري التحديد...'
                      : isEn
                        ? 'Use my GPS'
                        : 'التقاط موقعي الحالي (GPS)'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleResolveLink()}
                  disabled={resolving || !form.mapLink.trim()}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-sky-300 dark:border-sky-800 text-xs font-semibold text-sky-700 dark:text-sky-300 disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {resolving
                      ? isEn
                        ? 'Resolving...'
                        : 'جاري الفك...'
                      : isShortMapsUrl(form.mapLink)
                        ? isEn
                          ? 'Expand short link'
                          : 'فك الرابط المختصر تلقائياً'
                        : isEn
                          ? 'Extract coordinates'
                          : 'استخراج الإحداثيات'}
                  </span>
                </button>
                {form.mapLink.trim() && (
                  <a
                    href={getDoctorMapsUrl(
                      { ...form, mapLink: normalizeMapInput(form.mapLink) },
                      data.settings.defaultDistrict
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Test link' : 'تجربة الفتح'}</span>
                  </a>
                )}
                {form.coords && (
                  <span
                    className={`text-xs font-mono ${
                      coordsPrecision === 'approx'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {coordsPrecision === 'approx' ? '≈ ' : '✓ '}
                    {form.coords}
                  </span>
                )}
              </div>
            </div>
          </fieldset>

          <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {isEn ? 'Notes' : 'ملاحظات'}
            </label>
            <textarea
              rows={2}
              value={form.lastNote}
              onChange={(e) => setForm({ ...form, lastNote: e.target.value })}
              className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium"
            >
              {isEn ? 'Cancel' : 'إلغاء'}
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
            >
              {isEn ? 'Save Doctor' : 'حفظ الطبيب'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Class Options Modal */}
      <Modal
        open={editClassesOpen}
        onClose={() => setEditClassesOpen(false)}
        title={isEn ? 'Manage Class Options' : 'تعديل قائمة الأصناف (Class)'}
        maxWidth="max-w-sm"
      >
        <div className="space-y-3">
          <div className="space-y-1.5 max-h-60 overflow-y-auto">
            {data.classOptions
              .filter((c) => c.value)
              .map((c) => (
                <div
                  key={c.value}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-teal-700 dark:text-teal-300">
                      {c.value}
                    </span>{' '}
                    <span className="text-slate-600 dark:text-slate-300">— {c.label}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setClassOptions(data.classOptions.filter((x) => x.value !== c.value))
                    }
                    className="text-rose-600 p-1"
                    aria-label="حذف"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
          </div>
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <input
              type="text"
              value={newClassVal}
              onChange={(e) => setNewClassVal(e.target.value)}
              placeholder="VIP"
              className="min-h-[40px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
            />
            <input
              type="text"
              value={newClassLabel}
              onChange={(e) => setNewClassLabel(e.target.value)}
              placeholder={isEn ? 'Label' : 'الوصف'}
              className="col-span-2 min-h-[40px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              const v = newClassVal.trim();
              if (!v) return;
              const next: ClassOption[] = [
                ...data.classOptions.filter((x) => x.value !== v),
                { value: v, label: newClassLabel.trim() || v },
              ];
              setClassOptions(next);
              setNewClassVal('');
              setNewClassLabel('');
            }}
            className="w-full min-h-[42px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
          >
            {isEn ? 'Add Class' : 'إضافة صنف'}
          </button>
        </div>
      </Modal>

      {/* Edit Color Options Modal */}
      <Modal
        open={editColorsOpen}
        onClose={() => setEditColorsOpen(false)}
        title={isEn ? 'Manage Personality Colors' : 'تعديل ألوان الشخصيات'}
        maxWidth="max-w-sm"
      >
        <div className="space-y-3">
          <div className="space-y-1.5 max-h-60 overflow-y-auto">
            {data.colorOptions.map((c) => (
              <div
                key={c.value}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`w-3 h-3 rounded-full shrink-0 ${TONE_SWATCH[c.tone]}`} />
                  <span className="truncate">{c.label}</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setColorOptions(data.colorOptions.filter((x) => x.value !== c.value))
                  }
                  className="text-rose-600 p-1 shrink-0"
                  aria-label="حذف"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <input
              type="text"
              value={newColorVal}
              onChange={(e) => setNewColorVal(e.target.value)}
              placeholder={isEn ? 'Name' : 'الاسم (مثال: تركوازي)'}
              className="min-h-[40px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
            <select
              value={newColorTone}
              onChange={(e) => setNewColorTone(e.target.value as ColorOption['tone'])}
              className="min-h-[40px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="red">{isEn ? 'Red' : 'أحمر'}</option>
              <option value="yellow">{isEn ? 'Yellow' : 'أصفر'}</option>
              <option value="green">{isEn ? 'Green' : 'أخضر'}</option>
              <option value="blue">{isEn ? 'Blue' : 'أزرق'}</option>
              <option value="teal">{isEn ? 'Teal' : 'تركوازي'}</option>
            </select>
            <input
              type="text"
              value={newColorLabel}
              onChange={(e) => setNewColorLabel(e.target.value)}
              placeholder={isEn ? 'Description' : 'الوصف'}
              className="col-span-2 min-h-[40px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              const v = newColorVal.trim();
              if (!v) return;
              const next: ColorOption[] = [
                ...data.colorOptions.filter((x) => x.value !== v),
                { value: v, label: newColorLabel.trim() || v, tone: newColorTone },
              ];
              setColorOptions(next);
              setNewColorVal('');
              setNewColorLabel('');
            }}
            className="w-full min-h-[42px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
          >
            {isEn ? 'Add Color' : 'إضافة لون'}
          </button>
        </div>
      </Modal>

      {/* Merge vs Replace Import Modal */}
      <Modal
        open={!!pendingImport}
        onClose={() => setPendingImport(null)}
        title={isEn ? 'Import Doctors' : 'خيار استيراد ملف الأطباء'}
        maxWidth="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            {isEn
              ? `Found ${pendingImport?.length || 0} doctors. Merge with existing list or replace all?`
              : `تم العثور على ${pendingImport?.length || 0} طبيباً في الملف. هل تفضل دمجهم مع قائمتك الحالية أم استبدال القائمة بالكامل؟`}
          </p>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                if (!pendingImport) return;
                importDoctors(pendingImport, 'merge');
                showToast(`تم دمج ${pendingImport.length} سجل طبيب بنجاح.`);
                setPendingImport(null);
              }}
              className="min-h-[44px] w-full rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
            >
              {isEn ? 'Smart merge (keep existing)' : 'دمج ذكي (الحفاظ على السجلات الحالية)'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!pendingImport) return;
                importDoctors(pendingImport, 'replace');
                showToast(`تم استبدال الدليل بـ ${pendingImport.length} طبيباً.`);
                setPendingImport(null);
              }}
              className="min-h-[44px] w-full rounded-xl border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-sm font-semibold"
            >
              {isEn ? 'Replace entire list' : 'استبدال القائمة بالكامل'}
            </button>
          </div>
        </div>
      </Modal>

      <PrintPreviewModal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        title={isEn ? `Doctors Directory (${today})` : `دليل الأطباء (${today})`}
        subtitle={`${filteredDoctors.length} ${isEn ? 'doctors' : 'طبيباً'}`}
        headers={['الاسم', 'الاختصاص', 'الصيدلية', 'المنطقة', 'الصنف', 'اللون', 'الهاتف', 'آخر زيارة']}
        rows={filteredDoctors.map((d) => [
          d.name,
          d.specialty || '',
          d.pharmacy || '',
          d.region || d.mainStreet || '',
          d.cls || '',
          d.color || '',
          d.workPhone || d.phone || '',
          d.lastVisit || '',
        ])}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title={isEn ? 'Delete Doctor' : 'حذف الطبيب'}
        message={
          deleteTarget
            ? `نقل الطبيب "${deleteTarget.name}" إلى سلة المحذوفات؟ يمكنك استرداده لاحقاً من الإعدادات.`
            : ''
        }
        confirmLabel={isEn ? 'Move to Trash' : 'نقل للمحذوفات'}
        cancelLabel={isEn ? 'Cancel' : 'إلغاء'}
        onConfirm={() => {
          if (deleteTarget) {
            deleteDoctor(deleteTarget.id);
            showToast('تم نقل الطبيب إلى المحذوفات.');
          }
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={clearOpen}
        title={isEn ? 'Clear All Doctors' : 'مسح دليل الأطباء'}
        message={
          isEn
            ? `Delete all ${data.doctors.length} doctors from your directory?`
            : `هل أنت متأكد من مسح جميع الأطباء (${data.doctors.length}) من الدليل؟ يُنصح بتصدير نسخة Excel أو JSON أولاً.`
        }
        confirmLabel={isEn ? 'Clear all' : 'مسح الكل'}
        cancelLabel={isEn ? 'Cancel' : 'إلغاء'}
        onConfirm={() => {
          clearAllDoctors();
          showToast('تم مسح دليل الأطباء.');
        }}
        onCancel={() => setClearOpen(false)}
      />
    </div>
  );
};
