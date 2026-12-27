import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface Props {
  lang?: 'ar' | 'en';
  variant?: 'button' | 'menuItem';
}

export const PWAInstallButton: React.FC<Props> = ({ lang = 'ar', variant = 'button' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;
  if (!isInstallable && !isIOS) return null;

  const isAr = lang === 'ar';

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'menuItem' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full min-h-[48px] flex items-center justify-between px-4 py-3 rounded-2xl bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200 border border-teal-200 dark:border-teal-800 text-sm font-semibold active:scale-[0.98] transition-transform"
        >
          <span className="flex items-center gap-3">
            <Download className="w-5 h-5" />
            <span>{isAr ? 'تثبيت التطبيق على الهاتف' : 'Install App on Phone'}</span>
          </span>
          <span className="text-xs opacity-75">{isIOS ? 'iPhone' : 'Android'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{isAr ? 'تثبيت التطبيق' : 'Install App'}</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isAr ? 'تثبيت على iPhone / iPad' : 'Install on iPhone / iPad'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label={isAr ? 'إغلاق' : 'Close'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="space-y-3 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              <li className="flex items-start gap-2.5">
                <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">1.</span>
                <span>
                  {isAr ? (
                    <>
                      افتح التطبيق في متصفح <strong>Safari</strong> واضغط زر{' '}
                      <strong className="inline-flex items-center gap-1">
                        المشاركة <Share className="w-3.5 h-3.5 inline" />
                      </strong>{' '}
                      أسفل الشاشة.
                    </>
                  ) : (
                    <>
                      Open in <strong>Safari</strong> and tap the{' '}
                      <strong className="inline-flex items-center gap-1">
                        Share <Share className="w-3.5 h-3.5 inline" />
                      </strong>{' '}
                      button.
                    </>
                  )}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">2.</span>
                <span>
                  {isAr ? (
                    <>
                      اختر <strong>إضافة إلى الشاشة الرئيسية</strong> (Add to Home Screen).
                    </>
                  ) : (
                    <>
                      Scroll down and tap <strong>Add to Home Screen</strong>.
                    </>
                  )}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">3.</span>
                <span>
                  {isAr
                    ? 'سيعمل التطبيق بملء الشاشة وبدون إنترنت كأي تطبيق أصلي.'
                    : 'It will launch full-screen and offline like a native app.'}
                </span>
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors"
            >
              {isAr ? 'حسناً' : 'Got it'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
