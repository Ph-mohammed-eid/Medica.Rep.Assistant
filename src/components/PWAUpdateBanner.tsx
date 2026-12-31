import React from 'react';
import { RefreshCw, ShieldAlert, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useWorkspace } from '../context/WorkspaceContext';

export const PWAUpdateBanner: React.FC = () => {
  const { data, hasUnsavedDraft } = useWorkspace();
  const isEn = data.settings.lang === 'en';

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(err) {
      console.warn('SW registration skipped:', err);
    },
  });

  if (!needRefresh) return null;

  return (
    <div
      role="status"
      className={`border-b px-4 py-2.5 text-xs no-print ${
        hasUnsavedDraft
          ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-100'
          : 'bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-800 text-sky-950 dark:text-sky-100'
      }`}
    >
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {hasUnsavedDraft ? (
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          ) : (
            <RefreshCw className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0" />
          )}
          <span className="leading-relaxed">
            {hasUnsavedDraft
              ? isEn
                ? 'App update ready — save your current draft first so no edits are lost.'
                : 'يوجد تحديث جديد جاهز — احفظ تعديلاتك الحالية أولاً لتطبيق التحديث بأمان دون فقدان البيانات.'
              : isEn
                ? 'A newer version of the app is ready.'
                : 'يتوفر تحديث جديد للتطبيق جاهز للتفعيل الآن.'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!hasUnsavedDraft && (
            <button
              type="button"
              onClick={() => void updateServiceWorker(true)}
              className="min-h-[34px] px-3 rounded-lg bg-sky-700 hover:bg-sky-800 text-white font-semibold"
            >
              {isEn ? 'Update now' : 'تحديث الآن'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setNeedRefresh(false)}
            className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
            aria-label={isEn ? 'Dismiss' : 'تأجيل'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
