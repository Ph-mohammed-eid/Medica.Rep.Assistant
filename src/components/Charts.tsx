import React from 'react';

interface BarPair {
  label: string;
  target: number;
  sold: number;
}

export const TargetVsActualChart: React.FC<{ items: BarPair[]; isEn?: boolean }> = ({
  items,
  isEn = false,
}) => {
  if (!items.length) {
    return (
      <div className="h-52 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        {isEn ? 'Add products to compare target vs sales' : 'أضف أصنافاً لعرض الهدف مقابل المبيعات'}
      </div>
    );
  }

  const maxVal = Math.max(50, Math.ceil(Math.max(...items.flatMap((i) => [i.target, i.sold])) / 50) * 50);

  return (
    <div className="space-y-3">
      <div className="h-48 flex items-end justify-around gap-3 pt-4 pb-1 px-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto no-scrollbar">
        {items.slice(0, 7).map((item, idx) => {
          const tH = Math.max(4, Math.round((item.target / maxVal) * 100));
          const sH = Math.max(item.sold > 0 ? 4 : 0, Math.round((item.sold / maxVal) * 100));
          const pct = item.target > 0 ? Math.round((item.sold / item.target) * 100) : 0;
          return (
            <div key={idx} className="flex flex-col items-center gap-1.5 min-w-[54px] h-full justify-end">
              <span className="text-[11px] font-mono font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                {pct}%
              </span>
              <div className="flex items-end gap-1 h-[126px]">
                <div
                  className="w-4 sm:w-5 rounded-t-md bg-slate-200 dark:bg-slate-700 transition-all"
                  style={{ height: `${tH}%` }}
                  title={`${isEn ? 'Target' : 'الهدف'}: ${item.target}`}
                />
                <div
                  className="w-4 sm:w-5 rounded-t-md bg-teal-700 dark:bg-teal-500 transition-all"
                  style={{ height: `${sH}%` }}
                  title={`${isEn ? 'Actual' : 'المبيعات'}: ${item.sold}`}
                />
              </div>
              <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300 truncate max-w-[64px]">
                {item.label}
              </span>
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 dark:bg-slate-700" />
          {isEn ? 'Monthly target' : 'الهدف الشهري'}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-teal-700 dark:bg-teal-500" />
          {isEn ? 'Actual sales' : 'المبيعات الفعلية'}
        </span>
      </div>
    </div>
  );
};

interface BreakdownItem {
  label: string;
  value: number;
  suffix?: string;
}

const CHART_COLORS = [
  '#0f766e',
  '#0284c7',
  '#059669',
  '#d97706',
  '#6366f1',
  '#e11d48',
  '#0891b2',
  '#65a30d',
];

export const BreakdownBarChart: React.FC<{ items: BreakdownItem[]; isEn?: boolean }> = ({
  items,
  isEn = false,
}) => {
  if (!items.length) {
    return (
      <div className="h-52 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        {isEn ? 'No data yet' : 'لا توجد بيانات كافية بعد'}
      </div>
    );
  }
  const max = Math.max(1, ...items.map((x) => x.value));

  return (
    <div className="space-y-3 py-1">
      {items.slice(0, 7).map((it, i) => {
        const pct = Math.min(100, Math.round((it.value / max) * 100));
        return (
          <div key={it.label} className="space-y-1">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                {it.label}
              </span>
              <span className="font-mono font-semibold text-slate-600 dark:text-slate-400 tabular-nums shrink-0">
                {it.value}
                {it.suffix || ''}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.max(it.value > 0 ? 4 : 0, pct)}%`,
                  backgroundColor: CHART_COLORS[i % CHART_COLORS.length],
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface ActivityDay {
  label: string;
  count: number;
}

export const WeeklyActivityChart: React.FC<{
  days: ActivityDay[];
  dailyGoal: number;
  isEn?: boolean;
}> = ({ days, dailyGoal, isEn = false }) => {
  const maxV = Math.max(dailyGoal + 2, ...days.map((d) => d.count), 5);
  const goalPct = Math.min(100, Math.round((dailyGoal / maxV) * 100));

  return (
    <div className="space-y-3">
      <div className="relative h-44 flex items-end justify-between gap-2 pt-5 pb-1 px-1 border-b border-slate-200 dark:border-slate-800">
        <div
          className="absolute inset-x-0 border-t border-dashed border-amber-500/70 pointer-events-none"
          style={{ bottom: `${goalPct}%` }}
        />
        {days.map((d, i) => {
          const hPct = Math.round((d.count / maxV) * 100);
          const met = d.count >= dailyGoal;
          return (
            <div key={i} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
              <span className="text-[10px] font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                {d.count > 0 ? d.count : ''}
              </span>
              <div
                className={`w-full max-w-[28px] rounded-t-md transition-all ${
                  met
                    ? 'bg-emerald-600 dark:bg-emerald-500'
                    : 'bg-teal-700 dark:bg-teal-500'
                }`}
                style={{ height: `${Math.max(d.count > 0 ? 4 : 0, hPct)}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-2 px-1">
        {days.map((d, i) => (
          <span
            key={i}
            className="flex-1 text-center text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums"
          >
            {d.label}
          </span>
        ))}
      </div>
      <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-teal-700 dark:bg-teal-500" />
          {isEn ? 'Visits logged' : 'الزيارات اليومية'}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 border-t border-dashed border-amber-500" />
          {isEn ? `Daily goal (${dailyGoal})` : `الهدف اليومي (${dailyGoal})`}
        </span>
      </div>
    </div>
  );
};
