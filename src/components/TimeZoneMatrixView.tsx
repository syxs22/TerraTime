import React, { useMemo } from 'react';
import { Moon, Sun, Sunset } from 'lucide-react';
import { WORLD_CITIES, type WorldCity } from '../data/cities';
import {
  formatLocalDate,
  formatLocalTime,
  formatUtcOffset,
  getSolarMetrics,
  getSubsolarPoint,
  getTimeZoneOffsetMinutes,
} from '../utils/astronomy';
import { quantizeSolarBucketMs } from '../utils/globeGraphics';

interface TimeZoneMatrixViewProps {
  currentTime: Date;
  use24Hour: boolean;
  onSelectCityAndOpenMap: (city: WorldCity) => void;
}

export const TimeZoneMatrixView: React.FC<TimeZoneMatrixViewProps> = React.memo(({
  currentTime,
  use24Hour,
  onSelectCityAndOpenMap,
}) => {
  const bucketMs = quantizeSolarBucketMs(currentTime.getTime(), 15000);
  const bucketTime = useMemo(() => new Date(bucketMs), [bucketMs]);
  const userOffsetMinutes = useMemo(() => -bucketTime.getTimezoneOffset(), [bucketTime]);

  const groups = useMemo(() => {
    const subsolar = getSubsolarPoint(bucketTime);
    const byOffset = new Map<number, Array<{ city: WorldCity; phase: ReturnType<typeof getSolarMetrics>['phase'] }>>();
    for (const city of WORLD_CITIES) {
      const offset = getTimeZoneOffsetMinutes(bucketTime, city.timeZone);
      const solar = getSolarMetrics(city.lat, city.lon, bucketTime, subsolar);
      const list = byOffset.get(offset) ?? [];
      list.push({ city, phase: solar.phase });
      byOffset.set(offset, list);
    }
    return Array.from(byOffset.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([offsetMinutes, items]) => ({
        offsetMinutes,
        offsetLabel: formatUtcOffset(offsetMinutes),
        items: items.sort((a, b) => a.city.name.localeCompare(b.city.name)),
      }));
  }, [bucketTime]);

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-[#07090E] p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
              Global Time Zone Matrix
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Active UTC offsets across all continents including half-hour and 45-minute zones. Select any city to inspect it on the world map.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {groups.length} active offsets · {WORLD_CITIES.length} cities
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {groups.map((group) => {
            const sample = group.items[0].city;
            const isUserZone = group.offsetMinutes === userOffsetMinutes;
            return (
              <div
                key={group.offsetMinutes}
                className={`bg-white dark:bg-[#0B0F18] border rounded-md overflow-hidden flex flex-col ${
                  isUserZone
                    ? 'border-cyan-600/60 dark:border-cyan-500/50'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="px-4 py-3 bg-slate-50 dark:bg-[#0E1420] border-b border-slate-200 dark:border-slate-800 flex items-baseline justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-cyan-700 dark:text-cyan-300">
                        {group.offsetLabel}
                      </span>
                      {isUserZone && (
                        <span className="text-[11px] font-medium text-cyan-700 dark:text-cyan-400">
                          · Your Zone
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {formatLocalDate(bucketTime, sample.timeZone)}
                    </div>
                  </div>

                  <div className="font-mono tabular-nums text-xl font-semibold text-slate-900 dark:text-slate-100">
                    {formatLocalTime(bucketTime, sample.timeZone, use24Hour, false)}
                  </div>
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800/70">
                  {group.items.map(({ city, phase }) => (
                    <button
                      key={city.id}
                      type="button"
                      onClick={() => onSelectCityAndOpenMap(city)}
                      className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {city.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {city.country} · {city.timeZone}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 shrink-0">
                        {phase === 'Daylight' ? (
                          <Sun className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        ) : phase === 'Night' ? (
                          <Moon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                        ) : (
                          <Sunset className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                        )}
                        <span>
                          {phase === 'Daylight'
                            ? 'Day'
                            : phase === 'Night'
                              ? 'Night'
                              : 'Twilight'}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});
TimeZoneMatrixView.displayName = 'TimeZoneMatrixView';
