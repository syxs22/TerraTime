import { useCallback, useEffect, useMemo, useState } from 'react';
import { WORLD_CITIES, type WorldCity } from './data/cities';
import type { InspectedTarget, MapLayers, MapProjectionType, ViewTab } from './types';
import { WorldMap } from './components/WorldMap';
import { SidebarInspector } from './components/SidebarInspector';
import { TimeScrubberBar, type SimSpeed } from './components/TimeScrubberBar';
import { TimeZoneMatrixView } from './components/TimeZoneMatrixView';
import { SolarTelemetryView } from './components/SolarTelemetryView';
import { CityDirectoryView } from './components/CityDirectoryView';
import { MeetingPlannerView } from './components/MeetingPlannerView';
import {
  parseThemePreference,
  resolveTheme,
  STORAGE_KEY_THEME_PREF,
  type ThemeMode,
  type ThemePreference,
} from './utils/theme';
import { quantizeSolarBucketMs } from './utils/globeGraphics';

const DEFAULT_PINNED_IDS = ['new-york', 'london', 'tokyo', 'sydney'];
const STORAGE_KEY_PINS = 'terratime_pinned_cities_v1';

export type { ThemeMode, ThemePreference };

function findNearestCity(lat: number, lon: number): WorldCity {
  let best = WORLD_CITIES[0];
  let bestDist = Infinity;
  const d2r = Math.PI / 180;
  for (const c of WORLD_CITIES) {
    const dLat = (c.lat - lat) * d2r;
    const dLon = (c.lon - lon) * d2r;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat * d2r) * Math.cos(c.lat * d2r) * Math.sin(dLon / 2) ** 2;
    const dist = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    if (dist < bestDist) {
      bestDist = dist;
      best = c;
    }
  }
  return best;
}

