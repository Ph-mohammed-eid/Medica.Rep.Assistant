import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Cloud,
  CloudOff,
  FileText,
  Home,
  MapPin,
  Menu,
  Moon,
  Plus,
  Search,
  Settings,
  ShoppingBag,
  Stethoscope,
  Sun,
  User,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import type { Doctor, TabId } from './types';
import { useWorkspace } from './context/WorkspaceContext';
import { daysBetween, getGreetingTitle, getLocalToday, matchesSmartSearch } from './lib/utils';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReportCardModal } from './components/ReportCardModal';
import { Modal } from './components/ui/Modal';
import { HomeView } from './views/HomeView';
import { PlanView } from './views/PlanView';
import { VisitsView } from './views/VisitsView';
import { OrdersView } from './views/OrdersView';
import { LibraryView } from './views/LibraryView';
import { DoctorsView } from './views/DoctorsView';
import { MapView } from './views/MapView';
import { SettingsView } from './views/SettingsView';

export default function App() {
  const { data, ready, user, isOnline, syncStatus, toast, updateSettings } = useWorkspace();
  const isEn = data.settings.lang === 'en';

  const [tab, setTab] = useState<TabId>('home');
  const [moreOpen, setMoreOpen] = useState(false);
  const [visitDoctor, setVisitDoctor] = useState<Doctor | null>(null);
  const [mapDoctor, setMapDoctor] = useState<Doctor | null>(null);
  const [backupDismissed, setBackupDismissed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickSearch, setQuickSearch] = useState('');

  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.photoURL]);

  const greetingTitle = getGreetingTitle(
    isEn,
    data.settings.repName,
    user?.displayName,
    user?.email
  );

  const quickDoctors = useMemo(() => {
    const today = getLocalToday();
    const hidden = new Set(data.settings.hiddenSpecialties || []);
    return data.doctors
      .filter((d) => !hidden.has((d.specialty || 'غير محدد').trim()))
      .filter((d) =>
        matchesSmartSearch([d.name, d.specialty, d.pharmacy, d.region, d.mainStreet], quickSearch)
      )
      .sort((a, b) => {
        const aDays = a.lastVisit ? daysBetween(a.lastVisit, today) : 99999;
        const bDays = b.lastVisit ? daysBetween(b.lastVisit, today) : 99999;
        return bDays - aDays;
      })
      .slice(0, 12);
  }, [data.doctors, data.settings.hiddenSpecialties, quickSearch]);

  const navigate = (next: TabId) => {
    setTab(next);
    setMoreOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickVisit = (doctor: Doctor) => {
    setVisitDoctor(doctor);
    navigate('visits');
  };

  const handleOpenOnMap = (doctor: Doctor) => {
    setMapDoctor(doctor);
    navigate('map');
  };

  const hasUserData =
    data.doctors.length > 0 ||
    data.visits.length > 0 ||
    data.orders.length > 0 ||
    data.products.length > 0;

  const showBackupReminder = useMemo(() => {
    if (backupDismissed || user || !hasUserData) return false;
    if (!data.lastBackupDate) return true;
    return daysBetween(data.lastBackupDate, getLocalToday()) >= (data.settings.backupDays || 7);
  }, [backupDismissed, user, hasUserData, data.lastBackupDate, data.settings.backupDays]);

  const navItems: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'home', label: isEn ? 'Home' : 'الرئيسية', icon: Home },
    { id: 'plan', label: isEn ? 'Plan' : 'الخطة', icon: CalendarDays },
    { id: 'visits', label: isEn ? 'Visit' : 'زيارة', icon: Stethoscope },
    { id: 'doctors', label: isEn ? 'Doctors' : 'الأطباء', icon: Users },
    { id: 'orders', label: isEn ? 'Orders' : 'الطلبيات', icon: ShoppingBag },
    { id: 'library', label: isEn ? 'Library' : 'المكتبة', icon: BookOpen },
    { id: 'map', label: isEn ? 'Map' : 'الخريطة', icon: MapPin },
  ];

  const isMoreActive = tab === 'orders' || tab === 'library' || tab === 'map' || tab === 'settings';

  if (!ready) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-6 text-center gap-3">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-teal-700 to-teal-500 text-white flex items-center justify-center shadow-lg">
          <User className="w-7 h-7" />
        </div>
        <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">
          مساعد المندوب الدوائي
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">جاري تحميل بياناتك المحلية...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar: 3 clean zones on desktop, compact bar on mobile */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 pt-safe no-print">
        <div className="max-w-7xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-3">
          {/* Zone 1: Single-line Brand */}
          <button
            type="button"
            onClick={() => navigate('home')}
            className="flex items-center gap-2 min-w-0 shrink-0"
          >
            {user?.photoURL && !avatarFailed ? (
              <img
                src={user.photoURL}
                alt={user.displayName || ''}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-8 h-8 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-teal-700 to-teal-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                <User className="w-4 h-4" />
              </div>
            )}
            <span className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap truncate max-w-[170px] sm:max-w-[230px]">
              {greetingTitle}
            </span>
          </button>

          {/* Zone 2: Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1 overflow-x-auto no-scrollbar" aria-label="Primary">
            {navItems.map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigate(id)}
                  className={`inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Compact Actions */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton lang={data.settings.lang} variant="button" />
            </div>
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label={isEn ? 'Report Card' : 'بطاقة التقرير'}
              title={isEn ? 'Supervisor Report Card' : 'بطاقة التقرير للمشرف'}
            >
              <FileText className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                updateSettings({ theme: data.settings.theme === 'dark' ? 'light' : 'dark' })
              }
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label={isEn ? 'Toggle theme' : 'تبديل الوضع الليلي'}
            >
              {data.settings.theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => navigate('settings')}
              className={`min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl transition-colors ${
                tab === 'settings'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              aria-label={isEn ? 'Settings & Cloud' : 'الإعدادات والمزامنة'}
              title={
                syncStatus === 'synced'
                  ? isEn
                    ? 'Synced'
                    : 'متزامن'
                  : isEn
                    ? 'Settings'
                    : 'الإعدادات'
              }
            >
              {user && isOnline && syncStatus === 'synced' ? (
                <Cloud className="w-4 h-4" />
              ) : user && !isOnline ? (
                <CloudOff className="w-4 h-4 text-amber-500" />
              ) : (
                <Settings className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Subtle Offline Banner (only when disconnected) */}
      {!isOnline && (
        <div className="bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800 px-4 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-center gap-2 no-print">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>
            {isEn
              ? 'Offline mode active — all changes are saved safely on your device.'
              : 'تعمل الآن بدون إنترنت — جميع تعديلاتك تُحفظ محلياً بأمان.'}
          </span>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-5 pt-4 pb-24 md:pb-8 space-y-4">
        {showBackupReminder && (
          <div className="rounded-2xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs no-print">
            <span className="text-teal-900 dark:text-teal-100 leading-relaxed">
              {isEn
                ? 'Keep your data safe across phones: enable free Google cloud sync or download a backup.'
                : 'احفظ بياناتك من الضياع: فعّل المزامنة السحابية الخاصة بحساب Google أو نزّل نسخة احتياطية.'}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => navigate('settings')}
                className="min-h-[34px] px-3 rounded-lg bg-teal-700 text-white font-semibold"
              >
                {isEn ? 'Open Settings' : 'تفعيل الآن'}
              </button>
              <button
                type="button"
                onClick={() => setBackupDismissed(true)}
                className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-teal-800 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/50"
                aria-label="إغلاق التذكير"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {tab === 'home' && <HomeView onNavigate={navigate} onQuickVisit={handleQuickVisit} />}
        {tab === 'plan' && <PlanView />}
        {tab === 'visits' && (
          <VisitsView
            preselectedDoctor={visitDoctor}
            onClearPreselected={() => setVisitDoctor(null)}
          />
        )}
        {tab === 'orders' && <OrdersView />}
        {tab === 'library' && <LibraryView />}
        {tab === 'doctors' && (
          <DoctorsView onStartVisit={handleQuickVisit} onOpenOnMap={handleOpenOnMap} />
        )}
        {tab === 'map' && (
          <MapView
            focusedDoctor={mapDoctor}
            onClearFocused={() => setMapDoctor(null)}
            onStartVisit={handleQuickVisit}
          />
        )}
        {tab === 'settings' && <SettingsView />}
      </main>

      {/* Fixed Mobile Bottom Navigation */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe no-print"
        aria-label="Mobile Navigation"
      >
        <div className="grid grid-cols-5 h-14">
          {(
            [
              { id: 'home', label: isEn ? 'Home' : 'الرئيسية', icon: Home },
              { id: 'plan', label: isEn ? 'Plan' : 'الخطة', icon: CalendarDays },
              { id: 'visits', label: isEn ? 'Visit' : 'زيارة', icon: Stethoscope },
              { id: 'doctors', label: isEn ? 'Doctors' : 'الأطباء', icon: Users },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'text-teal-700 dark:text-teal-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
              isMoreActive
                ? 'text-teal-700 dark:text-teal-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Menu className="w-5 h-5" />
            <span>{isEn ? 'More' : 'المزيد'}</span>
          </button>
        </div>
      </nav>

      {/* Mobile "More" Bottom Sheet */}
      <Modal
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title={isEn ? 'More Sections' : 'أقسام إضافية'}
        maxWidth="max-w-sm"
      >
        <div className="space-y-2">
          {(
            [
              {
                id: 'orders' as TabId,
                label: isEn ? 'Orders & Bonus Calculator' : 'الطلبيات وحاسبة البونص',
                icon: ShoppingBag,
              },
              {
                id: 'library' as TabId,
                label: isEn ? 'Scientific Library' : 'المكتبة العلمية والدراسات',
                icon: BookOpen,
              },
              {
                id: 'map' as TabId,
                label: isEn ? 'Field Map & Routes' : 'الخريطة والمسار الميداني',
                icon: MapPin,
              },
              {
                id: 'settings' as TabId,
                label: isEn ? 'Settings, Cloud Sync & Backup' : 'الإعدادات، السحابة والمحذوفات',
                icon: Settings,
              },
            ]
          ).map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                className={`w-full min-h-[48px] flex items-center gap-3 px-4 rounded-2xl text-sm font-semibold border transition-colors ${
                  active
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-slate-50 dark:bg-slate-800/70 text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-700'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setMoreOpen(false);
              setReportOpen(true);
            }}
            className="w-full min-h-[48px] flex items-center gap-3 px-4 rounded-2xl text-sm font-semibold border bg-slate-50 dark:bg-slate-800/70 text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-700"
          >
            <FileText className="w-5 h-5 shrink-0 text-teal-700 dark:text-teal-400" />
            <span>{isEn ? 'Supervisor Report Card' : 'بطاقة التقرير اليومي / الشهري'}</span>
          </button>
          <div className="pt-2">
            <PWAInstallButton lang={data.settings.lang} variant="menuItem" />
          </div>
        </div>
      </Modal>

      {/* Floating Quick-Visit Action Button */}
      {tab !== 'visits' && (
        <button
          type="button"
          onClick={() => {
            setQuickSearch('');
            setQuickOpen(true);
          }}
          className="fixed bottom-20 left-4 md:bottom-6 md:left-6 z-20 inline-flex items-center gap-2 min-h-[48px] px-4 rounded-full bg-teal-700 hover:bg-teal-800 active:scale-95 text-white text-xs sm:text-sm font-bold shadow-lg transition-transform no-print"
          aria-label={isEn ? 'Quick visit' : 'زيارة سريعة'}
        >
          <Plus className="w-5 h-5" />
          <span className="hidden sm:inline">{isEn ? 'Quick Visit' : 'زيارة سريعة'}</span>
        </button>
      )}

      {/* Quick Visit Picker Modal */}
      <Modal
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        title={isEn ? 'Quick Visit' : 'تسجيل زيارة سريعة'}
        subtitle={
          isEn
            ? 'Sorted by overdue / least recently visited first'
            : 'الأطباء الأقدم زيارةً أو غير المزارين يظهرون أولاً'
        }
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
            <input
              type="search"
              value={quickSearch}
              onChange={(e) => setQuickSearch(e.target.value)}
              placeholder={isEn ? 'Smart search doctor...' : 'بحث ذكي عن طبيب أو صيدلية...'}
              className="w-full min-h-[44px] pr-9 pl-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          {quickDoctors.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
              {data.doctors.length === 0
                ? isEn
                  ? 'Add doctors first to log visits.'
                  : 'أضف أطباء إلى الدليل أولاً.'
                : isEn
                  ? 'No matching doctors.'
                  : 'لا توجد نتائج مطابقة.'}
            </p>
          ) : (
            <div className="space-y-1.5 max-h-72 overflow-y-auto">
              {quickDoctors.map((d) => {
                const days = d.lastVisit ? daysBetween(d.lastVisit, getLocalToday()) : null;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      setQuickOpen(false);
                      handleQuickVisit(d);
                    }}
                    className="w-full text-right p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-teal-500 hover:bg-teal-50/50 dark:hover:bg-teal-950/30 flex items-center justify-between gap-2 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {d.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {[d.specialty, d.pharmacy].filter(Boolean).join(' • ') || '—'}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-mono shrink-0 ${
                        days === null || days > (data.settings.revisitDays || 14)
                          ? 'text-rose-600 dark:text-rose-400 font-semibold'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {days === null
                        ? isEn
                          ? 'New'
                          : 'جديد'
                        : isEn
                          ? `${days}d ago`
                          : `قبل ${days}ي`}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      <ReportCardModal open={reportOpen} onClose={() => setReportOpen(false)} />

      {/* Floating Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] px-4 py-2.5 rounded-2xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs sm:text-sm font-semibold shadow-xl text-center no-print"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
