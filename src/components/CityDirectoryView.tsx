import React, { useMemo, useState } from 'react';
import { Bookmark, BookmarkCheck, Moon, Search, Sun, Sunset } from 'lucide-react';
import { matchesCityQuery, WORLD_CITIES, type RegionName, type WorldCity } from '../data/cities';
import {
  formatLocalTime,
  formatTimeDelta,
  formatUtcOffset,
  getSolarMetrics,
  getSubsolarPoint,
  getTimeZoneOffsetMinutes,
} from '../utils/astronomy';
import { quantizeSolarBucketMs } from '../utils/globeGraphics';

interface CityDirectoryViewProps {
  currentTime: Date;
  use24Hour: boolean;
  pinnedIds: string[];
  onTogglePin: (cityId: string) => void;
  onSelectCityAndOpenMap: (city: WorldCity) => void;
}

const REGIONS: Array<'All' | RegionName> = ['All', 'Americas', 'Europe', 'Africa', 'Asia', 'Oceania'];

export const CityDirectoryView: React.FC<CityDirectoryViewProps> = React.memo(({
  currentTime,
  use24Hour,
  pinnedIds,
  onTogglePin,
  onSelectCityAndOpenMap,
}) => {
  const [search, setSearch] = useState('');
  const [region, setRegion] = useState<'All' | RegionName>('All');
  const [sortBy, setSortBy] = useState<'offset' | 'name' | 'solar'>('offset');

  const bucketMs = quantizeSolarBucketMs(currentTime.getTime(), 15000);
  const bucketTime = useMemo(() => new Date(bucketMs), [bucketMs]);
  const userOffsetMinutes = useMemo(() => -bucketTime.getTimezoneOffset(), [bucketTime]);
  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);

  const rows = useMemo(() => {
    const subsolar = getSubsolarPoint(bucketTime);
    return WORLD_CITIES.filter((c) => {
      if (region !== 'All' && c.region !== region) return false;
      return matchesCityQuery(c, search);
    })
      .map((city) => {
        const offsetMinutes = getTimeZoneOffsetMinutes(bucketTime, city.timeZone);
        const solar = getSolarMetrics(city.lat, city.lon, bucketTime, subsolar);
        return { city, offsetMinutes, solar };
      })
      .sort((a, b) => {
        if (sortBy === 'name') return a.city.name.localeCompare(b.city.name);
        if (sortBy === 'solar') return b.solar.elevationDeg - a.solar.elevationDeg;
        return a.offsetMinutes - b.offsetMinutes || a.city.name.localeCompare(b.city.name);
      });
  }, [search, region, sortBy, bucketTime]);

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-[#07090E] p-6">
      <div className="max-w-7xl mx-auto space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
              Global City &amp; Country Directory
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Explore real-time local clocks, UTC offsets, and solar states across {WORLD_CITIES.length} cities worldwide.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter city or country..."
                className="bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 focus:border-cyan-600 dark:focus:border-cyan-500/60 focus:outline-none rounded-md pl-9 pr-3 py-1.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 w-60"
              />
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 rounded-md">
              {REGIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRegion(r)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    region === r
                      ? 'bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span className="font-mono tabular-nums">{rows.length} locations shown</span>
          <div className="flex items-center gap-2">
            <span>Sort by:</span>
            <button
              type="button"
              onClick={() => setSortBy('offset')}
              className={`px-2 py-1 rounded ${
                sortBy === 'offset'
                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  : 'hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              UTC Offset
            </button>
            <button
              type="button"
              onClick={() => setSortBy('name')}
              className={`px-2 py-1 rounded ${
                sortBy === 'name'
                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  : 'hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              City Name
            </button>
            <button
              type="button"
              onClick={() => setSortBy('solar')}
              className={`px-2 py-1 rounded ${
                sortBy === 'solar'
                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  : 'hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Solar Altitude
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0E1420] text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">City / Country</th>
                <th className="py-2.5 px-4">Time Zone</th>
                <th className="py-2.5 px-4">UTC Offset</th>
                <th className="py-2.5 px-4">Local Time</th>
                <th className="py-2.5 px-4">Delta</th>
                <th className="py-2.5 px-4">Solar Phase</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70 text-xs">
              {rows.map(({ city, offsetMinutes, solar }) => {
                const isPinned = pinnedSet.has(city.id);
                return (
                  <tr
                    key={city.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/35 transition-colors"
                  >
                    <td className="py-2.5 px-4">
                      <button
                        type="button"
                        onClick={() => onSelectCityAndOpenMap(city)}
                        className="text-left group"
                      >
                        <div className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-cyan-700 dark:group-hover:text-cyan-300 transition-colors">
                          {city.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {city.country} · {city.region}
                        </div>
                      </button>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">
                      {city.timeZone}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-cyan-700 dark:text-cyan-300">
                      {formatUtcOffset(offsetMinutes)}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {formatLocalTime(bucketTime, city.timeZone, use24Hour, false)}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {formatTimeDelta(offsetMinutes - userOffsetMinutes)}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        {solar.phase === 'Daylight' ? (
                          <Sun className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        ) : solar.phase === 'Night' ? (
                          <Moon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                        ) : (
                          <Sunset className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                        )}
                        <span>{solar.phase}</span>
                        <span className="font-mono tabular-nums text-slate-500">
                          ({solar.elevationDeg.toFixed(0)}°)
                        </span>
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onTogglePin(city.id)}
                          aria-label={isPinned ? `Unpin ${city.name}` : `Pin ${city.name}`}
                          className={`p-1.5 rounded border transition-colors ${
                            isPinned
                              ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                              : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:border-slate-400 dark:hover:border-slate-600'
                          }`}
                        >
                          {isPinned ? (
                            <BookmarkCheck className="w-3.5 h-3.5" />
                          ) : (
                            <Bookmark className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectCityAndOpenMap(city)}
                          className="px-2.5 py-1 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-cyan-600 dark:hover:border-cyan-500/50 hover:text-cyan-800 dark:hover:text-cyan-200 transition-colors whitespace-nowrap shrink-0"
                        >
                          Locate
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
});
CityDirectoryView.displayName = 'CityDirectoryView';
