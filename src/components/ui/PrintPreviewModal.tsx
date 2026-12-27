import React from 'react';
import { Printer, X } from 'lucide-react';

interface PrintReportProps {
  open: boolean;
  title: string;
  subtitle?: string;
  headers: string[];
  rows: (string | number)[][];
  onClose: () => void;
}

export const PrintPreviewModal: React.FC<PrintReportProps> = ({
  open,
  title,
  subtitle,
  headers,
  rows,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5 print-only-root"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden print-only-root"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 no-print">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة / حفظ PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-auto flex-1 p-5 bg-white text-slate-900 print-only-root">
          <div className="mb-4 pb-3 border-b border-slate-300 flex items-baseline justify-between gap-4">
            <h2 className="text-lg font-bold text-teal-800">{title}</h2>
            {subtitle && <span className="text-xs text-slate-600">{subtitle}</span>}
          </div>
          <table className="w-full border-collapse text-xs print-table">
            <thead>
              <tr>
                {headers.map((h, i) => (
                  <th
                    key={i}
                    className="border border-slate-300 bg-slate-100 px-2.5 py-2 text-right font-semibold text-slate-800 whitespace-nowrap"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={headers.length}
                    className="border border-slate-300 px-3 py-6 text-center text-slate-500"
                  >
                    لا توجد بيانات للعرض.
                  </td>
                </tr>
              ) : (
                rows.map((r, ri) => (
                  <tr key={ri} className={ri % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                    {r.map((cell, ci) => (
                      <td
                        key={ci}
                        className="border border-slate-300 px-2.5 py-2 text-right text-slate-900 align-top tabular-nums"
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
