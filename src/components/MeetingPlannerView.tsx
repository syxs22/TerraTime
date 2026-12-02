import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Globe,
  Moon,
  Plus,
  RotateCcw,
  Search,
  Star,
  Sun,
  Sunrise,
  X,
} from 'lucide-react';
import { matchesCityQuery, WORLD_CITIES, type WorldCity } from '../data/cities';
import {
  formatLocalTime,
  formatUtcOffset,
  getTimeZoneOffsetMinutes,
} from '../utils/astronomy';
import {
  buildPlannerGrid,
  formatDayDeltaTag,
  formatGridSlotLabel,
  formatMeetingInviteText,
  getDayDelta,
  type AvailabilityBand,
  type WorkHoursConfig,
} from '../utils/planner';
import { quantizeSolarBucketMs } from '../utils/globeGraphics';

interface MeetingPlannerViewProps {
  currentTime: Date;
  pinnedCities: WorldCity[];
  use24Hour: boolean;
  onToggle24Hour: () => void;
  onTogglePin: (cityId: string) => void;
  onRestoreDefaultPins: () => void;
  onSelectTime: (date: Date) => void;
  onSelectCityAndOpenMap: (city: WorldCity) => void;
}

interface WorkPreset {
  id: string;
  label: string;
  config: WorkHoursConfig;
}

const WORK_PRESETS: WorkPreset[] = [
  {
    id: '8-17',
    label: '08:00–17:00',
    config: { workStartHour: 8, workEndHour: 17, awakeStartHour: 6, awakeEndHour: 22 },
  },
  {
    id: '9-18',
    label: '09:00–18:00',
    config: { workStartHour: 9, workEndHour: 18, awakeStartHour: 7, awakeEndHour: 22 },
  },
  {
    id: '10-19',
    label: '10:00–19:00',
    config: { workStartHour: 10, workEndHour: 19, awakeStartHour: 8, awakeEndHour: 23 },
  },
];

const DURATION_OPTIONS = [30, 60, 90, 120] as const;

