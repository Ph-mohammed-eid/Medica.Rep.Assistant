import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  Layers,
  LocateFixed,
  MapPin,
  MessageCircle,
  Navigation,
  Search,
  Sparkles,
  Stethoscope,
  WifiOff,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { Doctor, PlanPeriod } from '../types';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  buildDoctorWhatsAppText,
  extractExactCoords,
  formatDistanceKm,
  getDoctorMapsUrl,
  getLocalToday,
  getMapEmbedInfo,
  getWhatsAppUrl,
  haversineKm,
  isDirectMapValue,
  isShortMapsUrl,
  matchesSmartSearch,
  normalizeMapInput,
  parseLatLng,
  resolveShortMapUrl,
  type LatLng,
} from '../lib/utils';

interface MapViewProps {
  focusedDoctor?: Doctor | null;
  onClearFocused?: () => void;
  onStartVisit: (doctor: Doctor) => void;
}

export const MapView: React.FC<MapViewProps> = ({
  focusedDoctor,
  onClearFocused,
  onStartVisit,
}) => {
  const { data, isOnline, upsertDoctor, showToast } = useWorkspace();
  const isEn = data.settings.lang === 'en';
  const today = getLocalToday();

  const [periodFilter, setPeriodFilter] = useState<'all' | PlanPeriod>('daily');
  const [zoneFilter, setZoneFilter] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [mapType, setMapType] = useState<'m' | 'k'>('m');
  const [zoom, setZoom] = useState(15);
  const [manualCoords, setManualCoords] = useState('');
  const [resolving, setResolving] = useState(false);
  const [userPos, setUserPos] = useState<LatLng | null>(null);
  const [locatingUser, setLocatingUser] = useState(false);
  const mapPanelRef = useRef<HTMLDivElement | null>(null);

  const hiddenSpecs = useMemo(
    () => new Set(data.settings.hiddenSpecialties || []),
    [data.settings.hiddenSpecialties]
  );

  // Doctors with plan membership by period
  const periodDoctorIds = useMemo(() => {
    if (periodFilter === 'all') return null;
    const ids = new Set<string>();
    const names = new Set<string>();
    data.planEntries.forEach((p) => {
      if (p.period !== periodFilter) return;
      if (periodFilter === 'daily' && p.date !== today) return;
      if (p.doctorId) ids.add(p.doctorId);
      names.add(p.doctor);
    });
    return { ids, names };
  }, [data.planEntries, periodFilter, today]);

  const zones = useMemo(() => {
    const s = new Set<string>();
    data.doctors.forEach((d) => {
      const z = (d.mainStreet || d.district || '').trim();
      if (z) s.add(z);
    });
    return Array.from(s).slice(0, 14);
  }, [data.doctors]);

  const { matched, withoutLinkCount, distanceMap } = useMemo(() => {
    let without = 0;
    const list: Doctor[] = [];
    const dMap = new Map<string, number>();

    data.doctors.forEach((d) => {
      if (hiddenSpecs.has((d.specialty || 'غير محدد').trim())) return;
      if (
        periodDoctorIds &&
        !periodDoctorIds.ids.has(d.id) &&
        !periodDoctorIds.names.has(d.name)
      ) {
        return;
      }
      if (zoneFilter && (d.mainStreet || d.district || '').trim() !== zoneFilter) return;
      if (classFilter && (d.cls || '') !== classFilter) return;
      if (
        search.trim() &&
        !matchesSmartSearch(
          [d.name, d.pharmacy, d.region, d.mainStreet, d.district, d.specialty],
          search
        )
      ) {
        return;
      }

      const hasLink = isDirectMapValue(d.coords) || isDirectMapValue(d.mapLink);
      if (!hasLink) {
        without += 1;
        return;
      }
      if (userPos) {
        const docPos = parseLatLng(d.coords) || parseLatLng(d.mapLink);
        if (docPos) dMap.set(d.id, haversineKm(userPos, docPos));
      }
      list.push(d);
    });

    if (userPos) {
      list.sort((a, b) => (dMap.get(a.id) ?? 999999) - (dMap.get(b.id) ?? 999999));
    }

    return { matched: list, withoutLinkCount: without, distanceMap: dMap };
  }, [data.doctors, hiddenSpecs, periodDoctorIds, zoneFilter, classFilter, search, userPos]);

  const handleSortNearest = () => {
    if (userPos) {
      setUserPos(null);
      showToast(isEn ? 'Distance sort cleared.' : 'تم إلغاء الترتيب حسب المسافة.');
      return;
    }
    if (!navigator.geolocation) {
      showToast(isEn ? 'GPS unavailable.' : 'خدمة GPS غير متوفرة في هذا الجهاز.');
      return;
    }
    setLocatingUser(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserPos({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocatingUser(false);
        showToast(isEn ? 'Sorted nearest first.' : 'تم ترتيب الأطباء من الأقرب لموقعك.');
      },
      () => {
        setLocatingUser(false);
        showToast(isEn ? 'Allow location access to sort.' : 'تعذر تحديد موقعك — تأكد من إذن GPS.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  useEffect(() => {
    if (focusedDoctor) {
      setPeriodFilter('all');
      setSelectedId(focusedDoctor.id);
      onClearFocused?.();
      return;
    }
    if (selectedId && !data.doctors.some((d) => d.id === selectedId)) {
      setSelectedId('');
    }
  }, [focusedDoctor, onClearFocused, selectedId, data.doctors]);

  // If current period filter yields zero doctors with links, stay helpful on first load
  const selectedDoctor = useMemo(() => {
    if (selectedId) return data.doctors.find((d) => d.id === selectedId) || null;
    return matched[0] || null;
  }, [selectedId, data.doctors, matched]);

  const selectedCoords = selectedDoctor
    ? extractExactCoords(selectedDoctor.coords) || extractExactCoords(selectedDoctor.mapLink)
    : null;

  useEffect(() => {
    setManualCoords(selectedCoords || '');
  }, [selectedCoords, selectedDoctor?.id]);

  // Multi-stop route link for doctors with exact coordinates
  const routeUrl = useMemo(() => {
    const pts = matched
      .map((d) => extractExactCoords(d.coords) || extractExactCoords(d.mapLink))
      .filter((c): c is string => Boolean(c));
    if (pts.length < 2) return null;
    const limited = pts.slice(0, 10);
    return `https://www.google.com/maps/dir/${limited.map((p) => encodeURIComponent(p)).join('/')}`;
  }, [matched]);

  const handleResolveShort = async (doc: Doctor) => {
    const raw = (doc.mapLink || '').trim();
    if (!raw) return;
    const hint = [doc.pharmacy, doc.mainStreet, doc.district].filter(Boolean).join(' ');
    setResolving(true);
    const res = await resolveShortMapUrl(raw, hint);
    setResolving(false);
    if (res.coords) {
      upsertDoctor({
        ...doc,
        coords: res.coords,
        mapLink: res.resolvedUrl || normalizeMapInput(raw),
      });
      showToast(
        res.precision === 'approx'
          ? `تم تحديد موقع تقريبي (${res.coords}) — يُرجى التحقق من الدبوس على الخريطة.`
          : `تم استخراج خط الطول والعرض بدقة: ${res.coords}`
      );
    } else {
      if (res.resolvedUrl && res.resolvedUrl !== doc.mapLink) {
        upsertDoctor({
          ...doc,
          mapLink: res.resolvedUrl,
        });
      }
      showToast(res.error || 'تعذر فك الرابط المختصر.');
    }
  };

  const handleSaveManualCoords = (doc: Doctor) => {
    const extracted = extractExactCoords(manualCoords);
    if (!extracted) {
      showToast(
        isEn
          ? 'Enter coordinates (33.3406,44.4009), DMS, Plus Code, or a full Maps link.'
          : 'أدخل إحداثيات (33.3406,44.4009)، أو DMS، أو Plus Code، أو رابط خرائط كامل.'
      );
      return;
    }
    upsertDoctor({
      ...doc,
      coords: extracted,
      mapLink: doc.mapLink || `https://www.google.com/maps?q=${extracted}`,
    });
    showToast(isEn ? 'Coordinates saved.' : 'تم حفظ إحداثيات الطبيب بدقة.');
  };

  const handlePinMyGps = (doc: Doctor) => {
    if (!navigator.geolocation) {
      showToast('خدمة GPS غير متوفرة في هذا الجهاز.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = `${pos.coords.latitude.toFixed(6)},${pos.coords.longitude.toFixed(6)}`;
        upsertDoctor({
          ...doc,
          coords,
          mapLink: doc.mapLink || `https://www.google.com/maps?q=${coords}`,
        });
        showToast('تم حفظ موقعك الحالي للطبيب.');
      },
      () => showToast('تعذر التقاط الموقع — تأكد من إذن GPS.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const embedInfo = getMapEmbedInfo(selectedDoctor, zoom, mapType, data.settings.defaultDistrict);
  const embedSrc = embedInfo.src;

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isEn ? 'Field Map & Routes' : 'الخريطة والمسار الميداني'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {matched.length} {isEn ? 'doctors with location' : 'طبيب بموقع محفوظ'}
              {withoutLinkCount > 0 &&
                (isEn
                  ? ` • ${withoutLinkCount} without link`
                  : ` • ${withoutLinkCount} بدون رابط خريطة`)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSortNearest}
              disabled={locatingUser}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                userPos
                  ? 'bg-sky-700 text-white border-sky-700'
                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <LocateFixed className="w-4 h-4" />
              <span>
                {locatingUser
                  ? isEn
                    ? 'Locating...'
                    : 'تحديد...'
                  : userPos
                    ? isEn
                      ? 'Nearest: ON'
                      : 'مرتب بالأقرب ✓'
                    : isEn
                      ? 'Sort nearest'
                      : 'الأقرب لي (GPS)'}
              </span>
            </button>
            {routeUrl && (
              <a
                href={routeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
              >
                <Navigation className="w-4 h-4" />
                <span>{isEn ? 'Open Multi-Stop Route' : 'مسار الجولة الكامل'}</span>
              </a>
            )}
          </div>
        </div>

        {/* Period segmented filter */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['daily', isEn ? "Today's plan" : 'خطة اليوم'],
              ['weekly', isEn ? 'Weekly' : 'الأسبوعية'],
              ['monthly', isEn ? 'Monthly' : 'الشهرية'],
              ['all', isEn ? 'All doctors' : 'الكل'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setPeriodFilter(id)}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold transition-colors ${
                periodFilter === id
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Search & filters */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <div className="relative sm:col-span-6">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isEn ? 'Search doctor or street...' : 'بحث عن طبيب أو شارع...'}
              className="w-full min-h-[42px] pr-9 pl-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <select
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="sm:col-span-3 min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          >
            <option value="">{isEn ? 'All zones' : 'كل المناطق'}</option>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="sm:col-span-3 min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          >
            <option value="">{isEn ? 'All classes' : 'كل الأصناف'}</option>
            {data.classOptions
              .filter((c) => c.value)
              .map((c) => (
                <option key={c.value} value={c.value}>
                  {c.value}
                </option>
              ))}
          </select>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Doctor list */}
        <div className="lg:col-span-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 space-y-2 max-h-[420px] lg:max-h-[540px] overflow-y-auto">
          {matched.length === 0 ? (
            <div className="py-10 px-3 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
              <MapPin className="w-7 h-7 mx-auto text-slate-400" />
              <p>
                {periodFilter !== 'all'
                  ? isEn
                    ? 'No mapped doctors in this plan period.'
                    : 'لا يوجد أطباء بموقع محفوظ ضمن هذه الخطة.'
                  : isEn
                    ? 'Add map links or GPS coordinates in the Doctors directory.'
                    : 'أضف روابط خرائط كوكل أو إحداثيات GPS للأطباء من قسم الأطباء.'}
              </p>
              {periodFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setPeriodFilter('all')}
                  className="min-h-[38px] px-3 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200 font-semibold"
                >
                  {isEn ? 'Show all doctors' : 'عرض كل الأطباء'}
                </button>
              )}
            </div>
          ) : (
            matched.map((d) => {
              const active = selectedDoctor?.id === d.id;
              const hasExact = Boolean(extractExactCoords(d.coords) || extractExactCoords(d.mapLink));
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(d.id);
                    if (window.innerWidth < 1024) {
                      mapPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                  }}
                  className={`w-full text-right p-3 rounded-xl border transition-colors ${
                    active
                      ? 'bg-teal-50 dark:bg-teal-950/40 border-teal-500 dark:border-teal-600'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {d.name}
                    </span>
                    <span
                      className={`text-[10px] font-mono tabular-nums shrink-0 ${
                        distanceMap.has(d.id)
                          ? 'text-sky-700 dark:text-sky-300 font-semibold'
                          : hasExact
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-600'
                      }`}
                    >
                      {distanceMap.has(d.id)
                        ? formatDistanceKm(distanceMap.get(d.id)!, isEn)
                        : hasExact
                          ? 'GPS'
                          : isEn
                            ? 'Link'
                            : 'رابط'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {[d.pharmacy, d.mainStreet || d.district].filter(Boolean).join(' • ') || '—'}
                  </p>
                </button>
              );
            })
          )}
        </div>

        {/* Map panel */}
        <div
          ref={mapPanelRef}
          className="lg:col-span-8 scroll-mt-16 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col"
        >
          {!selectedDoctor ? (
            <div className="flex-1 min-h-[300px] flex flex-col items-center justify-center p-6 text-center text-slate-500 dark:text-slate-400">
              <MapPin className="w-10 h-10 text-slate-300 dark:text-slate-600 mb-2" />
              <p className="text-sm">
                {isEn ? 'Select a doctor to inspect location.' : 'اختر طبيباً من القائمة لعرض موقعه ومساره.'}
              </p>
            </div>
          ) : (
            <>
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                    {selectedDoctor.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {selectedDoctor.region ||
                      [selectedDoctor.pharmacy, selectedDoctor.district, selectedDoctor.mainStreet]
                        .filter(Boolean)
                        .join(' • ')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onStartVisit(selectedDoctor)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                  >
                    <Stethoscope className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Log Visit' : 'زيارة'}</span>
                  </button>
                  <a
                    href={getWhatsAppUrl(
                      buildDoctorWhatsAppText(selectedDoctor, data.settings.defaultDistrict),
                      data.settings.supervisorWa
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Share' : 'واتساب'}</span>
                  </a>
                  <a
                    href={getDoctorMapsUrl(selectedDoctor, data.settings.defaultDistrict)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Open Maps' : 'فتح بالخرائط'}</span>
                  </a>
                </div>
              </div>

              {/* Map canvas or offline / short-link state */}
              {!isOnline ? (
                <div className="p-8 min-h-[300px] flex flex-col items-center justify-center text-center gap-3 bg-slate-50 dark:bg-slate-800/40">
                  <WifiOff className="w-9 h-9 text-amber-500" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {isEn
                      ? 'Interactive map requires internet.'
                      : 'عرض الخريطة المباشرة يتطلب اتصالاً بالإنترنت.'}
                  </p>
                  {selectedCoords && (
                    <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
                      {isEn ? 'Saved coordinates:' : 'الإحداثيات المحفوظة:'} {selectedCoords}
                    </p>
                  )}
                  <a
                    href={getDoctorMapsUrl(selectedDoctor, data.settings.defaultDistrict)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] inline-flex items-center gap-2 px-4 rounded-xl bg-teal-700 text-white text-xs font-semibold"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>{isEn ? 'Open in Maps app' : 'فتح في تطبيق الخرائط'}</span>
                  </a>
                </div>
              ) : embedSrc ? (
                <div className="flex flex-col">
                  {embedInfo.mode !== 'exact' && (
                    <div className="px-4 py-2.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-amber-900 dark:text-amber-200">
                        {isEn
                          ? `Showing by ${embedInfo.mode === 'query' ? 'link name' : 'address'} — extract exact coordinates for routing & distance.`
                          : 'معروض داخل الخريطة حسب الاسم — فك الرابط أو ثبّت GPS لحفظ خط الطول والعرض الدقيق.'}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {selectedDoctor.mapLink && (
                          <button
                            type="button"
                            disabled={resolving}
                            onClick={() => void handleResolveShort(selectedDoctor)}
                            className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white font-semibold disabled:opacity-60"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>
                              {resolving
                                ? isEn
                                  ? 'Resolving...'
                                  : 'جاري الفك...'
                                : isEn
                                  ? 'Extract coords'
                                  : 'استخراج الإحداثيات'}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handlePinMyGps(selectedDoctor)}
                          className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-amber-400/70 dark:border-amber-700 bg-white dark:bg-slate-900 font-semibold"
                        >
                          <LocateFixed className="w-3.5 h-3.5 text-teal-700" />
                          <span>GPS</span>
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="relative bg-slate-100 dark:bg-slate-800">
                    <iframe
                      key={`${embedInfo.queryLabel}-${zoom}-${mapType}`}
                      title={selectedDoctor.name}
                      src={embedSrc}
                      className="w-full h-[360px] sm:h-[440px] border-0"
                      loading="lazy"
                      referrerPolicy="no-referrer-when-downgrade"
                    />
                    {selectedCoords && (
                      <span
                        dir="ltr"
                        className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 shadow-sm"
                      >
                        {selectedCoords}
                      </span>
                    )}
                    <div className="absolute bottom-3 left-3 flex items-center gap-1.5 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 rounded-xl p-1 shadow-md">
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.min(20, z + 1))}
                        className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                        aria-label="Zoom in"
                      >
                        <ZoomIn className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.max(8, z - 1))}
                        className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                        aria-label="Zoom out"
                      >
                        <ZoomOut className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setMapType((t) => (t === 'm' ? 'k' : 'm'))}
                        className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                        title={mapType === 'm' ? 'قمر صناعي' : 'خريطة عادية'}
                        aria-label="Toggle layer"
                      >
                        <Layers className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-6 space-y-4 bg-slate-50 dark:bg-slate-800/40">
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {isShortMapsUrl(selectedDoctor.mapLink)
                        ? isEn
                          ? 'This doctor uses a short Google Maps link.'
                          : 'هذا الطبيب مرتبط برابط خرائط مختصر (maps.app.goo.gl).'
                        : isEn
                          ? 'No exact coordinates saved yet.'
                          : 'لا توجد إحداثيات دقيقة محفوظة لهذا الطبيب بعد.'}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {isEn
                        ? 'Expand it automatically or capture GPS coordinates directly to enable inline map preview.'
                        : 'يمكنك فك الرابط المختصر تلقائياً أو حفظ موقعك الحالي (GPS) لتظهر الخريطة التفاعلية والمسار الجماعي.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {Boolean(
                      selectedDoctor.mapLink &&
                        /^https?:\/\//i.test(normalizeMapInput(selectedDoctor.mapLink))
                    ) && (
                      <button
                        type="button"
                        disabled={resolving}
                        onClick={() => void handleResolveShort(selectedDoctor)}
                        className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold disabled:opacity-60"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>
                          {resolving
                            ? isEn
                              ? 'Resolving...'
                              : 'جاري الفك...'
                            : isEn
                              ? 'Expand short link'
                              : 'فك الرابط المختصر تلقائياً'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handlePinMyGps(selectedDoctor)}
                      className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                    >
                      <LocateFixed className="w-4 h-4 text-teal-700" />
                      <span>{isEn ? 'Pin my current GPS' : 'تثبيت موقعي الحالي (GPS)'}</span>
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                    <input
                      type="text"
                      dir="ltr"
                      value={manualCoords}
                      onChange={(e) => setManualCoords(e.target.value)}
                      placeholder="33.3406, 44.4009"
                      className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-left"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveManualCoords(selectedDoctor)}
                      className="min-h-[42px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                    >
                      {isEn ? 'Save coordinates' : 'حفظ الإحداثيات'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
