import React, { useMemo } from 'react';
import { Moon, Sun, Sunrise, Sunset } from 'lucide-react';
import { WORLD_CITIES, type WorldCity } from '../data/cities';
import {
  formatCoords,
  formatLocalTime,
  getSolarMetrics,
  getSubsolarPoint,
} from '../utils/astronomy';
import { quantizeSolarBucketMs } from '../utils/globeGraphics';

interface SolarTelemetryViewProps {
  theme: 'light' | 'dark';
  currentTime: Date;
  use24Hour: boolean;
  onPresetSeason: (month: number, day: number) => void;
  onSelectCityAndOpenMap: (city: WorldCity) => void;
}

const LATITUDE_STATIONS = [
  { label: 'Arctic Circle (North)', lat: 66.56, lon: 25.72 },
  { label: 'Northern Mid-Latitude', lat: 48.85, lon: 2.35 },
  { label: 'Tropic of Cancer', lat: 23.44, lon: 55.27 },
  { label: 'Equator', lat: 0.0, lon: -78.47 },
  { label: 'Tropic of Capricorn', lat: -23.44, lon: -46.63 },
  { label: 'Southern Mid-Latitude', lat: -36.85, lon: 174.76 },
  { label: 'Antarctic Circle (South)', lat: -66.56, lon: -64.05 },
];