export function App() {
  const [themePreference, setThemePreference] = useState<ThemePreference>(() => {
    try {
      return parseThemePreference(localStorage.getItem(STORAGE_KEY_THEME_PREF));
    } catch {
      return 'system';
    }
  });

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const theme: ThemeMode = useMemo(
    () => resolveTheme(themePreference, systemPrefersDark),
    [themePreference, systemPrefersDark]
  );

  const [activeTab, setActiveTab] = useState<ViewTab>('map');
  const [projectionType, setProjectionType] = useState<MapProjectionType>('equirectangular');
  const [layers, setLayers] = useState<MapLayers>({
    terminator: true,
    timeZones: true,
    cities: true,
    graticule: true,
  });

  // Live vs Simulated / Scrubbed Time
  const [isLive, setIsLive] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [simSpeed, setSimSpeed] = useState<SimSpeed>(3600);
  const [currentTime, setCurrentTime] = useState<Date>(() => new Date());
  const [use24Hour, setUse24Hour] = useState(true);

  const [pinnedIds, setPinnedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PINS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_PINNED_IDS;
  });

  const [inspected, setInspected] = useState<InspectedTarget>(() => ({
    kind: 'city',
    city: WORLD_CITIES.find((c) => c.id === 'london') ?? WORLD_CITIES[0],
  }));

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemPrefersDark(mediaQuery.matches);
    const handleChange = (event: MediaQueryListEvent) => {
      setSystemPrefersDark(event.matches);
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_THEME_PREF, themePreference);
    } catch {
      // Ignore storage errors
    }
  }, [themePreference]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PINS, JSON.stringify(pinnedIds));
    } catch {
      // Ignore storage errors
    }
  }, [pinnedIds]);

  // Real-time ticker or simulation loop
  useEffect(() => {
    if (isLive && !isPlaying) {
      const interval = window.setInterval(() => {
        setCurrentTime(new Date());
      }, 1000);
      return () => window.clearInterval(interval);
    }

    if (isPlaying) {
      let lastStep = performance.now();
      let lastEmit = lastStep;
      let rafId = 0;
      const emitIntervalMs = activeTab === 'map' ? 48 : 80;
      const tick = (now: number) => {
        if (now - lastEmit >= emitIntervalMs) {
          const dtSec = Math.min(0.25, (now - lastStep) / 1000);
          lastStep = now;
          lastEmit = now;
          setCurrentTime((prev) => new Date(prev.getTime() + dtSec * simSpeed * 1000));
        }
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [isLive, isPlaying, simSpeed, activeTab]);

  const pinnedCities = useMemo(
    () =>
      pinnedIds
        .map((id) => WORLD_CITIES.find((c) => c.id === id))
        .filter((c): c is WorldCity => Boolean(c)),
    [pinnedIds]
  );

  // Quantize map/directory solar updates to 15s intervals during live ticking
  // so 1Hz digital clock updates never trigger full SVG map re-renders.
  const mapTimeMs =
    isLive && !isPlaying
      ? quantizeSolarBucketMs(currentTime.getTime(), 15000)
      : currentTime.getTime();
  const mapTime = useMemo(() => new Date(mapTimeMs), [mapTimeMs]);

  const handleChangeThemePreference = useCallback((nextPref: ThemePreference) => {
    setThemePreference(nextPref);
  }, []);

  const handleToggleLayer = useCallback((layer: keyof MapLayers) => {
    setLayers((prev) => ({ ...prev, [layer]: !prev[layer] }));
  }, []);

  const handleTogglePin = useCallback((cityId: string) => {
    setPinnedIds((prev) =>
      prev.includes(cityId) ? prev.filter((id) => id !== cityId) : [...prev, cityId]
    );
  }, []);

  const handleSelectCity = useCallback((city: WorldCity) => {
    setInspected({ kind: 'city', city });
  }, []);

  const handleSelectCityAndOpenMap = useCallback((city: WorldCity) => {
    setInspected({ kind: 'city', city });
    setActiveTab('map');
  }, []);

  const handleSelectCoordinate = useCallback((lat: number, lon: number, countryName?: string) => {
    const nearestCity = findNearestCity(lat, lon);
    const bandHour = Math.round(lon / 15);
    const clampedBand = Math.max(-12, Math.min(14, bandHour));
    setInspected({
      kind: 'coordinate',
      lat,
      lon,
      label: countryName ? `${countryName}` : 'Open Ocean / Coordinates',
      nearestCity,
      estimatedOffsetMinutes: clampedBand * 60,
    });
  }, []);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      if (next) setIsLive(false);
      return next;
    });
  }, []);

  const handleScrubUtcMinutes = useCallback((minutes: number) => {
    setIsLive(false);
    setIsPlaying(false);
    setCurrentTime((prev) => {
      const next = new Date(prev);
      next.setUTCHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
      return next;
    });
  }, []);

  const handleChangeDateStr = useCallback((dateStr: string) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return;
    setIsLive(false);
    setIsPlaying(false);
    setCurrentTime((prev) => {
      const next = new Date(prev);
      next.setUTCFullYear(y, m - 1, d);
      return next;
    });
  }, []);

  const handlePresetSeason = useCallback((month: number, day: number) => {
    setIsLive(false);
    setIsPlaying(false);
    setCurrentTime((prev) => {
      const next = new Date(prev);
      next.setUTCMonth(month - 1, day);
      return next;
    });
  }, []);

  const handleReturnToLive = useCallback(() => {
    setIsPlaying(false);
    setIsLive(true);
    setCurrentTime(new Date());
  }, []);

  const handleSelectSimulatedTime = useCallback((date: Date) => {
    setIsLive(false);
    setIsPlaying(false);
    setCurrentTime(new Date(date));
  }, []);

  const handleRestoreDefaultPins = useCallback(() => {
    setPinnedIds(DEFAULT_PINNED_IDS);
  }, []);

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-slate-50 dark:bg-[#07090E] text-slate-900 dark:text-slate-100 overflow-x-hidden">
      {/* Top Bar (3-zone contract) */}
      <header className="h-14 shrink-0 bg-white dark:bg-[#0B0F18] border-b border-slate-200 dark:border-slate-800 px-3 sm:px-5 flex items-center justify-between gap-3 sm:gap-8">
        <a
          href="#map"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('map');
          }}
          className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0"
        >
          TerraTime
        </a>

        <nav className="flex items-center gap-3.5 sm:gap-6 text-xs sm:text-sm font-medium overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('map')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'map'
                ? 'border-amber-600 dark:border-amber-400 text-slate-950 dark:text-slate-50'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            World Map
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('planner')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'planner'
                ? 'border-amber-600 dark:border-amber-400 text-slate-950 dark:text-slate-50'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Meeting Planner
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('timezones')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'timezones'
                ? 'border-amber-600 dark:border-amber-400 text-slate-950 dark:text-slate-50'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Time Zones
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('solar')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'solar'
                ? 'border-amber-600 dark:border-amber-400 text-slate-950 dark:text-slate-50'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Day &amp; Night
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('directory')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'directory'
                ? 'border-amber-600 dark:border-amber-400 text-slate-950 dark:text-slate-50'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Cities
          </button>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={handleReturnToLive}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              isLive
                ? 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
            }`}
          >
            {isLive ? 'Live Time' : 'Sync Live'}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 flex flex-col">
        {activeTab === 'map' && (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
            <SidebarInspector
              currentTime={currentTime}
              inspected={inspected}
              pinnedCities={pinnedCities}
              use24Hour={use24Hour}
              onToggle24Hour={() => setUse24Hour((v) => !v)}
              onSelectCity={handleSelectCity}
              onTogglePin={handleTogglePin}
            />
            <WorldMap
              theme={theme}
              currentTime={mapTime}
              projectionType={projectionType}
              onProjectionChange={setProjectionType}
              layers={layers}
              onToggleLayer={handleToggleLayer}
              inspected={inspected}
              pinnedIds={pinnedIds}
              use24Hour={use24Hour}
              isPlaying={isPlaying}
              onSelectCity={handleSelectCity}
              onSelectCoordinate={handleSelectCoordinate}
            />
          </div>
        )}

        {activeTab === 'planner' && (
          <MeetingPlannerView
            currentTime={mapTime}
            pinnedCities={pinnedCities}
            use24Hour={use24Hour}
            onToggle24Hour={() => setUse24Hour((v) => !v)}
            onTogglePin={handleTogglePin}
            onRestoreDefaultPins={handleRestoreDefaultPins}
            onSelectTime={handleSelectSimulatedTime}
            onSelectCityAndOpenMap={handleSelectCityAndOpenMap}
          />
        )}

        {activeTab === 'timezones' && (
          <TimeZoneMatrixView
            currentTime={mapTime}
            use24Hour={use24Hour}
            onSelectCityAndOpenMap={handleSelectCityAndOpenMap}
          />
        )}

        {activeTab === 'solar' && (
          <SolarTelemetryView
            theme={theme}
            currentTime={mapTime}
            use24Hour={use24Hour}
            onPresetSeason={handlePresetSeason}
            onSelectCityAndOpenMap={handleSelectCityAndOpenMap}
          />
        )}

        {activeTab === 'directory' && (
          <CityDirectoryView
            currentTime={mapTime}
            use24Hour={use24Hour}
            pinnedIds={pinnedIds}
            onTogglePin={handleTogglePin}
            onSelectCityAndOpenMap={handleSelectCityAndOpenMap}
          />
        )}
      </main>

      {/* Bottom Time Simulation & Scrubber Bar + Theme & GitHub Attribution */}
      <TimeScrubberBar
        themePreference={themePreference}
        onChangeThemePreference={handleChangeThemePreference}
        currentTime={currentTime}
        isLive={isLive}
        isPlaying={isPlaying}
        simSpeed={simSpeed}
        onTogglePlay={handleTogglePlay}
        onChangeSpeed={setSimSpeed}
        onScrubUtcMinutes={handleScrubUtcMinutes}
        onChangeDateStr={handleChangeDateStr}
        onPresetSeason={handlePresetSeason}
        onReturnToLive={handleReturnToLive}
      />
    </div>
  );
}

export default App;
