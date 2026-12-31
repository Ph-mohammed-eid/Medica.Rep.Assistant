import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Cloud,
  Copy,
  Download,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_HOME_SECTION_ORDER,
  type DoctorSortMode,
  type HomeSectionId,
  type TabId,
  type WorkspaceData,
} from '../types';
import { useWorkspace } from '../context/WorkspaceContext';
import { downloadJsonFile } from '../lib/excelAndPdf';
import { getLocalToday } from '../lib/utils';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';

const WEEKDAYS = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];

type SettingsTab = 'account' | 'work' | 'backup' | 'trash';

export const SettingsView: React.FC = () => {
  const {
    data,
    user,
    isOnline,
    syncStatus,
    signInWithGoogle,
    signOutCloud,
    syncNow,
    updateSettings,
    markBackupDone,
    importJsonWorkspace,
    restoreTrashItem,
    deleteTrashItem,
    emptyTrash,
    resetAllData,
    showToast,
  } = useWorkspace();

  const s = data.settings;
  const isEn = s.lang === 'en';
  const jsonFileRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<SettingsTab>('account');
  const [pasteJson, setPasteJson] = useState('');
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [resetOpen, setResetOpen] = useState(false);
  const [emptyTrashOpen, setEmptyTrashOpen] = useState(false);

  const allSpecialties = useMemo(() => {
    const set = new Set<string>();
    data.doctors.forEach((d) => set.add((d.specialty || 'غير محدد').trim()));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [data.doctors]);

  const hiddenSet = useMemo(() => new Set(s.hiddenSpecialties || []), [s.hiddenSpecialties]);

  const toggleSpecialty = (spec: string) => {
    const next = new Set(hiddenSet);
    if (next.has(spec)) next.delete(spec);
    else next.add(spec);
    updateSettings({ hiddenSpecialties: Array.from(next) });
  };

  const toggleOffDay = (day: string) => {
    const current = new Set(s.offDays || []);
    if (current.has(day)) current.delete(day);
    else current.add(day);
    updateSettings({ offDays: Array.from(current) });
  };

  const handleExportJson = () => {
    downloadJsonFile(`medrep_backup_${getLocalToday()}.json`, data);
    markBackupDone();
    showToast(isEn ? 'Backup downloaded.' : 'تم تنزيل النسخة الاحتياطية بنجاح.');
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(data));
      markBackupDone();
      showToast(isEn ? 'Backup copied to clipboard.' : 'تم نسخ بياناتك الاحتياطية إلى الحافظة.');
    } catch {
      showToast(isEn ? 'Could not copy to clipboard.' : 'تعذر النسخ التلقائي — استخدم التنزيل.');
    }
  };

  const parseAndImport = (raw: string) => {
    try {
      const parsed = JSON.parse(raw) as Partial<WorkspaceData>;
      if (!parsed || typeof parsed !== 'object') throw new Error('invalid');
      importJsonWorkspace(parsed, importMode);
      setPasteJson('');
      showToast(
        importMode === 'merge'
          ? 'تم دمج النسخة الاحتياطية بالكامل بنجاح.'
          : 'تم استبدال البيانات بالنسخة الاحتياطية.'
      );
    } catch {
      showToast(isEn ? 'Invalid JSON backup.' : 'صيغة ملف النسخة الاحتياطية غير صحيحة.');
    }
  };

  const handleJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    parseAndImport(text);
  };

  const syncLabel =
    syncStatus === 'syncing'
      ? isEn
        ? 'Syncing...'
        : 'جاري المزامنة...'
      : syncStatus === 'synced'
        ? isEn
          ? 'Synced with cloud'
          : 'متزامن مع السحابة'
        : syncStatus === 'offline'
          ? isEn
            ? 'Offline (saved locally)'
            : 'بدون إنترنت (محفوظ محلياً)'
          : syncStatus === 'error'
            ? isEn
              ? 'Sync issue — local copy safe'
              : 'تعذرت المزامنة — النسخة المحلية آمنة'
            : isEn
              ? 'Local device storage'
              : 'حفظ محلي على الجهاز';

  return (
    <div className="space-y-4">
      {/* Crisp 4-Tab Settings Navigation */}
      <div className="grid grid-cols-2 sm:grid-cols-4 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80 gap-1">
        {(
          [
            ['account', isEn ? 'Account & UI' : 'الحساب والمظهر', null],
            ['work', isEn ? 'Profile & Goals' : 'الملف والعمل', null],
            ['backup', isEn ? 'Backup' : 'النسخ الاحتياطي', null],
            ['trash', isEn ? 'Trash' : 'المحذوفات', data.trash.length],
          ] as const
        ).map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`min-h-[42px] px-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
              activeTab === id
                ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {label}
            {count !== null && count > 0 && (
              <span className="font-mono text-[11px] ms-1 opacity-75">({count})</span>
            )}
          </button>
        ))}
      </div>

      {/* Tab 1: Account, Cloud Sync & Appearance */}
      {activeTab === 'account' && (
        <>
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Cloud className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                  <span>{isEn ? 'Cloud Sync & Privacy' : 'المزامنة السحابية الخاصة'}</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {isEn
                    ? 'Your data works fully offline and stays privately bound to your own Google account when signed in.'
                    : 'بياناتك محفوظة محلياً وتعمل بدون إنترنت بالكامل. عند ربط حساب Google تُحفظ نسخة خاصة بك وحدك للمزامنة بين أجهزة الهاتف.'}
                </p>
              </div>
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
                {syncLabel}
              </span>
            </div>

            {!user ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="flex items-start gap-2.5 flex-1">
                  <ShieldCheck className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {isEn
                      ? 'Optional: sign in with Google to back up your doctors, visits, and orders securely across phones.'
                      : 'اختياري: سجّل الدخول بحساب Google لحفظ أطبائك وزياراتك وطلبياتك بشكل خاص واسترجاعها على أي هاتف آخر.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!isOnline}
                  onClick={() => void signInWithGoogle()}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold shrink-0 disabled:opacity-50"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{isEn ? 'Sign in with Google' : 'ربط بحساب Google'}</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800">
                <div className="min-w-0">
                  <p className="text-xs text-teal-800 dark:text-teal-300 font-semibold">
                    {isEn ? 'Signed in as' : 'الحساب المرتبط'}
                  </p>
                  <p className="text-sm font-mono text-slate-900 dark:text-slate-100 truncate">
                    {user.email}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void syncNow()}
                    disabled={syncStatus === 'syncing' || !isOnline}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-4 h-4 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
                    />
                    <span>{isEn ? 'Sync now' : 'مزامنة الآن'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void signOutCloud()}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{isEn ? 'Sign out' : 'خروج'}</span>
                  </button>
                </div>
              </div>
            )}

            <PWAInstallButton lang={s.lang} variant="menuItem" />
          </section>

          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isEn ? 'Appearance & Language' : 'المظهر واللغة'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Theme' : 'السمة'}
                </label>
                <button
                  type="button"
                  onClick={() => updateSettings({ theme: s.theme === 'dark' ? 'light' : 'dark' })}
                  className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold"
                >
                  {s.theme === 'dark' ? (
                    <Sun className="w-4 h-4 text-amber-400" />
                  ) : (
                    <Moon className="w-4 h-4 text-slate-700" />
                  )}
                  <span>
                    {s.theme === 'dark'
                      ? isEn
                        ? 'Switch to Light'
                        : 'الوضع النهاري'
                      : isEn
                        ? 'Switch to Dark'
                        : 'الوضع الليلي'}
                  </span>
                </button>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Language' : 'اللغة'}
                </label>
                <select
                  value={s.lang}
                  onChange={(e) => updateSettings({ lang: e.target.value === 'en' ? 'en' : 'ar' })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="ar">العربية (RTL)</option>
                  <option value="en">English (LTR)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Font size' : 'حجم الخط'}
                </label>
                <select
                  value={s.fontSize}
                  onChange={(e) =>
                    updateSettings({ fontSize: e.target.value === 'large' ? 'large' : 'normal' })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="normal">{isEn ? 'Normal' : 'اعتيادي'}</option>
                  <option value="large">{isEn ? 'Large' : 'كبير ومريح'}</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Number format' : 'تنسيق الأرقام'}
                </label>
                <select
                  value={s.numLocale}
                  onChange={(e) =>
                    updateSettings({ numLocale: e.target.value === 'ar-EG' ? 'ar-EG' : 'en-US' })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="en-US">1234 (إنجليزية)</option>
                  <option value="ar-EG">١٢٣٤ (عربية)</option>
                </select>
              </div>
            </div>
          </section>

          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {isEn ? 'Quick Customization' : 'تخصيص سريع'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isEn
                    ? 'Choose your startup page and reorder Home screen sections.'
                    : 'اختر الصفحة التي يفتح عليها التطبيق ورتّب أقسام الصفحة الرئيسية.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  updateSettings({
                    startTab: 'home',
                    homeSectionOrder: [...DEFAULT_HOME_SECTION_ORDER],
                  })
                }
                className="min-h-[36px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {isEn ? 'Reset order' : 'إعادة الافتراضي'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Default opening tab' : 'صفحة البداية عند فتح التطبيق'}
                </label>
                <select
                  value={s.startTab || 'home'}
                  onChange={(e) => updateSettings({ startTab: e.target.value as TabId })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="home">{isEn ? 'Home' : 'الرئيسية'}</option>
                  <option value="plan">{isEn ? 'Plan' : 'الخطة'}</option>
                  <option value="visits">{isEn ? 'Visit Log' : 'تسجيل زيارة'}</option>
                  <option value="doctors">{isEn ? 'Doctors' : 'الأطباء'}</option>
                  <option value="orders">{isEn ? 'Orders' : 'الطلبيات'}</option>
                  <option value="library">{isEn ? 'Library' : 'المكتبة'}</option>
                  <option value="map">{isEn ? 'Map' : 'الخريطة'}</option>
                  <option value="settings">{isEn ? 'Settings' : 'الإعدادات'}</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400 block">
                  {isEn ? 'Home sections order' : 'ترتيب أقسام الرئيسية'}
                </span>
                <div className="space-y-1.5">
                  {(() => {
                    const currentOrder: HomeSectionId[] = (() => {
                      const valid = (s.homeSectionOrder || []).filter((id): id is HomeSectionId =>
                        DEFAULT_HOME_SECTION_ORDER.includes(id)
                      );
                      const missing = DEFAULT_HOME_SECTION_ORDER.filter((id) => !valid.includes(id));
                      return [...valid, ...missing];
                    })();
                    const labels: Record<HomeSectionId, string> = {
                      morning: isEn ? 'Morning Summary' : 'ملخص الصباح السريع',
                      kpis: isEn ? 'KPIs & Shortcuts' : 'المؤشرات والاختصارات',
                      plan: isEn ? "Today's Plan" : 'خطة اليوم',
                      alerts: isEn ? 'Urgent Alerts' : 'تنبيهات مهمة',
                      charts: isEn ? 'Analytics Charts' : 'الرسوم البيانية',
                    };
                    const move = (idx: number, dir: -1 | 1) => {
                      const nextIdx = idx + dir;
                      if (nextIdx < 0 || nextIdx >= currentOrder.length) return;
                      const copy = [...currentOrder];
                      [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
                      updateSettings({ homeSectionOrder: copy });
                    };
                    return currentOrder.map((secId, idx) => (
                      <div
                        key={secId}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs"
                      >
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {idx + 1}. {labels[secId]}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => move(idx, -1)}
                            className="min-w-[30px] min-h-[30px] flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-600 disabled:opacity-35"
                            aria-label={isEn ? 'Move up' : 'رفع لأعلى'}
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === currentOrder.length - 1}
                            onClick={() => move(idx, 1)}
                            className="min-w-[30px] min-h-[30px] flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-600 disabled:opacity-35"
                            aria-label={isEn ? 'Move down' : 'خفض لأسفل'}
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ));
                  })()}
                </div>
              </div>
            </div>
          </section>
        </>
      )}

      {/* Tab 2: Profile & Work Rules (cleanly split into distinct cards!) */}
      {activeTab === 'work' && (
        <>
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isEn ? 'Rep Profile' : 'بيانات المندوب'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Rep name (shown in header)' : 'اسم المندوب (يظهر بالترحيب العلوي)'}
                </label>
                <input
                  type="text"
                  value={s.repName}
                  onChange={(e) => updateSettings({ repName: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Company / Bureau' : 'اسم الشركة / المكتب العلمي'}
                </label>
                <input
                  type="text"
                  value={s.companyName}
                  onChange={(e) => updateSettings({ companyName: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Rep phone' : 'هاتف المندوب'}
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  value={s.repPhone}
                  onChange={(e) => updateSettings({ repPhone: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-left"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Default district' : 'القضاء / المحافظة الافتراضية'}
                </label>
                <input
                  type="text"
                  value={s.defaultDistrict}
                  onChange={(e) => updateSettings({ defaultDistrict: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Supervisor WhatsApp (964...)' : 'واتساب المشرف (مثال: 964780...)'}
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  value={s.supervisorWa}
                  onChange={(e) => updateSettings({ supervisorWa: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-left"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Default currency' : 'العملة الافتراضية'}
                </label>
                <select
                  value={s.currency}
                  onChange={(e) =>
                    updateSettings({ currency: e.target.value === 'USD' ? 'USD' : 'IQD' })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="IQD">دينار عراقي (IQD)</option>
                  <option value="USD">دولار أمريكي (USD)</option>
                </select>
              </div>
            </div>
          </section>

          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isEn ? 'Targets & Alerts' : 'الأهداف والتنبيهات'}
            </h2>
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Daily visit target' : 'هدف الزيارات اليومي'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={s.dailyVisitTarget}
                  onChange={(e) =>
                    updateSettings({ dailyVisitTarget: Math.max(1, Number(e.target.value || 10)) })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Revisit alert (days)' : 'تنبيه إعادة الزيارة (أيام)'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={s.revisitDays}
                  onChange={(e) =>
                    updateSettings({ revisitDays: Math.max(1, Number(e.target.value || 14)) })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Backup reminder (days)' : 'تذكير النسخ الاحتياطي (أيام)'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={s.backupDays}
                  onChange={(e) =>
                    updateSettings({ backupDays: Math.max(1, Number(e.target.value || 7)) })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Low stock alert' : 'حد انخفاض العينات'}
                </label>
                <input
                  type="number"
                  min={1}
                  value={s.lowStockThreshold}
                  onChange={(e) =>
                    updateSettings({ lowStockThreshold: Math.max(1, Number(e.target.value || 10)) })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Expiry alert (days)' : 'تنبيه قرب الانتهاء (أيام)'}
                </label>
                <input
                  type="number"
                  min={1}
                  value={s.expiryAlertDays}
                  onChange={(e) =>
                    updateSettings({ expiryAlertDays: Math.max(1, Number(e.target.value || 45)) })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'Default doctor sort' : 'الترتيب الافتراضي للأطباء'}
                </label>
                <select
                  value={s.doctorSort}
                  onChange={(e) => updateSettings({ doctorSort: e.target.value as DoctorSortMode })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="default">{isEn ? 'Default' : 'افتراضي'}</option>
                  <option value="name">{isEn ? 'Name' : 'الاسم'}</option>
                  <option value="cls">{isEn ? 'Class' : 'الصنف'}</option>
                  <option value="specialty">{isEn ? 'Specialty' : 'الاختصاص'}</option>
                  <option value="oldest">{isEn ? 'Oldest visit' : 'الأقدم زيارة'}</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Weekly days off' : 'أيام العطلة الأسبوعية'}
              </p>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((day) => {
                  const checked = (s.offDays || []).includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => toggleOffDay(day)}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                        checked
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {allSpecialties.length > 0 && (
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {isEn ? 'Active Specialty Line Filter' : 'تخصيص اختصاصات خط العمل'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isEn
                      ? 'Unchecked specialties stay saved but are hidden from daily lists & coverage.'
                      : 'الاختصاصات غير المحددة تبقى محفوظة لكنها لا تظهر في القوائم ونسبة التغطية.'}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => updateSettings({ hiddenSpecialties: [] })}
                    className="min-h-[36px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                  >
                    {isEn ? 'Select all' : 'تحديد الكل'}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSettings({ hiddenSpecialties: allSpecialties })}
                    className="min-h-[36px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                  >
                    {isEn ? 'Hide all' : 'إلغاء الكل'}
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {allSpecialties.map((spec) => {
                  const active = !hiddenSet.has(spec);
                  return (
                    <button
                      key={spec}
                      type="button"
                      onClick={() => toggleSpecialty(spec)}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-medium border transition-colors ${
                        active
                          ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-400 dark:border-teal-700 text-teal-800 dark:text-teal-200'
                          : 'border-slate-200 dark:border-slate-800 text-slate-400 line-through'
                      }`}
                    >
                      {spec}
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      {/* Tab 3: Backup & Restore + Danger Zone */}
      {activeTab === 'backup' && (
        <>
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {isEn ? 'Manual Backup & Restore (JSON)' : 'النسخ الاحتياطي ونقل البيانات (JSON)'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                  {data.lastBackupDate
                    ? `${isEn ? 'Last backup:' : 'آخر نسخة احتياطية:'} ${data.lastBackupDate}`
                    : isEn
                      ? 'No local backup downloaded yet'
                      : 'لم تُنزَّل نسخة محلية بعد'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                >
                  <Download className="w-4 h-4" />
                  <span>{isEn ? 'Download JSON' : 'تنزيل نسخة'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyJson()}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                >
                  <Copy className="w-4 h-4" />
                  <span>{isEn ? 'Copy' : 'نسخ'}</span>
                </button>
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {isEn ? 'Import mode:' : 'طريقة الاستيراد:'}
                </span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={importMode === 'merge'}
                    onChange={() => setImportMode('merge')}
                  />
                  <span>{isEn ? 'Merge all fields' : 'دمج ذكي لجميع الأقسام'}</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={importMode === 'replace'}
                    onChange={() => setImportMode('replace')}
                  />
                  <span>{isEn ? 'Replace completely' : 'استبدال كامل'}</span>
                </label>
              </div>

              <input
                ref={jsonFileRef}
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => void handleJsonFile(e)}
              />
              <button
                type="button"
                onClick={() => jsonFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                <Upload className="w-4 h-4" />
                <span>{isEn ? 'Choose JSON file' : 'اختيار ملف نسخة (.json)'}</span>
              </button>

              <textarea
                rows={3}
                dir="ltr"
                value={pasteJson}
                onChange={(e) => setPasteJson(e.target.value)}
                placeholder={isEn ? 'Or paste JSON backup text here...' : 'أو ألصق نص النسخة الاحتياطية هنا...'}
                className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-left"
              />
              {pasteJson.trim() && (
                <button
                  type="button"
                  onClick={() => parseAndImport(pasteJson)}
                  className="min-h-[40px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                >
                  {isEn ? 'Restore pasted backup' : 'استرجاع النص الملصوق'}
                </button>
              )}
            </div>
          </section>

          <section className="rounded-2xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/60 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-rose-800 dark:text-rose-300">
                {isEn ? 'Danger zone' : 'منطقة إعادة الضبط'}
              </h2>
              <p className="text-xs text-rose-700/80 dark:text-rose-300/80 mt-0.5">
                {isEn
                  ? 'Clear all local and cloud records to start fresh.'
                  : 'يمسح جميع البيانات للبدء من الصفر — تأكد من تنزيل نسخة احتياطية أولاً.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setResetOpen(true)}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
            >
              <Trash2 className="w-4 h-4" />
              <span>{isEn ? 'Reset all data' : 'مسح جميع البيانات'}</span>
            </button>
          </section>
        </>
      )}

      {/* Tab 4: Trash & Recovery */}
      {activeTab === 'trash' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isEn ? 'Trash & Recovery' : 'سلة المحذوفات والاسترداد'} ({data.trash.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isEn
                  ? `Auto-purged after ${s.trashRetentionDays} days.`
                  : `تُحذف العناصر نهائياً تلقائياً بعد ${s.trashRetentionDays} يوماً.`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={s.trashRetentionDays}
                onChange={(e) =>
                  updateSettings({ trashRetentionDays: Number(e.target.value || 30) })
                }
                className="min-h-[38px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
              >
                <option value={7}>7 أيام</option>
                <option value={14}>14 يوماً</option>
                <option value={30}>30 يوماً</option>
                <option value={90}>90 يوماً</option>
              </select>
              {data.trash.length > 0 && (
                <button
                  type="button"
                  onClick={() => setEmptyTrashOpen(true)}
                  className="min-h-[38px] px-3 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-semibold"
                >
                  {isEn ? 'Empty trash' : 'إفراغ السلة'}
                </button>
              )}
            </div>
          </div>

          {data.trash.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              {isEn ? 'Trash is empty.' : 'سلة المحذوفات فارغة.'}
            </p>
          ) : (
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {data.trash.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {t.label}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      {t.type} • {t.deletedDate}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => restoreTrashItem(t.id)}
                      className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg bg-teal-700 text-white text-xs font-semibold"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Restore' : 'استرداد'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteTrashItem(t.id)}
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      aria-label="حذف نهائي"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={resetOpen}
        title={isEn ? 'Reset Everything' : 'مسح جميع البيانات'}
        message={
          isEn
            ? 'This permanently clears all doctors, products, plans, visits, orders, library cards, and settings.'
            : 'سيتم مسح جميع الأطباء والأصناف والخطط والزيارات والطلبيات والمكتبة والإعدادات نهائياً. تأكد من تنزيل نسخة احتياطية أولاً.'
        }
        confirmLabel={isEn ? 'Reset all' : 'مسح نهائي'}
        cancelLabel={isEn ? 'Cancel' : 'إلغاء'}
        onConfirm={() => {
          resetAllData();
          showToast('تم تصفير البرنامج بالكامل.');
        }}
        onCancel={() => setResetOpen(false)}
      />

      <ConfirmDialog
        open={emptyTrashOpen}
        title={isEn ? 'Empty Trash' : 'إفراغ سلة المحذوفات'}
        message={
          isEn
            ? 'Permanently delete all items in trash?'
            : 'سيتم حذف جميع العناصر الموجودة في السلة نهائياً ولا يمكن استردادها.'
        }
        confirmLabel={isEn ? 'Empty' : 'إفراغ'}
        cancelLabel={isEn ? 'Cancel' : 'إلغاء'}
        onConfirm={() => {
          emptyTrash();
          showToast('تم إفراغ سلة المحذوفات.');
        }}
        onCancel={() => setEmptyTrashOpen(false)}
      />
    </div>
  );
};