function BandTextLabel({ band }: { band: AvailabilityBand }) {
  if (band === 'work') {
    return (
      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-medium">
        <Sun className="w-3 h-3 shrink-0" />
        <span>Work</span>
      </span>
    );
  }
  if (band === 'shoulder') {
    return (
      <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-medium">
        <Sunrise className="w-3 h-3 shrink-0" />
        <span>Awake</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 font-medium">
      <Moon className="w-3 h-3 shrink-0" />
      <span>Night</span>
    </span>
  );
}

export const MeetingPlannerView: React.FC<MeetingPlannerViewProps> = React.memo(({
  currentTime,
  pinnedCities,
  use24Hour,
  onToggle24Hour,
  onTogglePin,
  onRestoreDefaultPins,
  onSelectTime,
  onSelectCityAndOpenMap,
}) => {
  const [referenceCityId, setReferenceCityId] = useState<string>(
    () => pinnedCities[0]?.id ?? 'new-york'
  );
  const [workPresetId, setWorkPresetId] = useState<string>('9-18');
  const [durationMin, setDurationMin] = useState<number>(60);
  const [minuteOffset, setMinuteOffset] = useState<0 | 30>(0);
  const [addQuery, setAddQuery] = useState('');
  const [copied, setCopied] = useState(false);

  const plannerTimeMs = quantizeSolarBucketMs(currentTime.getTime(), 60000);
  const plannerTime = useMemo(() => new Date(plannerTimeMs), [plannerTimeMs]);

  const activePreset = useMemo(
    () => WORK_PRESETS.find((p) => p.id === workPresetId) ?? WORK_PRESETS[1],
    [workPresetId]
  );

  const referenceCity = useMemo(() => {
    return pinnedCities.find((c) => c.id === referenceCityId) ?? pinnedCities[0] ?? null;
  }, [pinnedCities, referenceCityId]);

  const referenceTimeZone = referenceCity?.timeZone ?? 'UTC';

  const grid = useMemo(
    () =>
      buildPlannerGrid(
        pinnedCities,
        referenceTimeZone,
        plannerTime,
        minuteOffset,
        activePreset.config,
        use24Hour
      ),
    [pinnedCities, referenceTimeZone, plannerTime, minuteOffset, activePreset, use24Hour]
  );

  const activeColumn = grid.columns[grid.activeColumnIndex] ?? grid.columns[0];

  const pinnedSet = useMemo(() => new Set(pinnedCities.map((c) => c.id)), [pinnedCities]);

  const searchSuggestions = useMemo(() => {
    if (!addQuery.trim()) return [];
    return WORLD_CITIES.filter(
      (c) => !pinnedSet.has(c.id) && matchesCityQuery(c, addQuery)
    ).slice(0, 8);
  }, [addQuery, pinnedSet]);

  // Also find highest-overlap column(s) even if no window avoids night for 100% of cities
  const compromiseColumns = useMemo(() => {
    if (pinnedCities.length === 0) return [];
    const scored = [...grid.columns].sort((a, b) => {
      if (a.nightCount !== b.nightCount) return a.nightCount - b.nightCount;
      return b.workCount - a.workCount;
    });
    const bestNight = scored[0]?.nightCount ?? 0;
    const bestWork = scored[0]?.workCount ?? 0;
    return scored.filter((c) => c.nightCount === bestNight && c.workCount === bestWork).slice(0, 3);
  }, [grid.columns, pinnedCities.length]);

  const selectedEndDate = useMemo(
    () => new Date(plannerTime.getTime() + durationMin * 60000),
    [plannerTime, durationMin]
  );

  const inviteText = useMemo(
    () =>
      formatMeetingInviteText(
        pinnedCities,
        plannerTime,
        durationMin,
        referenceTimeZone,
        use24Hour
      ),
    [pinnedCities, plannerTime, durationMin, referenceTimeZone, use24Hour]
  );

  const handleCopyInvite = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(inviteText);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = inviteText;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleSelectHour = (slotDate: Date) => {
    onSelectTime(slotDate);
  };

  const handleMinuteChange = (nextMinute: 0 | 30) => {
    setMinuteOffset(nextMinute);
    const updated = new Date(currentTime);
    updated.setUTCMinutes(
      updated.getUTCMinutes() - (updated.getUTCMinutes() % 60) + nextMinute,
      0,
      0
    );
    onSelectTime(updated);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-[#07090E] p-3.5 sm:p-5">
      <div className="max-w-7xl mx-auto space-y-4">
        {/* Header & Planner Controls */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3.5">
          <div className="max-w-2xl">
            <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 dark:text-slate-100">
              Meeting Planner &amp; 24-Hour Overlap
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              Compare 24-hour working windows across your pinned cities, click any hour column to inspect that exact moment, and copy formatted meeting times.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Add City Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={addQuery}
                onChange={(e) => setAddQuery(e.target.value)}
                placeholder="Add city to planner..."
                aria-label="Add city to planner"
                className="bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 focus:border-cyan-600 dark:focus:border-cyan-500/60 focus:outline-none rounded-md pl-8 pr-7 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 w-52"
              />
              {addQuery && (
                <button
                  type="button"
                  onClick={() => setAddQuery('')}
                  aria-label="Clear add city search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {addQuery.trim().length > 0 && (
                <div className="absolute right-0 mt-1 w-72 z-30 bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 rounded-md shadow-lg dark:shadow-none divide-y divide-slate-200 dark:divide-slate-800 max-h-64 overflow-y-auto">
                  {searchSuggestions.length === 0 ? (
                    <div className="px-3 py-2.5 text-xs text-slate-500">
                      No matching unpinned cities found.
                    </div>
                  ) : (
                    searchSuggestions.map((city) => {
                      const offset = getTimeZoneOffsetMinutes(currentTime, city.timeZone);
                      return (
                        <button
                          key={city.id}
                          type="button"
                          onClick={() => {
                            onTogglePin(city.id);
                            setAddQuery('');
                          }}
                          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                              {city.name}, {city.country}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                              {formatUtcOffset(offset)} · {city.timeZone}
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-700 dark:text-cyan-300 shrink-0">
                            <Plus className="w-3 h-3" />
                            Add
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Work Window Presets */}
            <div
              className="flex items-center gap-0.5 p-0.5 bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 rounded-md"
              role="group"
              aria-label="Working hours window"
            >
              {WORK_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setWorkPresetId(preset.id)}
                  className={`px-2 py-1 text-[11px] font-mono rounded transition-colors whitespace-nowrap shrink-0 ${
                    workPresetId === preset.id
                      ? 'bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-medium'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* 24H / 12H Toggle */}
            <button
              type="button"
              onClick={onToggle24Hour}
              className="px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 rounded-md text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600 transition-colors whitespace-nowrap shrink-0"
            >
              {use24Hour ? '24H' : '12H'}
            </button>
          </div>
        </div>

        {/* Empty State */}
        {pinnedCities.length === 0 ? (
          <div className="bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 rounded-md p-8 text-center space-y-4">
            <div className="inline-flex items-center justify-center w-10 h-10 rounded-md bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 mx-auto">
              <Clock className="w-5 h-5" />
            </div>
            <div className="max-w-md mx-auto space-y-1.5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                No cities pinned for comparison
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Add cities using the search bar above or restore the default global team cities to see their 24-hour overlap.
              </p>
            </div>
            <button
              type="button"
              onClick={onRestoreDefaultPins}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restore Default Cities
            </button>
          </div>
        ) : (
          <>
            {/* Best Overlap Strip */}
            <div className="bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 rounded-md px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {grid.bestWindows.length > 0
                    ? grid.bestWindows[0].quality === 'ideal'
                      ? `Ideal Work-Hours Overlap (${grid.bestWindows.length} window${
                          grid.bestWindows.length > 1 ? 's' : ''
                        })`
                      : `Best Awake Overlap (${grid.bestWindows.length} window${
                          grid.bestWindows.length > 1 ? 's' : ''
                        })`
                    : 'No single hour keeps all cities awake — best compromise slots:'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Anchored on{' '}
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {referenceCity?.name}
                  </span>{' '}
                  · {grid.referenceDateLabel}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {grid.bestWindows.length > 0
                  ? grid.bestWindows.slice(0, 4).map((win) => {
                      const startLbl = formatLocalTime(
                        win.startDate,
                        referenceTimeZone,
                        use24Hour,
                        false
                      );
                      const endLbl = formatLocalTime(
                        win.endDate,
                        referenceTimeZone,
                        use24Hour,
                        false
                      );
                      const isActiveInWindow =
                        grid.activeColumnIndex >= win.startHourIndex &&
                        grid.activeColumnIndex <= win.endHourIndex;
                      return (
                        <button
                          key={`${win.startHourIndex}-${win.endHourIndex}`}
                          type="button"
                          onClick={() => handleSelectHour(win.startDate)}
                          className={`px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                            isActiveInWindow
                              ? 'bg-cyan-500/15 border-cyan-600/60 dark:border-cyan-400/60 text-cyan-800 dark:text-cyan-200 font-semibold'
                              : win.quality === 'ideal'
                                ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20'
                                : 'bg-amber-500/10 border-amber-500/35 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20'
                          }`}
                        >
                          {startLbl}–{endLbl} ({win.lengthHours}h)
                        </button>
                      );
                    })
                  : compromiseColumns.map((col) => {
                      const startLbl = formatLocalTime(
                        col.slotDate,
                        referenceTimeZone,
                        use24Hour,
                        false
                      );
                      const awakeCount = pinnedCities.length - col.nightCount;
                      const isActive = col.hourIndex === grid.activeColumnIndex;
                      return (
                        <button
                          key={col.hourIndex}
                          type="button"
                          onClick={() => handleSelectHour(col.slotDate)}
                          className={`px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                            isActive
                              ? 'bg-cyan-500/15 border-cyan-600/60 dark:border-cyan-400/60 text-cyan-800 dark:text-cyan-200 font-semibold'
                              : 'bg-slate-50 dark:bg-[#07090E] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-500'
                          }`}
                        >
                          {startLbl} ({awakeCount}/{pinnedCities.length} awake)
                        </button>
                      );
                    })}
              </div>
            </div>

            {/* 24-Hour Interactive Timeline Matrix */}
            <div className="bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0E1420]">
                      <th className="sticky left-0 z-20 bg-slate-50 dark:bg-[#0E1420] border-r border-slate-200 dark:border-slate-800 px-2.5 sm:px-3.5 py-2 min-w-[156px] sm:min-w-[216px] text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        City · {referenceCity?.name}
                      </th>
                      {grid.columns.map((col) => {
                        const isActive = col.hourIndex === grid.activeColumnIndex;
                        const qualityBar =
                          col.quality === 'ideal'
                            ? 'bg-emerald-500'
                            : col.quality === 'workable'
                              ? 'bg-amber-500'
                              : 'bg-transparent';
                        const headerLbl = formatGridSlotLabel(col.refHour, 0, use24Hour);
                        return (
                          <th
                            key={col.hourIndex}
                            className={`p-0 min-w-[38px] sm:min-w-[40px] border-r border-slate-200/70 dark:border-slate-800/70 last:border-r-0 ${
                              isActive ? 'bg-cyan-500/15 dark:bg-cyan-500/15' : ''
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleSelectHour(col.slotDate)}
                              aria-label={`Select hour ${String(col.refHour).padStart(2, '0')}:00 in ${
                                referenceCity?.name ?? 'reference'
                              }`}
                              className="w-full h-full flex flex-col items-center justify-between pt-0 pb-1.5 px-0.5 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
                            >
                              <span className={`w-full h-1 ${qualityBar}`} />
                              <span
                                className={`font-mono tabular-nums text-[11px] mt-1 ${
                                  isActive
                                    ? 'font-bold text-cyan-800 dark:text-cyan-200'
                                    : 'font-medium text-slate-600 dark:text-slate-400'
                                }`}
                              >
                                {headerLbl}
                              </span>
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {pinnedCities.map((city, rowIdx) => {
                      const isRef = city.id === referenceCity?.id;
                      const currentOffset = getTimeZoneOffsetMinutes(currentTime, city.timeZone);
                      const activeCell = activeColumn?.cells[rowIdx];
                      const deltaTag = activeCell
                        ? formatDayDeltaTag(activeCell.dayDelta)
                        : null;

                      return (
                        <tr key={city.id} className="group">
                          <th
                            scope="row"
                            className="sticky left-0 z-10 bg-white dark:bg-[#0B0F18] group-hover:bg-slate-50 dark:group-hover:bg-[#0E1420] border-r border-slate-200 dark:border-slate-800 px-2.5 sm:px-3.5 py-2 font-normal align-middle transition-colors"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onSelectCityAndOpenMap(city)}
                                    className="text-xs font-semibold text-slate-900 dark:text-slate-100 hover:text-cyan-700 dark:hover:text-cyan-300 truncate text-left"
                                  >
                                    {city.name}
                                  </button>
                                  {deltaTag && (
                                    <span className="font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                      {deltaTag}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                                  {formatLocalTime(currentTime, city.timeZone, use24Hour, false)} ·{' '}
                                  {formatUtcOffset(currentOffset)}
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setReferenceCityId(city.id)}
                                  title={isRef ? 'Reference city' : `Set ${city.name} as reference`}
                                  aria-label={
                                    isRef
                                      ? `${city.name} is reference city`
                                      : `Set ${city.name} as reference city`
                                  }
                                  className={`p-1 rounded transition-colors ${
                                    isRef
                                      ? 'text-cyan-700 dark:text-cyan-300 bg-cyan-500/15'
                                      : 'text-slate-400 dark:text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                                  }`}
                                >
                                  <Star className={`w-3.5 h-3.5 ${isRef ? 'fill-current' : ''}`} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onTogglePin(city.id)}
                                  aria-label={`Remove ${city.name} from planner`}
                                  className="p-1 rounded text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </th>

                          {grid.columns.map((col) => {
                            const cell = col.cells[rowIdx];
                            const isActive = col.hourIndex === grid.activeColumnIndex;
                            const bandClasses =
                              cell.band === 'work'
                                ? 'bg-emerald-500/12 dark:bg-emerald-500/14 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-500/22'
                                : cell.band === 'shoulder'
                                  ? 'bg-amber-500/10 dark:bg-amber-500/12 text-amber-900 dark:text-amber-200 hover:bg-amber-500/20'
                                  : 'bg-slate-100/80 dark:bg-[#07090E] text-slate-500 dark:text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800/50';

                            return (
                              <td
                                key={`${city.id}-${col.hourIndex}`}
                                className={`p-0 border-r border-slate-200/60 dark:border-slate-800/60 last:border-r-0 ${
                                  isActive
                                    ? 'ring-2 ring-inset ring-cyan-600 dark:ring-cyan-400 z-10 relative'
                                    : ''
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleSelectHour(col.slotDate)}
                                  aria-label={`${city.name} at ${cell.shortLabel}${
                                    cell.dayTag ? ` (${cell.dayTag})` : ''
                                  }, ${cell.band} hours`}
                                  className={`w-full h-10 flex flex-col items-center justify-center px-0.5 transition-colors font-mono tabular-nums ${bandClasses}`}
                                >
                                  <span
                                    className={`text-[11px] leading-tight ${
                                      isActive ? 'font-bold' : 'font-medium'
                                    }`}
                                  >
                                    {cell.shortLabel}
                                  </span>
                                  {cell.dayTag && (
                                    <span className="text-[9px] leading-none mt-0.5 opacity-80 whitespace-nowrap">
                                      {cell.dayTag}
                                    </span>
                                  )}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Clean Legend Footer */}
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#0E1420] border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600 dark:text-slate-400">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-xs bg-emerald-500/25 border border-emerald-500/50 inline-block" />
                    <span>Work ({activePreset.label})</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-xs bg-amber-500/20 border border-amber-500/45 inline-block" />
                    <span>Early / Evening</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-xs bg-slate-200 dark:bg-[#07090E] border border-slate-300 dark:border-slate-700 inline-block" />
                    <span>Night</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-xs ring-2 ring-cyan-600 dark:ring-cyan-400 inline-block" />
                    <span>Selected slot</span>
                  </span>
                </div>
                <span className="font-mono text-slate-500">
                  Click the star on any city to set it as 00–23 reference
                </span>
              </div>
            </div>

            {/* Selected Meeting Breakdown & Copy Invite Panel */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Selected Meeting Breakdown
                    </h2>
                    <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                      {formatLocalTime(currentTime, referenceTimeZone, use24Hour, false)}–
                      {formatLocalTime(selectedEndDate, referenceTimeZone, use24Hour, false)}{' '}
                      {referenceCity?.name} · {durationMin} min
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Minute Offset (:00 / :30) */}
                    <div
                      className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 rounded-md"
                      role="group"
                      aria-label="Start minute offset"
                    >
                      <button
                        type="button"
                        onClick={() => handleMinuteChange(0)}
                        className={`px-2 py-1 text-[11px] font-mono rounded transition-colors ${
                          minuteOffset === 0
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                            : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        :00
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMinuteChange(30)}
                        className={`px-2 py-1 text-[11px] font-mono rounded transition-colors ${
                          minuteOffset === 30
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                            : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        :30
                      </button>
                    </div>

                    {/* Duration Selector */}
                    <div
                      className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 rounded-md"
                      role="group"
                      aria-label="Meeting duration"
                    >
                      {DURATION_OPTIONS.map((dur) => (
                        <button
                          key={dur}
                          type="button"
                          onClick={() => setDurationMin(dur)}
                          className={`px-2 py-1 text-[11px] font-mono rounded transition-colors whitespace-nowrap shrink-0 ${
                            durationMin === dur
                              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                              : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                          }`}
                        >
                          {dur}m
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
                  {pinnedCities.map((city, idx) => {
                    const startStr = formatLocalTime(currentTime, city.timeZone, use24Hour, false);
                    const endStr = formatLocalTime(selectedEndDate, city.timeZone, use24Hour, false);
                    const offset = getTimeZoneOffsetMinutes(currentTime, city.timeZone);
                    const dayDelta = getDayDelta(currentTime, city.timeZone, referenceTimeZone);
                    const deltaTag = formatDayDeltaTag(dayDelta);
                    const band = activeColumn?.cells[idx]?.band ?? 'work';

                    return (
                      <div
                        key={city.id}
                        className="px-4 py-2 flex items-center justify-between gap-4 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                              {city.name}, {city.country}
                            </span>
                            {deltaTag && (
                              <span className="font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                {deltaTag}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {formatUtcOffset(offset)} · {city.timeZone}
                          </div>
                        </div>

                        <div className="flex items-center gap-4 shrink-0">
                          <BandTextLabel band={band} />
                          <span className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 min-w-[105px] text-right">
                            {startStr} – {endStr}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Ready-to-Copy Invite Text */}
              <div className="lg:col-span-5 bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 rounded-md p-4 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Shareable Schedule Snippet
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        if (referenceCity) onSelectCityAndOpenMap(referenceCity);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-cyan-700 dark:text-cyan-300 hover:underline underline-offset-2 whitespace-nowrap shrink-0"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      View on Map
                    </button>
                  </div>

                  <pre className="p-3 rounded-md bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed overflow-x-auto">
                    {inviteText}
                  </pre>
                </div>

                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors ${
                    copied
                      ? 'bg-emerald-600 text-white'
                      : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  }`}
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copied to Clipboard
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Meeting Invite
                    </>
                  )}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
});
MeetingPlannerView.displayName = 'MeetingPlannerView';
