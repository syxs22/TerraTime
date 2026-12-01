import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Clock,
  MapPin,
  Moon,
  Search,
  Sun,
  Sunrise,
  Sunset,
  X,
} from 'lucide-react';
import { WORLD_CITIES, type RegionName, type WorldCity } from '../data/cities';
import type { InspectedTarget } from '../types';
import {
  formatCoords,
  formatFixedOffsetTime,
  formatLocalDate,
  formatLocalTime,
  formatTimeDelta,
  formatUtcOffset,
  getSolarMetrics,
  getTimeZoneOffsetMinutes,
  type DaylightPhase,
} from '../utils/astronomy';
import { formatDayDeltaTag, getDayDelta } from '../utils/planner';

interface SidebarInspectorProps {
  currentTime: Date;
  inspected: InspectedTarget;
  pinnedCities: WorldCity[];
  use24Hour: boolean;
  onToggle24Hour: () => void;
  onSelectCity: (city: WorldCity) => void;
  onTogglePin: (cityId: string) => void;
}

const REGIONS: Array<'All' | RegionName> = ['All', 'Americas', 'Europe', 'Africa', 'Asia', 'Oceania'];

function PhaseGlyph({ phase }: { phase: DaylightPhase }) {
  if (phase === 'Daylight') {
    return <Sun className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />;
  }
  if (phase === 'Civil Twilight' || phase === 'Nautical Twilight') {
    return <Sunset className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />;
  }
  return <Moon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />;
}