export const SolarTelemetryView: React.FC<SolarTelemetryViewProps> = React.memo(({
  theme,
  currentTime,
  use24Hour,
  onPresetSeason,
  onSelectCityAndOpenMap,
}) => {
  const isDark = theme === 'dark';
  const bucketMs = quantizeSolarBucketMs(currentTime.getTime(), 15000);
  const bucketTime = useMemo(() => new Date(bucketMs), [bucketMs]);
  const curveBucketMs = quantizeSolarBucketMs(currentTime.getTime(), 300000);
  const curveTime = useMemo(() => new Date(curveBucketMs), [curveBucketMs]);

  const subsolar = useMemo(() => getSubsolarPoint(bucketTime), [bucketTime]);

  const latitudeCurve = useMemo(() => {
    const curveSub = getSubsolarPoint(curveTime);
    const pts: Array<{ lat: number; dayHours: number }> = [];
    for (let lat = -85; lat <= 85; lat += 5) {
      const m = getSolarMetrics(lat, 0, curveTime, curveSub);
      pts.push({ lat, dayHours: m.dayLengthHours });
    }
    return pts;
  }, [curveTime]);

  const citySolarSummary = useMemo(() => {
    let daylightCount = 0;
    let twilightCount = 0;
    let nightCount = 0;
    const rows = WORLD_CITIES.map((city) => {
      const metrics = getSolarMetrics(city.lat, city.lon, bucketTime, subsolar);
      if (metrics.phase === 'Daylight') daylightCount += 1;
      else if (metrics.phase === 'Night') nightCount += 1;
      else twilightCount += 1;
      return { city, metrics };
    });

    return {
      daylightCount,
      twilightCount,
      nightCount,
      highestSun: [...rows].sort((a, b) => b.metrics.elevationDeg - a.metrics.elevationDeg).slice(0, 6),
      twilightCities: rows.filter((r) => r.metrics.phase !== 'Daylight' && r.metrics.phase !== 'Night'),
    };
  }, [bucketTime, subsolar]);

  const chartW = 680;
  const chartH = 220;
  const padL = 46;
  const padR = 20;
  const padT = 18;
  const padB = 34;

  const polylinePoints = latitudeCurve
    .map((p) => {
      const x = padL + ((p.lat + 90) / 180) * (chartW - padL - padR);
      const y = padT + (1 - p.dayHours / 24) * (chartH - padT - padB);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-[#07090E] p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
              Solar Illumination &amp; Day/Night Cycle
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Track how axial tilt and Earth&apos;s rotation distribute sunlight across latitudes at any date and UTC hour.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onPresetSeason(3, 20)}
              className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 rounded-md text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              March Equinox
            </button>
            <button
              type="button"
              onClick={() => onPresetSeason(6, 21)}
              className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 rounded-md text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              June Solstice
            </button>
            <button
              type="button"
              onClick={() => onPresetSeason(9, 22)}
              className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 rounded-md text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              September Equinox
            </button>
            <button
              type="button"
              onClick={() => onPresetSeason(12, 21)}
              className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 rounded-md text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              December Solstice
            </button>
          </div>
        </div>

        {/* Key Astronomical Telemetry Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 rounded-md p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Subsolar Zenith Point</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-amber-700 dark:text-amber-300 mt-1">
              {formatCoords(subsolar.lat, subsolar.lon)}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Sun directly overhead (90.0° alt)
            </div>
          </div>

          <div className="bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 rounded-md p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Solar Declination</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100 mt-1">
              {subsolar.declinationDeg >= 0 ? '+' : ''}
              {subsolar.declinationDeg.toFixed(2)}°
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {Math.abs(subsolar.declinationDeg) < 2
                ? 'Near Equinox alignment'
                : subsolar.declinationDeg > 0
                  ? 'Northern hemisphere summer tilt'
                  : 'Southern hemisphere summer tilt'}
            </div>
          </div>

          <div className="bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 rounded-md p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Equation of Time</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-cyan-700 dark:text-cyan-300 mt-1">
              {subsolar.equationOfTimeMin >= 0 ? '+' : ''}
              {subsolar.equationOfTimeMin.toFixed(1)} min
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Apparent vs. mean solar noon offset
            </div>
          </div>

          <div className="bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 rounded-md p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Tracked Cities Illumination</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100 mt-1">
              {citySolarSummary.daylightCount} Day · {citySolarSummary.twilightCount} Dusk · {citySolarSummary.nightCount} Night
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Live breakdown across {WORLD_CITIES.length} cities
            </div>
          </div>
        </div>

        {/* Chart + Latitude Reference Table */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 rounded-md p-5 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Daylight Duration by Latitude
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Hours of sunlight from 85° S to 85° N on the selected calendar date
                </p>
              </div>
              <span className="font-mono text-xs text-amber-600 dark:text-amber-400">24h Max</span>
            </div>

            <div className="w-full overflow-x-auto">
              <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-auto min-w-[460px]">
                {[0, 6, 12, 18, 24].map((hr) => {
                  const y = padT + (1 - hr / 24) * (chartH - padT - padB);
                  return (
                    <g key={hr}>
                      <line
                        x1={padL}
                        y1={y}
                        x2={chartW - padR}
                        y2={y}
                        stroke={
                          hr === 12
                            ? isDark
                              ? '#334155'
                              : '#94A3B8'
                            : isDark
                              ? '#1E293B'
                              : '#E2E8F0'
                        }
                        strokeDasharray={hr === 12 ? undefined : '3 3'}
                      />
                      <text
                        x={padL - 8}
                        y={y + 3}
                        textAnchor="end"
                        fontSize={10}
                        fill={isDark ? '#64748B' : '#64748B'}
                        className="font-mono tabular-nums"
                      >
                        {hr}h
                      </text>
                    </g>
                  );
                })}

                {(() => {
                  const eqX = padL + 0.5 * (chartW - padL - padR);
                  return (
                    <line
                      x1={eqX}
                      y1={padT}
                      x2={eqX}
                      y2={chartH - padB}
                      stroke={isDark ? '#1E293B' : '#E2E8F0'}
                    />
                  );
                })()}

                {[-60, -30, 0, 30, 60].map((lat) => {
                  const x = padL + ((lat + 90) / 180) * (chartW - padL - padR);
                  return (
                    <text
                      key={lat}
                      x={x}
                      y={chartH - 10}
                      textAnchor="middle"
                      fontSize={10}
                      fill="#64748B"
                      className="font-mono tabular-nums"
                    >
                      {lat === 0 ? '0°' : lat > 0 ? `${lat}°N` : `${Math.abs(lat)}°S`}
                    </text>
                  );
                })}

                <polyline
                  fill="none"
                  stroke={isDark ? '#F59E0B' : '#D97706'}
                  strokeWidth={2.2}
                  points={polylinePoints}
                />
              </svg>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Reference Latitude Stations
              </h2>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
              {LATITUDE_STATIONS.map((st) => {
                const m = getSolarMetrics(st.lat, st.lon, bucketTime, subsolar);
                const hrs = Math.floor(m.dayLengthHours);
                const mins = Math.round((m.dayLengthHours - hrs) * 60);
                return (
                  <div
                    key={st.label}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-medium text-slate-800 dark:text-slate-200">{st.label}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {st.lat >= 0 ? `${st.lat.toFixed(1)}° N` : `${Math.abs(st.lat).toFixed(1)}° S`}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-slate-900 dark:text-slate-100 font-medium">
                        {m.polarState === 'midnight-sun'
                          ? '24h 00m (Midnight Sun)'
                          : m.polarState === 'polar-night'
                            ? '0h 00m (Polar Night)'
                            : `${hrs}h ${String(mins).padStart(2, '0')}m`}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Alt {m.elevationDeg.toFixed(1)}°
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Cities currently in Twilight / Peak Sun */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Sun className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                Highest Solar Elevation Now
              </span>
              <span className="text-xs text-slate-500">Click to inspect</span>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
              {citySolarSummary.highestSun.map(({ city, metrics }) => (
                <button
                  key={city.id}
                  type="button"
                  onClick={() => onSelectCityAndOpenMap(city)}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div>
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                      {city.name}, {city.country}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      Local {formatLocalTime(currentTime, city.timeZone, use24Hour, false)}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-xs font-semibold text-amber-700 dark:text-amber-300">
                    +{metrics.elevationDeg.toFixed(1)}°
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-[#0B0F18] border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Sunrise className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                Cities Along Dawn / Dusk Terminator
              </span>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {citySolarSummary.twilightCities.length} active
              </span>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800/80 max-h-64 overflow-y-auto">
              {citySolarSummary.twilightCities.length === 0 ? (
                <div className="px-4 py-6 text-xs text-slate-500 flex items-center gap-2">
                  <Moon className="w-4 h-4" />
                  No tracked cities are inside the twilight band at this exact minute. Scrub the timeline below to watch cities cross dawn and dusk.
                </div>
              ) : (
                citySolarSummary.twilightCities.map(({ city, metrics }) => (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => onSelectCityAndOpenMap(city)}
                    className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div>
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                        {city.name}, {city.country}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {metrics.phase} · Local {formatLocalTime(currentTime, city.timeZone, use24Hour, false)}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-xs text-orange-700 dark:text-orange-300 flex items-center gap-1">
                      <Sunset className="w-3.5 h-3.5" />
                      {metrics.elevationDeg.toFixed(1)}°
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
SolarTelemetryView.displayName = 'SolarTelemetryView';