export const SidebarInspector: React.FC<SidebarInspectorProps> = ({
  currentTime,
  inspected,
  pinnedCities,
  use24Hour,
  onToggle24Hour,
  onSelectCity,
  onTogglePin,
}) => {
  const [query, setQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState<'All' | RegionName>('All');

  const filteredCities = useMemo(() => {
    const q = query.trim().toLowerCase();
    return WORLD_CITIES.filter((c) => {
      if (regionFilter !== 'All' && c.region !== regionFilter) return false;
      if (!q) return false;
      return (
        c.name.toLowerCase().includes(q) ||
        c.country.toLowerCase().includes(q) ||
        c.timeZone.toLowerCase().includes(q)
      );
    }).slice(0, 12);
  }, [query, regionFilter]);

  const userOffsetMinutes = useMemo(() => -currentTime.getTimezoneOffset(), [currentTime]);

  const inspectedDetails = useMemo(() => {
    if (inspected.kind === 'city') {
      const { city } = inspected;
      const offsetMinutes = getTimeZoneOffsetMinutes(currentTime, city.timeZone);
      const solar = getSolarMetrics(city.lat, city.lon, currentTime);
      return {
        title: city.name,
        subtitle: `${city.country} · ${city.region}`,
        lat: city.lat,
        lon: city.lon,
        timeZoneLabel: city.timeZone,
        offsetMinutes,
        localTime: formatLocalTime(currentTime, city.timeZone, use24Hour, true),
        localDate: formatLocalDate(currentTime, city.timeZone),
        solar,
        sunriseStr: solar.sunriseUtc
          ? formatLocalTime(solar.sunriseUtc, city.timeZone, use24Hour, false)
          : solar.polarState === 'midnight-sun'
            ? '24h Sun'
            : 'No Rise',
        sunsetStr: solar.sunsetUtc
          ? formatLocalTime(solar.sunsetUtc, city.timeZone, use24Hour, false)
          : solar.polarState === 'midnight-sun'
            ? '24h Sun'
            : 'No Set',
      };
    }

    const solar = getSolarMetrics(inspected.lat, inspected.lon, currentTime);
    const fixed = formatFixedOffsetTime(currentTime, inspected.estimatedOffsetMinutes, use24Hour, true);
    const sunriseFixed = solar.sunriseUtc
      ? formatFixedOffsetTime(solar.sunriseUtc, inspected.estimatedOffsetMinutes, use24Hour, false).time
      : solar.polarState === 'midnight-sun'
        ? '24h Sun'
        : 'No Rise';
    const sunsetFixed = solar.sunsetUtc
      ? formatFixedOffsetTime(solar.sunsetUtc, inspected.estimatedOffsetMinutes, use24Hour, false).time
      : solar.polarState === 'midnight-sun'
        ? '24h Sun'
        : 'No Set';

    return {
      title: inspected.label,
      subtitle: `Nearest city: ${inspected.nearestCity.name}, ${inspected.nearestCity.country}`,
      lat: inspected.lat,
      lon: inspected.lon,
      timeZoneLabel: 'Solar Meridian Estimate',
      offsetMinutes: inspected.estimatedOffsetMinutes,
      localTime: fixed.time,
      localDate: fixed.dateLabel,
      solar,
      sunriseStr: sunriseFixed,
      sunsetStr: sunsetFixed,
    };
  }, [inspected, currentTime, use24Hour]);

  const isInspectedPinned =
    inspected.kind === 'city' && pinnedCities.some((c) => c.id === inspected.city.id);

  const dayHours = Math.floor(inspectedDetails.solar.dayLengthHours);
  const dayMins = Math.round((inspectedDetails.solar.dayLengthHours - dayHours) * 60);

  return (
    <aside className="w-full lg:w-[370px] shrink-0 bg-white dark:bg-[#0B0F18] border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
      {/* Search & Region Filter */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search city, country, or IANA zone..."
            className="w-full bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 focus:border-cyan-600 dark:focus:border-cyan-500/60 focus:outline-none rounded-md pl-9 pr-8 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {REGIONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRegionFilter(r)}
              className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                regionFilter === r
                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {r}
            </button>
          ))}
        </div>

        {/* Instant Search Results */}
        {query.trim().length > 0 && (
          <div className="bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-200 dark:divide-slate-800/80 max-h-52 overflow-y-auto">
            {filteredCities.length === 0 ? (
              <div className="px-3 py-2.5 text-xs text-slate-500">
                No matching cities found in {regionFilter === 'All' ? 'any region' : regionFilter}.
              </div>
            ) : (
              filteredCities.map((city) => {
                const offset = getTimeZoneOffsetMinutes(currentTime, city.timeZone);
                return (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => {
                      onSelectCity(city);
                      setQuery('');
                    }}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {city.name}, {city.country}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                        {city.timeZone} · {formatUtcOffset(offset)}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-xs font-semibold text-amber-700 dark:text-amber-300 shrink-0">
                      {formatLocalTime(currentTime, city.timeZone, use24Hour, false)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Scrollable Inspector + Pinned Clocks */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
        {/* Selected Location Inspector */}
        <section className="p-4 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-cyan-700 dark:text-cyan-400 font-medium">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>Selected Location</span>
              </div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-1 truncate">
                {inspectedDetails.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {inspectedDetails.subtitle}
              </p>
            </div>

            {inspected.kind === 'city' ? (
              <button
                type="button"
                onClick={() => onTogglePin(inspected.city.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  isInspectedPinned
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300'
                    : 'bg-slate-50 dark:bg-[#07090E] border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-500 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {isInspectedPinned ? (
                  <>
                    <BookmarkCheck className="w-3.5 h-3.5" />
                    Pinned
                  </>
                ) : (
                  <>
                    <Bookmark className="w-3.5 h-3.5" />
                    Pin
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSelectCity(inspected.nearestCity)}
                className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-slate-50 dark:bg-[#07090E] border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-500 hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Nearest City
              </button>
            )}
          </div>

          {/* Primary Local Clock Readout */}
          <div className="bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 rounded-md p-3.5 space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <div className="text-3xl font-mono tabular-nums font-semibold tracking-tight text-slate-950 dark:text-slate-50">
                {inspectedDetails.localTime}
              </div>
              <button
                type="button"
                onClick={onToggle24Hour}
                className="px-2 py-0.5 text-[11px] font-mono text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-slate-100 border border-slate-300 dark:border-slate-800 rounded transition-colors whitespace-nowrap shrink-0"
              >
                {use24Hour ? '24H' : '12H'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
              <span>{inspectedDetails.localDate}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-cyan-700 dark:text-cyan-300">
                {formatUtcOffset(inspectedDetails.offsetMinutes)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {formatTimeDelta(inspectedDetails.offsetMinutes - userOffsetMinutes)} vs local
              </span>
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-800 dark:text-slate-200 font-medium">
                <PhaseGlyph phase={inspectedDetails.solar.phase} />
                <span>{inspectedDetails.solar.phase}</span>
              </span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Sun {inspectedDetails.solar.elevationDeg.toFixed(1)}°
              </span>
            </div>
          </div>

          {/* Solar & Coordinate Metrics Grid */}
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800/90 rounded-md px-3 py-2">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <Sunrise className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Sunrise</span>
              </div>
              <div className="font-mono tabular-nums text-sm font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                {inspectedDetails.sunriseStr}
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800/90 rounded-md px-3 py-2">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <Sunset className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                <span>Sunset</span>
              </div>
              <div className="font-mono tabular-nums text-sm font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                {inspectedDetails.sunsetStr}
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800/90 rounded-md px-3 py-2">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Daylight Span</div>
              <div className="font-mono tabular-nums text-xs font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                {dayHours}h {String(dayMins).padStart(2, '0')}m
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800/90 rounded-md px-3 py-2">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Coordinates</div>
              <div className="font-mono tabular-nums text-xs font-medium text-slate-800 dark:text-slate-200 mt-0.5 truncate">
                {formatCoords(inspectedDetails.lat, inspectedDetails.lon)}
              </div>
            </div>
          </div>
        </section>

        {/* Pinned World Clocks Comparison */}
        <section className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>Pinned World Clocks</span>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {pinnedCities.length} saved
            </span>
          </div>

          {pinnedCities.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              Pin cities from the inspector or directory to compare local times side-by-side.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800/80 border border-slate-200 dark:border-slate-800 rounded-md bg-slate-50 dark:bg-[#07090E]">
              {pinnedCities.map((city) => {
                const offset = getTimeZoneOffsetMinutes(currentTime, city.timeZone);
                const deltaFromInspected = offset - inspectedDetails.offsetMinutes;
                const referenceTz =
                  inspected.kind === 'city'
                    ? inspected.city.timeZone
                    : inspected.nearestCity.timeZone;
                const dayDelta = getDayDelta(currentTime, city.timeZone, referenceTz);
                const dayDeltaTag = formatDayDeltaTag(dayDelta);
                const solar = getSolarMetrics(city.lat, city.lon, currentTime);
                const isSelected =
                  inspected.kind === 'city' && inspected.city.id === city.id;

                return (
                  <div
                    key={city.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 transition-colors ${
                      isSelected
                        ? 'bg-cyan-500/10 dark:bg-cyan-500/8'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectCity(city)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5">
                        <PhaseGlyph phase={solar.phase} />
                        <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {city.name}
                        </span>
                        <span className="text-[11px] text-slate-500 truncate">
                          {city.country}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                        {formatUtcOffset(offset)} · {formatTimeDelta(deltaFromInspected)}
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <span className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {formatLocalTime(currentTime, city.timeZone, use24Hour, false)}
                        </span>
                        {dayDeltaTag && (
                          <span className="ml-1 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                            {dayDeltaTag}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onTogglePin(city.id)}
                        aria-label={`Unpin ${city.name}`}
                        className="p-1 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
};
