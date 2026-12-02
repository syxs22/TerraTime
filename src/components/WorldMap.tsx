import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  geoCircle,
  geoEquirectangular,
  geoGraticule,
  geoNaturalEarth1,
  geoOrthographic,
  geoPath,
  type GeoProjection,
} from 'd3-geo';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import countriesAtlas110m from 'world-atlas/countries-110m.json';
import countries50mUrl from 'world-atlas/countries-50m.json?url';
import {
  Compass,
  Globe2,
  Map as MapIcon,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sun,
} from 'lucide-react';
import { WORLD_CITIES, type WorldCity } from '../data/cities';
import type { InspectedTarget, MapLayers, MapProjectionType } from '../types';
import {
  formatCoords,
  formatLocalTime,
  getAntisolarPoint,
  getSolarMetrics,
  getSubsolarPoint,
  normalizeLon,
  type SubsolarPoint,
} from '../utils/astronomy';
import {
  buildCountryHitIndex,
  computeOrbitalTicks,
  computeStageFitTransform,
  computeSunLightDirection,
  findCountryAtPoint,
  findNearestCityAtPoint,
  generateStarfield,
  quantizeSolarBucketMs,
  selectVisibleCityLabels,
  type IndexedCountryFeature,
  type LabelCandidate,
  type ProjectedCityHit,
} from '../utils/globeGraphics';

interface CountryProperties {
  name?: string;
}

const COUNTRIES_110M = (() => {
  const topo = countriesAtlas110m as unknown as Topology<{
    countries: GeometryCollection<CountryProperties>;
  }>;
  return feature(topo, topo.objects.countries) as FeatureCollection<Geometry, CountryProperties>;
})();

const COUNTRIES_110M_INDEX = buildCountryHitIndex(COUNTRIES_110M.features);

interface WorldMapProps {
  theme: 'light' | 'dark';
  currentTime: Date;
  projectionType: MapProjectionType;
  onProjectionChange: (proj: MapProjectionType) => void;
  layers: MapLayers;
  onToggleLayer: (layer: keyof MapLayers) => void;
  inspected: InspectedTarget;
  pinnedIds: string[];
  use24Hour: boolean;
  isPlaying?: boolean;
  onSelectCity: (city: WorldCity) => void;
  onSelectCoordinate: (lat: number, lon: number, countryName?: string) => void;
}

const MAP_WIDTH = 1200;
const MAP_HEIGHT = 640;

const TIME_ZONE_BANDS = Array.from({ length: 24 }, (_, idx) => {
  const utcOffsetHours = idx - 11;
  const centerLon = utcOffsetHours * 15;
  const minLon = centerLon - 7.5;
  const maxLon = centerLon + 7.5;
  return {
    offset: utcOffsetHours,
    label: utcOffsetHours === 0 ? 'UTC' : utcOffsetHours > 0 ? `+${utcOffsetHours}` : `${utcOffsetHours}`,
    minLon,
    maxLon,
    centerLon,
  };
});

interface TelemetryState {
  coords: { lat: number; lon: number } | null;
  countryName: string | null;
  hoveredCity: WorldCity | null;
}

interface TelemetryHandle {
  update: (next: TelemetryState) => void;
  clear: () => void;
}

const EMPTY_TELEMETRY: TelemetryState = {
  coords: null,
  countryName: null,
  hoveredCity: null,
};

const MapTelemetryOverlay = React.memo(
  forwardRef<
    TelemetryHandle,
    {
      projectionType: MapProjectionType;
      solarBucketDate: Date;
      subsolar: SubsolarPoint;
      use24Hour: boolean;
    }
  >(({ projectionType, solarBucketDate, subsolar, use24Hour }, ref) => {
    const [telemetry, setTelemetry] = useState<TelemetryState>(EMPTY_TELEMETRY);

    useImperativeHandle(
      ref,
      () => ({
        update: (next) => {
          setTelemetry((prev) => {
            const sameCity = prev.hoveredCity?.id === next.hoveredCity?.id;
            const sameCountry = prev.countryName === next.countryName;
            const sameCoords =
              (prev.coords === null && next.coords === null) ||
              (prev.coords !== null &&
                next.coords !== null &&
                Math.abs(prev.coords.lat - next.coords.lat) < 0.01 &&
                Math.abs(prev.coords.lon - next.coords.lon) < 0.01);
            if (sameCity && sameCountry && sameCoords) return prev;
            return next;
          });
        },
        clear: () => setTelemetry(EMPTY_TELEMETRY),
      }),
      []
    );

    const cursorSolar = useMemo(() => {
      if (!telemetry.coords) return null;
      return getSolarMetrics(telemetry.coords.lat, telemetry.coords.lon, solarBucketDate, subsolar);
    }, [telemetry.coords, solarBucketDate, subsolar]);

    const { hoveredCity, coords, countryName } = telemetry;

    return (
      <>
        {hoveredCity && (
          <div className="pointer-events-none absolute top-3 left-4 bg-white/95 dark:bg-[#0B0F18]/95 border border-slate-300 dark:border-slate-700/80 rounded-md px-3 py-2 text-xs shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between gap-4">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {hoveredCity.name}, {hoveredCity.country}
              </span>
              <span className="font-mono tabular-nums text-amber-700 dark:text-amber-300 font-semibold">
                {formatLocalTime(solarBucketDate, hoveredCity.timeZone, use24Hour, false)}
              </span>
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400 font-mono mt-0.5">
              {hoveredCity.timeZone} · {formatCoords(hoveredCity.lat, hoveredCity.lon)}
            </div>
          </div>
        )}

        <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-x-4 gap-y-1 bg-white/92 dark:bg-[#0B0F18]/90 border border-slate-300 dark:border-slate-800 rounded-md px-3 py-1.5 text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-300">
          {coords ? (
            <>
              <span>{formatCoords(coords.lat, coords.lon)}</span>
              <span className="text-slate-300 dark:text-slate-600">|</span>
              <span>
                Band{' '}
                {Math.round(coords.lon / 15) === 0
                  ? 'UTC'
                  : Math.round(coords.lon / 15) > 0
                    ? `UTC+${Math.round(coords.lon / 15)}`
                    : `UTC${Math.round(coords.lon / 15)}`}
              </span>
              {cursorSolar && (
                <>
                  <span className="text-slate-300 dark:text-slate-600">|</span>
                  <span>
                    Solar Alt {cursorSolar.elevationDeg.toFixed(1)}° ({cursorSolar.phase})
                  </span>
                </>
              )}
              {countryName && (
                <>
                  <span className="text-slate-300 dark:text-slate-600">|</span>
                  <span className="font-sans text-slate-900 dark:text-slate-200">{countryName}</span>
                </>
              )}
            </>
          ) : (
            <span className="font-sans text-slate-600 dark:text-slate-400">
              {projectionType === 'orthographic'
                ? 'Drag to rotate globe · Click anywhere to inspect local solar time'
                : 'Click any country, city, or ocean point to inspect local time'}
            </span>
          )}
        </div>
      </>
    );
  })
);
MapTelemetryOverlay.displayName = 'MapTelemetryOverlay';

function isPointVisibleOnGlobe(
  projectionType: MapProjectionType,
  globeRotation: [number, number, number],
  lon: number,
  lat: number
): boolean {
  if (projectionType !== 'orthographic') return true;
  const rotLon = -globeRotation[0];
  const rotLat = -globeRotation[1];
  const d2r = Math.PI / 180;
  const cosDist =
    Math.sin(rotLat * d2r) * Math.sin(lat * d2r) +
    Math.cos(rotLat * d2r) * Math.cos(lat * d2r) * Math.cos((lon - rotLon) * d2r);
  return cosDist > 0.02;
}

function buildProjection(
  projectionType: MapProjectionType,
  zoom: number,
  pan: { x: number; y: number },
  globeRotation: [number, number, number]
): GeoProjection {
  if (projectionType === 'orthographic') {
    return geoOrthographic()
      .scale(265 * zoom)
      .translate([MAP_WIDTH / 2, MAP_HEIGHT / 2])
      .rotate(globeRotation)
      .clipAngle(90);
  }
  if (projectionType === 'naturalEarth') {
    return geoNaturalEarth1()
      .scale(215 * zoom)
      .translate([MAP_WIDTH / 2 + pan.x, MAP_HEIGHT / 2 + pan.y]);
  }
  return geoEquirectangular()
    .scale(190 * zoom)
    .translate([MAP_WIDTH / 2 + pan.x, MAP_HEIGHT / 2 + pan.y]);
}

export const WorldMap: React.FC<WorldMapProps> = React.memo(
  ({
    theme,
    currentTime,
    projectionType,
    onProjectionChange,
    layers,
    onToggleLayer,
    inspected,
    pinnedIds,
    use24Hour,
    isPlaying = false,
    onSelectCity,
    onSelectCoordinate,
  }) => {
    const isDark = theme === 'dark';
    const stageRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const hitLayerRef = useRef<HTMLDivElement | null>(null);
    const telemetryRef = useRef<TelemetryHandle | null>(null);
    const zoomLabelRef = useRef<HTMLSpanElement | null>(null);

    const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
    });

    const [zoom, setZoom] = useState(1);
    const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
    const [globeRotation, setGlobeRotation] = useState<[number, number, number]>([-15, -20, 0]);
    const [autoRotate, setAutoRotate] = useState(false);
    const [isDragging, setIsDragging] = useState(false);

    // Imperative interaction refs for zero-React-re-render drag, spin, wheel, and hover
    const zoomRef = useRef(zoom);
    const panRef = useRef(pan);
    const globeRotationRef = useRef<[number, number, number]>(globeRotation);
    const isDraggingRef = useRef(false);
    const isWheelingRef = useRef(false);
    const autoRotateRef = useRef(autoRotate);
    const hoveredCountryRef = useRef<IndexedCountryFeature<CountryProperties> | null>(null);
    const hoveredCountryKeyRef = useRef<string | null>(null);
    const hoveredCityRef = useRef<WorldCity | null>(null);
    const projectedCitiesRef = useRef<Array<ProjectedCityHit<WorldCity>>>([]);
    const lastCountryCheckMsRef = useRef(0);
    const drawRafRef = useRef<number | null>(null);
    const wheelSettleTimerRef = useRef<number | null>(null);
    const pointerRafRef = useRef<number | null>(null);
    const pendingPointerRef = useRef<{ clientX: number; clientY: number } | null>(null);
    const dragStartRef = useRef<{
      clientX: number;
      clientY: number;
      panX: number;
      panY: number;
      rotLon: number;
      rotLat: number;
      moved: boolean;
    } | null>(null);

    const [countries50m, setCountries50m] =
      useState<FeatureCollection<Geometry, CountryProperties> | null>(null);

    useEffect(() => {
      zoomRef.current = zoom;
    }, [zoom]);

    useEffect(() => {
      panRef.current = pan;
    }, [pan]);

    useEffect(() => {
      globeRotationRef.current = globeRotation;
    }, [globeRotation]);

    useEffect(() => {
      autoRotateRef.current = autoRotate;
    }, [autoRotate]);

    useEffect(() => {
      const el = stageRef.current;
      if (!el) return;
      const updateSize = () => {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setStageSize((prev) =>
            Math.abs(prev.width - rect.width) < 1 && Math.abs(prev.height - rect.height) < 1
              ? prev
              : { width: rect.width, height: rect.height }
          );
        }
      };
      updateSize();
      if (typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }, []);

    useEffect(() => {
      let active = true;
      fetch(countries50mUrl)
        .then((res) => (res.ok ? res.json() : null))
        .then((topo: Topology<{ countries: GeometryCollection<CountryProperties> }> | null) => {
          if (!active || !topo?.objects?.countries) return;
          setCountries50m(
            feature(topo, topo.objects.countries) as FeatureCollection<Geometry, CountryProperties>
          );
        })
        .catch(() => {
          // Keep 110m atlas fallback if offline
        });
      return () => {
        active = false;
        if (pointerRafRef.current !== null) {
          window.cancelAnimationFrame(pointerRafRef.current);
          pointerRafRef.current = null;
        }
        if (drawRafRef.current !== null) {
          window.cancelAnimationFrame(drawRafRef.current);
          drawRafRef.current = null;
        }
        if (wheelSettleTimerRef.current !== null) {
          window.clearTimeout(wheelSettleTimerRef.current);
          wheelSettleTimerRef.current = null;
        }
      };
    }, []);

    const countries50mIndex = useMemo(
      () => (countries50m ? buildCountryHitIndex(countries50m.features) : null),
      [countries50m]
    );
    const activeCountryIndex = countries50mIndex ?? COUNTRIES_110M_INDEX;

    const graticuleGeo = useMemo(() => geoGraticule().step([15, 15])(), []);
    const sphereGeo = useMemo(() => ({ type: 'Sphere' as const }), []);

    const specialParallels = useMemo(() => {
      const makeParallel = (lat: number) => ({
        type: 'LineString' as const,
        coordinates: Array.from({ length: 73 }, (_, i) => [-180 + i * 5, lat]),
      });
      return {
        equator: makeParallel(0),
        tropicNorth: makeParallel(23.436),
        tropicSouth: makeParallel(-23.436),
        arctic: makeParallel(66.564),
        antarctic: makeParallel(-66.564),
      };
    }, []);

    // Quantize heavy global terminator & city solar phase updates to 15-second buckets
    const solarBucketMs = quantizeSolarBucketMs(currentTime.getTime(), 15000);
    const solarBucketDate = useMemo(() => new Date(solarBucketMs), [solarBucketMs]);

    const subsolar = useMemo(() => getSubsolarPoint(solarBucketDate), [solarBucketDate]);
    const antisolar = useMemo(() => getAntisolarPoint(subsolar), [subsolar]);
    const isGlobe = projectionType === 'orthographic';

    const cityIsDayMap = useMemo(() => {
      const map = new Map<string, boolean>();
      for (let i = 0; i < WORLD_CITIES.length; i++) {
        const city = WORLD_CITIES[i];
        map.set(
          city.id,
          getSolarMetrics(city.lat, city.lon, solarBucketDate, subsolar).phase === 'Daylight'
        );
      }
      return map;
    }, [solarBucketDate, subsolar]);

    const starfield = useMemo(
      () =>
        generateStarfield(
          150,
          Math.max(1, Math.round(stageSize.width)),
          Math.max(1, Math.round(stageSize.height))
        ),
      [stageSize.width, stageSize.height]
    );

    const terminatorLayers = useMemo(() => {
      if (!layers.terminator) return null;
      const center: [number, number] = [antisolar.lon, antisolar.lat];
      const prec = isPlaying ? 7 : 5;
      return {
        horizon: geoCircle().center(center).radius(90).precision(prec)(),
        civil: geoCircle().center(center).radius(84).precision(prec)(),
        nautical: geoCircle().center(center).radius(78).precision(prec)(),
        astro: geoCircle().center(center).radius(72).precision(prec)(),
      };
    }, [antisolar.lat, antisolar.lon, layers.terminator, isPlaying]);

    const timeZonePolygons = useMemo(() => {
      if (!layers.timeZones) return [];
      return TIME_ZONE_BANDS.map((band) => {
        const minL = Math.max(-180, band.minLon);
        const maxL = Math.min(180, band.maxLon);
        const coords: [number, number][] = [];
        for (let lat = -85; lat <= 85; lat += 10) coords.push([minL, lat]);
        coords.push([minL, 85]);
        coords.push([maxL, 85]);
        for (let lat = 85; lat >= -85; lat -= 10) coords.push([maxL, lat]);
        coords.push([minL, -85]);
        return {
          ...band,
          geometry: {
            type: 'Polygon' as const,
            coordinates: [coords],
          },
        };
      });
    }, [layers.timeZones]);

    const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);

    const palette = useMemo(
      () =>
        isDark
          ? {
              stageBg: '#06080D',
              oceanFlat: '#0A101D',
              sphereStroke: '#1E293B',
              landFill: '#1B2840',
              landHover: '#263856',
              landStroke: '#334B6E',
              landHoverStroke: '#7DD3FC',
              graticule: 'rgba(148, 163, 184, 0.09)',
              equator: 'rgba(6, 182, 212, 0.28)',
              tropics: 'rgba(245, 158, 11, 0.18)',
              polar: 'rgba(148, 163, 184, 0.2)',
              tzEven: 'rgba(148, 163, 184, 0.025)',
              tzActive: 'rgba(6, 182, 212, 0.10)',
              tzStroke: 'rgba(51, 65, 85, 0.25)',
              tzActiveStroke: 'rgba(6, 182, 212, 0.35)',
              tzLabel: '#64748B',
              tzLabelActive: '#22D3EE',
              shadow1: 'rgba(4, 7, 15, 0.24)',
              shadow2: 'rgba(3, 6, 13, 0.22)',
              shadow3: 'rgba(2, 4, 10, 0.22)',
              shadow4: 'rgba(1, 3, 8, 0.28)',
              terminatorStroke: 'rgba(245, 158, 11, 0.78)',
              labelColor: '#CBD5E1',
              labelSelected: '#ECFEFF',
              labelHalo: '#07090E',
              markerSelected: '#22D3EE',
              markerDay: '#FBBF24',
              markerNight: '#94A3B8',
            }
          : {
              stageBg: '#F1F5F9',
              oceanFlat: '#DCE8F5',
              sphereStroke: '#94A3B8',
              landFill: '#F8FAFC',
              landHover: '#E2E8F0',
              landStroke: '#CBD5E1',
              landHoverStroke: '#0284C7',
              graticule: 'rgba(15, 23, 42, 0.08)',
              equator: 'rgba(8, 145, 178, 0.35)',
              tropics: 'rgba(217, 119, 6, 0.26)',
              polar: 'rgba(71, 85, 105, 0.22)',
              tzEven: 'rgba(15, 23, 42, 0.025)',
              tzActive: 'rgba(8, 145, 178, 0.11)',
              tzStroke: 'rgba(100, 116, 139, 0.22)',
              tzActiveStroke: 'rgba(8, 145, 178, 0.45)',
              tzLabel: '#475569',
              tzLabelActive: '#0E7490',
              shadow1: 'rgba(15, 23, 42, 0.14)',
              shadow2: 'rgba(15, 23, 42, 0.15)',
              shadow3: 'rgba(15, 23, 42, 0.16)',
              shadow4: 'rgba(15, 23, 42, 0.20)',
              terminatorStroke: 'rgba(217, 119, 6, 0.85)',
              labelColor: '#1E293B',
              labelSelected: '#0F172A',
              labelHalo: '#F8FAFC',
              markerSelected: '#0891B2',
              markerDay: '#D97706',
              markerNight: '#475569',
            },
      [isDark]
    );

    const drawDepsRef = useRef({
      stageSize,
      isDark,
      isGlobe,
      projectionType,
      palette,
      starfield,
      subsolar,
      antisolar,
      sphereGeo,
      layers,
      timeZonePolygons,
      graticuleGeo,
      specialParallels,
      countries50m,
      terminatorLayers,
      inspected,
      pinnedSet,
      cityIsDayMap,
      isPlaying,
    });

    drawDepsRef.current = {
      stageSize,
      isDark,
      isGlobe,
      projectionType,
      palette,
      starfield,
      subsolar,
      antisolar,
      sphereGeo,
      layers,
      timeZonePolygons,
      graticuleGeo,
      specialParallels,
      countries50m,
      terminatorLayers,
      inspected,
      pinnedSet,
      cityIsDayMap,
      isPlaying,
    };

    const drawSceneNow = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const d = drawDepsRef.current;
      const curZoom = zoomRef.current;
      const curPan = panRef.current;
      const curRot = globeRotationRef.current;
      const isInteracting =
        isDraggingRef.current ||
        autoRotateRef.current ||
        isWheelingRef.current ||
        d.isPlaying;

      const projection = buildProjection(d.projectionType, curZoom, curPan, curRot);
      const globeRadius = 265 * curZoom;
      const sunLight = computeSunLightDirection(d.subsolar, curRot);

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(1, Math.round(d.stageSize.width));
      const ch = Math.max(1, Math.round(d.stageSize.height));
      const targetW = Math.round(cw * dpr);
      const targetH = Math.round(ch * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      // 1. Deep-space / celestial backdrop
      if (d.isGlobe) {
        const bgGrad = ctx.createRadialGradient(
          cw * 0.5,
          ch * 0.5,
          Math.min(cw, ch) * 0.08,
          cw * 0.5,
          ch * 0.5,
          Math.max(cw, ch) * 0.72
        );
        if (d.isDark) {
          bgGrad.addColorStop(0, '#0E1C36');
          bgGrad.addColorStop(0.52, '#070B14');
          bgGrad.addColorStop(1, '#03050A');
        } else {
          bgGrad.addColorStop(0, '#F8FBFF');
          bgGrad.addColorStop(0.62, '#E7F0F9');
          bgGrad.addColorStop(1, '#D5E3F2');
        }
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, cw, ch);

        if (d.isDark) {
          for (let i = 0; i < d.starfield.length; i++) {
            const s = d.starfield[i];
            ctx.globalAlpha = s.opacity;
            ctx.fillStyle = s.color;
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
      } else {
        ctx.fillStyle = d.palette.stageBg;
        ctx.fillRect(0, 0, cw, ch);
      }

      // 2. Fit into exact 1200x640 virtual stage space
      const fit = computeStageFitTransform(cw, ch, MAP_WIDTH, MAP_HEIGHT);
      ctx.save();
      ctx.translate(fit.offsetX, fit.offsetY);
      ctx.scale(fit.scale, fit.scale);

      const canvasPath = geoPath(projection, ctx);
      const cx = MAP_WIDTH / 2;
      const cy = MAP_HEIGHT / 2;

      // 3. 3D Globe Outer Atmosphere Glow & Orbital Azimuth Ring
      if (d.isGlobe) {
        const haloOuter = globeRadius * 1.15;
        const haloGrad = ctx.createRadialGradient(cx, cy, globeRadius * 0.9, cx, cy, haloOuter);
        if (d.isDark) {
          haloGrad.addColorStop(0, 'rgba(56, 189, 248, 0.36)');
          haloGrad.addColorStop(0.45, 'rgba(14, 165, 233, 0.16)');
          haloGrad.addColorStop(0.8, 'rgba(2, 132, 199, 0.05)');
          haloGrad.addColorStop(1, 'rgba(2, 132, 199, 0)');
        } else {
          haloGrad.addColorStop(0, 'rgba(2, 132, 199, 0.24)');
          haloGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.10)');
          haloGrad.addColorStop(1, 'rgba(125, 211, 252, 0)');
        }
        ctx.fillStyle = haloGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, haloOuter, 0, Math.PI * 2);
        ctx.fill();

        if (sunLight.frontLitFactor > 0.08) {
          const limbX = cx + sunLight.x * globeRadius * 0.14;
          const limbY = cy + sunLight.y * globeRadius * 0.14;
          const limbGrad = ctx.createRadialGradient(
            limbX,
            limbY,
            globeRadius * 0.88,
            limbX,
            limbY,
            globeRadius * 1.11
          );
          const alpha = (d.isDark ? 0.2 : 0.14) * sunLight.frontLitFactor;
          limbGrad.addColorStop(0, `rgba(125, 211, 252, ${alpha.toFixed(3)})`);
          limbGrad.addColorStop(1, 'rgba(125, 211, 252, 0)');
          ctx.fillStyle = limbGrad;
          ctx.beginPath();
          ctx.arc(cx, cy, globeRadius * 1.12, 0, Math.PI * 2);
          ctx.fill();
        }

        if (globeRadius <= 296) {
          const orbitalTicks = computeOrbitalTicks(cx, cy, globeRadius + 13, 15);
          ctx.save();
          ctx.globalAlpha = d.isDark ? 0.55 : 0.45;
          ctx.beginPath();
          ctx.arc(cx, cy, globeRadius + 13, 0, Math.PI * 2);
          ctx.strokeStyle = d.isDark ? '#334155' : '#94A3B8';
          ctx.lineWidth = 0.75;
          ctx.setLineDash([2, 4]);
          ctx.stroke();
          ctx.setLineDash([]);

          for (let i = 0; i < orbitalTicks.length; i++) {
            const t = orbitalTicks[i];
            ctx.beginPath();
            ctx.moveTo(t.x1, t.y1);
            ctx.lineTo(t.x2, t.y2);
            ctx.strokeStyle = t.major
              ? d.isDark
                ? '#38BDF8'
                : '#0284C7'
              : d.isDark
                ? '#475569'
                : '#64748B';
            ctx.lineWidth = t.major ? 1.25 : 0.75;
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 4. Ocean Sphere Base Fill
      ctx.beginPath();
      canvasPath(d.sphereGeo);
      if (d.isGlobe) {
        const fx = cx + ((sunLight.fxPercent - 50) / 50) * globeRadius;
        const fy = cy + ((sunLight.fyPercent - 50) / 50) * globeRadius;
        const oceanGrad = ctx.createRadialGradient(
          fx,
          fy,
          globeRadius * 0.04,
          cx,
          cy,
          globeRadius * 1.08
        );
        if (d.isDark) {
          oceanGrad.addColorStop(0, '#1D3C6A');
          oceanGrad.addColorStop(0.38, '#112442');
          oceanGrad.addColorStop(0.76, '#091324');
          oceanGrad.addColorStop(1, '#040811');
        } else {
          oceanGrad.addColorStop(0, '#F3F9FF');
          oceanGrad.addColorStop(0.42, '#D7E8F8');
          oceanGrad.addColorStop(0.8, '#B8D2EC');
          oceanGrad.addColorStop(1, '#93B4D6');
        }
        ctx.fillStyle = oceanGrad;
      } else {
        ctx.fillStyle = d.palette.oceanFlat;
      }
      ctx.fill();

      const activeLon = d.inspected.kind === 'city' ? d.inspected.city.lon : d.inspected.lon;
      const activeOffsetBand = Math.round(activeLon / 15);

      // 5. Clip Interior Layers to Sphere Boundary
      ctx.save();
      ctx.beginPath();
      canvasPath(d.sphereGeo);
      ctx.clip();

      // 5a. Time Zone Meridian Bands
      if (d.layers.timeZones && d.timeZonePolygons.length > 0) {
        for (let i = 0; i < d.timeZonePolygons.length; i++) {
          const band = d.timeZonePolygons[i];
          const isEven = Math.abs(band.offset) % 2 === 0;
          const isActiveBand = band.offset === activeOffsetBand;
          ctx.beginPath();
          canvasPath(band.geometry);
          if (isActiveBand) {
            ctx.fillStyle = d.palette.tzActive;
            ctx.fill();
          } else if (isEven) {
            ctx.fillStyle = d.palette.tzEven;
            ctx.fill();
          }
          ctx.strokeStyle = isActiveBand ? d.palette.tzActiveStroke : d.palette.tzStroke;
          ctx.lineWidth = isActiveBand ? 0.9 : 0.45;
          ctx.stroke();
        }
      }

      // 5b. Graticule & Reference Parallels
      if (d.layers.graticule) {
        ctx.beginPath();
        canvasPath(d.graticuleGeo);
        ctx.strokeStyle = d.palette.graticule;
        ctx.lineWidth = 0.5;
        ctx.stroke();

        ctx.beginPath();
        canvasPath(d.specialParallels.equator);
        ctx.strokeStyle = d.palette.equator;
        ctx.lineWidth = 0.85;
        ctx.stroke();

        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        canvasPath(d.specialParallels.tropicNorth);
        canvasPath(d.specialParallels.tropicSouth);
        ctx.strokeStyle = d.palette.tropics;
        ctx.lineWidth = 0.6;
        ctx.stroke();

        ctx.setLineDash([2, 4]);
        ctx.beginPath();
        canvasPath(d.specialParallels.arctic);
        canvasPath(d.specialParallels.antarctic);
        ctx.strokeStyle = d.palette.polar;
        ctx.lineWidth = 0.6;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 5c. Country Polygons: fast 110m during active drag/spin/wheel/playback, 50m when settled
      const countriesGeo = isInteracting || !d.countries50m ? COUNTRIES_110M : d.countries50m;
      ctx.beginPath();
      canvasPath(countriesGeo);
      if (d.isGlobe && !isInteracting) {
        ctx.strokeStyle = d.isDark ? 'rgba(2, 6, 23, 0.55)' : 'rgba(15, 23, 42, 0.14)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.fillStyle = d.palette.landFill;
      ctx.fill();

      ctx.strokeStyle = d.palette.landStroke;
      ctx.lineWidth = 0.65;
      ctx.stroke();

      // Hovered Country Highlight
      const hovCountry = isInteracting ? null : hoveredCountryRef.current;
      if (hovCountry) {
        ctx.beginPath();
        canvasPath(hovCountry.feature as Feature<Geometry>);
        ctx.fillStyle = d.palette.landHover;
        ctx.fill();
        ctx.strokeStyle = d.palette.landHoverStroke;
        ctx.lineWidth = 1.15;
        ctx.stroke();
      }

      // 5d. Multi-Stage Solar Terminator & Twilight Glow
      const terminator = d.terminatorLayers;
      if (terminator) {
        ctx.beginPath();
        canvasPath(terminator.horizon);
        ctx.fillStyle = d.palette.shadow1;
        ctx.fill();

        ctx.beginPath();
        canvasPath(terminator.civil);
        ctx.fillStyle = d.palette.shadow2;
        ctx.fill();

        ctx.beginPath();
        canvasPath(terminator.nautical);
        ctx.fillStyle = d.palette.shadow3;
        ctx.fill();

        ctx.beginPath();
        canvasPath(terminator.astro);
        ctx.fillStyle = d.palette.shadow4;
        ctx.fill();

        ctx.beginPath();
        canvasPath(terminator.horizon);
        if (d.isGlobe) {
          ctx.strokeStyle = d.isDark ? 'rgba(251, 191, 36, 0.26)' : 'rgba(217, 119, 6, 0.22)';
          ctx.lineWidth = 5.5;
          ctx.stroke();
        }
        ctx.strokeStyle = d.palette.terminatorStroke;
        ctx.lineWidth = 1.35;
        ctx.stroke();
      }

      // 5e. Volumetric 3D Spherical Shading & Inner Fresnel Atmospheric Rim
      if (d.isGlobe) {
        const fx = cx + ((sunLight.fxPercent - 50) / 50) * globeRadius;
        const fy = cy + ((sunLight.fyPercent - 50) / 50) * globeRadius;
        const shadeGrad = ctx.createRadialGradient(fx, fy, globeRadius * 0.04, cx, cy, globeRadius);
        if (d.isDark) {
          shadeGrad.addColorStop(
            0,
            `rgba(186, 230, 253, ${(0.06 + sunLight.frontLitFactor * 0.1).toFixed(3)})`
          );
          shadeGrad.addColorStop(0.45, 'rgba(56, 189, 248, 0.02)');
          shadeGrad.addColorStop(0.78, 'rgba(2, 6, 23, 0.22)');
          shadeGrad.addColorStop(0.95, 'rgba(2, 6, 23, 0.54)');
          shadeGrad.addColorStop(1, 'rgba(56, 189, 248, 0.30)');
        } else {
          shadeGrad.addColorStop(
            0,
            `rgba(255, 255, 255, ${(0.1 + sunLight.frontLitFactor * 0.15).toFixed(3)})`
          );
          shadeGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
          shadeGrad.addColorStop(0.84, 'rgba(15, 23, 42, 0.10)');
          shadeGrad.addColorStop(0.97, 'rgba(15, 23, 42, 0.24)');
          shadeGrad.addColorStop(1, 'rgba(2, 132, 199, 0.28)');
        }
        ctx.fillStyle = shadeGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, globeRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore(); // End sphere clip

      // 6. Outer Crisp Sphere Rim Stroke
      ctx.beginPath();
      canvasPath(d.sphereGeo);
      ctx.strokeStyle = d.isGlobe
        ? d.isDark
          ? 'rgba(56, 189, 248, 0.50)'
          : 'rgba(2, 132, 199, 0.48)'
        : d.palette.sphereStroke;
      ctx.lineWidth = d.isGlobe ? 1.5 : 1.25;
      ctx.stroke();

      // 7. Time Zone Offset Labels (Flat projections)
      if (d.layers.timeZones && !d.isGlobe) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < TIME_ZONE_BANDS.length; i++) {
          const band = TIME_ZONE_BANDS[i];
          const pt = projection([band.centerLon, 78]);
          if (!pt) continue;
          const isActiveBand = band.offset === activeOffsetBand;
          ctx.font = `${isActiveBand ? '600' : '400'} 9px ui-monospace, SFMono-Regular, Menlo, monospace`;
          ctx.fillStyle = isActiveBand ? d.palette.tzLabelActive : d.palette.tzLabel;
          ctx.fillText(
            band.label,
            Math.min(MAP_WIDTH - 14, Math.max(14, pt[0])),
            Math.max(16, pt[1])
          );
        }
      }

      // 8. Subsolar & Antisolar Markers
      if (d.layers.terminator) {
        const subsolarPt = projection([d.subsolar.lon, d.subsolar.lat]);
        if (
          subsolarPt &&
          isPointVisibleOnGlobe(d.projectionType, curRot, d.subsolar.lon, d.subsolar.lat)
        ) {
          ctx.beginPath();
          ctx.arc(subsolarPt[0], subsolarPt[1], 11, 0, Math.PI * 2);
          ctx.fillStyle = d.isDark ? 'rgba(245, 158, 11, 0.14)' : 'rgba(217, 119, 6, 0.16)';
          ctx.fill();
          ctx.strokeStyle = d.isDark ? 'rgba(245, 158, 11, 0.45)' : 'rgba(217, 119, 6, 0.6)';
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(subsolarPt[0], subsolarPt[1], 4, 0, Math.PI * 2);
          ctx.fillStyle = d.isDark ? '#FBBF24' : '#D97706';
          ctx.fill();

          ctx.font = '500 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = d.palette.labelHalo;
          ctx.strokeText('Solar Zenith', subsolarPt[0] + 14, subsolarPt[1]);
          ctx.fillStyle = d.isDark ? '#FCD34D' : '#92400E';
          ctx.fillText('Solar Zenith', subsolarPt[0] + 14, subsolarPt[1]);
        }

        const antisolarPt = projection([d.antisolar.lon, d.antisolar.lat]);
        if (
          antisolarPt &&
          isPointVisibleOnGlobe(d.projectionType, curRot, d.antisolar.lon, d.antisolar.lat)
        ) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(antisolarPt[0], antisolarPt[1], 6, 0, Math.PI * 2);
          ctx.setLineDash([2, 2]);
          ctx.strokeStyle = d.isDark ? 'rgba(148, 163, 184, 0.45)' : 'rgba(71, 85, 105, 0.5)';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(antisolarPt[0], antisolarPt[1], 2, 0, Math.PI * 2);
          ctx.fillStyle = d.isDark ? '#94A3B8' : '#475569';
          ctx.fill();
          ctx.restore();
        }
      }

      // 9. City Markers & Screen-Space Non-Overlapping Labels (pure Canvas 2D — zero SVG DOM!)
      const nextProjectedCities: Array<ProjectedCityHit<WorldCity>> = [];
      if (d.layers.cities) {
        const selectedCityId = d.inspected.kind === 'city' ? d.inspected.city.id : null;
        const hoveredCityId = hoveredCityRef.current?.id ?? null;
        const candidates: LabelCandidate[] = [];
        const visibleCityList: Array<{
          city: WorldCity;
          x: number;
          y: number;
          isSelected: boolean;
          isPinned: boolean;
          isHovered: boolean;
        }> = [];

        for (let i = 0; i < WORLD_CITIES.length; i++) {
          const city = WORLD_CITIES[i];
          if (!isPointVisibleOnGlobe(d.projectionType, curRot, city.lon, city.lat)) continue;
          const pt = projection([city.lon, city.lat]);
          if (!pt) continue;

          const isSelected = selectedCityId === city.id;
          const isPinned = d.pinnedSet.has(city.id);
          const isHovered = hoveredCityId === city.id;
          const priority = isSelected ? 3 : isPinned ? 2 : 1;

          nextProjectedCities.push({ city, x: pt[0], y: pt[1], priority });
          visibleCityList.push({
            city,
            x: pt[0],
            y: pt[1],
            isSelected,
            isPinned,
            isHovered,
          });

          if (isSelected || isPinned || isHovered || (city.isMajor && curZoom >= 1)) {
            candidates.push({
              id: city.id,
              x: pt[0],
              y: pt[1],
              text: city.name,
              priority: isHovered ? 4 : priority,
            });
          }
        }

        const visibleLabels = selectVisibleCityLabels(candidates);

        // Pass 9a: Rings & night-side city lights
        for (let i = 0; i < visibleCityList.length; i++) {
          const { city, x, y, isSelected, isPinned, isHovered } = visibleCityList[i];
          const isDay = d.cityIsDayMap.get(city.id) ?? true;

          if (isSelected) {
            ctx.beginPath();
            ctx.arc(x, y, 8, 0, Math.PI * 2);
            ctx.fillStyle = d.isDark ? 'rgba(6, 182, 212, 0.18)' : 'rgba(8, 145, 178, 0.18)';
            ctx.fill();
            ctx.strokeStyle = d.palette.markerSelected;
            ctx.lineWidth = 1.3;
            ctx.stroke();
          } else if (isHovered) {
            ctx.beginPath();
            ctx.arc(x, y, 7, 0, Math.PI * 2);
            ctx.fillStyle = d.isDark ? 'rgba(251, 191, 36, 0.18)' : 'rgba(217, 119, 6, 0.18)';
            ctx.fill();
            ctx.strokeStyle = d.palette.markerDay;
            ctx.lineWidth = 1.1;
            ctx.stroke();
          }

          if (isPinned && !isSelected) {
            ctx.beginPath();
            ctx.arc(x, y, 6, 0, Math.PI * 2);
            ctx.strokeStyle = d.isDark ? 'rgba(245, 158, 11, 0.65)' : 'rgba(217, 119, 6, 0.7)';
            ctx.lineWidth = 1;
            ctx.stroke();
          }

          if (d.isGlobe && !isDay && !isSelected) {
            ctx.beginPath();
            ctx.arc(x, y, 4.8, 0, Math.PI * 2);
            ctx.fillStyle = d.isDark ? 'rgba(251, 191, 36, 0.24)' : 'rgba(217, 119, 6, 0.16)';
            ctx.fill();
          }

          ctx.beginPath();
          ctx.arc(x, y, isSelected ? 3.8 : city.isMajor ? 2.7 : 2.1, 0, Math.PI * 2);
          ctx.fillStyle = isSelected
            ? d.palette.markerSelected
            : isDay
              ? d.palette.markerDay
              : d.isGlobe && d.isDark
                ? '#FDE68A'
                : d.palette.markerNight;
          ctx.fill();
          ctx.strokeStyle = d.palette.labelHalo;
          ctx.lineWidth = 0.9;
          ctx.stroke();
        }

        // Pass 9b: Text labels cleanly above dots
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = d.palette.labelHalo;

        for (let i = 0; i < visibleCityList.length; i++) {
          const { city, x, y, isSelected, isHovered } = visibleCityList[i];
          if (!visibleLabels.has(city.id)) continue;
          ctx.font =
            isSelected || isHovered
              ? '600 10.5px Inter, system-ui, -apple-system, sans-serif'
              : '500 9px Inter, system-ui, -apple-system, sans-serif';
          ctx.strokeText(city.name, x + 6, y);
          ctx.fillStyle = isSelected || isHovered ? d.palette.labelSelected : d.palette.labelColor;
          ctx.fillText(city.name, x + 6, y);
        }
      }
      projectedCitiesRef.current = nextProjectedCities;

      // 10. Coordinate Probe Pin
      if (
        d.inspected.kind === 'coordinate' &&
        isPointVisibleOnGlobe(d.projectionType, curRot, d.inspected.lon, d.inspected.lat)
      ) {
        const probePt = projection([d.inspected.lon, d.inspected.lat]);
        if (probePt) {
          const [px, py] = probePt;
          ctx.beginPath();
          ctx.arc(px, py, 9, 0, Math.PI * 2);
          ctx.fillStyle = d.isDark ? 'rgba(6, 182, 212, 0.16)' : 'rgba(8, 145, 178, 0.16)';
          ctx.fill();
          ctx.strokeStyle = d.palette.markerSelected;
          ctx.lineWidth = 1.3;
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(px - 12, py);
          ctx.lineTo(px - 4, py);
          ctx.moveTo(px + 4, py);
          ctx.lineTo(px + 12, py);
          ctx.moveTo(px, py - 12);
          ctx.lineTo(px, py - 4);
          ctx.moveTo(px, py + 4);
          ctx.lineTo(px, py + 12);
          ctx.lineWidth = 1.1;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(px, py, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = d.palette.markerSelected;
          ctx.fill();
        }
      }

      ctx.restore(); // End 1200x640 transform
    }, []);

    const scheduleCanvasDraw = useCallback(() => {
      if (drawRafRef.current !== null) return;
      drawRafRef.current = window.requestAnimationFrame(() => {
        drawRafRef.current = null;
        drawSceneNow();
      });
    }, [drawSceneNow]);

    // Redraw whenever reactive map props/state change
    useEffect(() => {
      scheduleCanvasDraw();
    }, [
      scheduleCanvasDraw,
      stageSize,
      isDark,
      isGlobe,
      projectionType,
      zoom,
      pan,
      globeRotation,
      autoRotate,
      isDragging,
      isPlaying,
      palette,
      starfield,
      subsolar,
      antisolar,
      layers,
      timeZonePolygons,
      countries50m,
      terminatorLayers,
      inspected,
      pinnedSet,
      cityIsDayMap,
    ]);

    // Zero-React-re-render 3D Globe auto-spin animation loop
    useEffect(() => {
      if (projectionType !== 'orthographic' || !autoRotate || isDragging) return;
      let last = performance.now();
      let rafId = 0;
      const step = (now: number) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const [lon, lat, roll] = globeRotationRef.current;
        globeRotationRef.current = [lon + dt * 7.5, lat, roll];
        drawSceneNow();
        rafId = window.requestAnimationFrame(step);
      };
      rafId = window.requestAnimationFrame(step);
      return () => {
        window.cancelAnimationFrame(rafId);
        // Sync final rotation to React & redraw crisp 50m on pause
        setGlobeRotation([...globeRotationRef.current]);
      };
    }, [projectionType, autoRotate, isDragging, drawSceneNow]);

    // Non-passive wheel zoom for instant zero-lag Canvas scaling + crisp 50m settle
    useEffect(() => {
      const el = hitLayerRef.current;
      if (!el) return;
      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.15 : 0.87;
        const nextZoom = Math.max(0.85, Math.min(5, Number((zoomRef.current * factor).toFixed(2))));
        if (nextZoom === zoomRef.current) return;
        zoomRef.current = nextZoom;
        isWheelingRef.current = true;
        if (zoomLabelRef.current) {
          zoomLabelRef.current.textContent = `${Math.round(nextZoom * 100)}%`;
        }
        scheduleCanvasDraw();

        if (wheelSettleTimerRef.current !== null) {
          window.clearTimeout(wheelSettleTimerRef.current);
        }
        wheelSettleTimerRef.current = window.setTimeout(() => {
          wheelSettleTimerRef.current = null;
          isWheelingRef.current = false;
          setZoom(zoomRef.current);
          scheduleCanvasDraw();
        }, 120);
      };
      el.addEventListener('wheel', onWheel, { passive: false });
      return () => el.removeEventListener('wheel', onWheel);
    }, [scheduleCanvasDraw]);

    const clientToLogicalPoint = useCallback((clientX: number, clientY: number) => {
      const el = hitLayerRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      const fit = computeStageFitTransform(rect.width, rect.height, MAP_WIDTH, MAP_HEIGHT);
      return {
        x: (clientX - rect.left - fit.offsetX) / fit.scale,
        y: (clientY - rect.top - fit.offsetY) / fit.scale,
        fitScale: fit.scale,
      };
    }, []);

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      const pt = clientToLogicalPoint(e.clientX, e.clientY);
      const hitCity =
        layers.cities && pt
          ? findNearestCityAtPoint(projectedCitiesRef.current, pt.x, pt.y, 11)
          : null;

      if (hitCity) {
        dragStartRef.current = {
          clientX: e.clientX,
          clientY: e.clientY,
          panX: panRef.current.x,
          panY: panRef.current.y,
          rotLon: globeRotationRef.current[0],
          rotLat: globeRotationRef.current[1],
          moved: false,
        };
        // Still allow dragging globe from over a dot if user moves > 4px, otherwise selects city on pointerup
        isDraggingRef.current = true;
        setIsDragging(true);
        return;
      }

      isDraggingRef.current = true;
      setIsDragging(true);
      dragStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        panX: panRef.current.x,
        panY: panRef.current.y,
        rotLon: globeRotationRef.current[0],
        rotLat: globeRotationRef.current[1],
        moved: false,
      };
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (isDraggingRef.current && dragStartRef.current) {
        const dx = e.clientX - dragStartRef.current.clientX;
        const dy = e.clientY - dragStartRef.current.clientY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
          dragStartRef.current.moved = true;
        }

        if (projectionType === 'orthographic') {
          const sensitivity = 0.35 / zoomRef.current;
          const nextLon = dragStartRef.current.rotLon + dx * sensitivity;
          const nextLat = Math.max(-85, Math.min(85, dragStartRef.current.rotLat - dy * sensitivity));
          globeRotationRef.current = [nextLon, nextLat, 0];
        } else {
          const el = hitLayerRef.current;
          const rect = el?.getBoundingClientRect();
          const fit = rect
            ? computeStageFitTransform(rect.width, rect.height, MAP_WIDTH, MAP_HEIGHT)
            : { scale: 1 };
          const invScale = 1 / Math.max(0.1, fit.scale);
          const curZ = zoomRef.current;
          panRef.current = {
            x: Math.max(-600 * curZ, Math.min(600 * curZ, dragStartRef.current.panX + dx * invScale)),
            y: Math.max(-350 * curZ, Math.min(350 * curZ, dragStartRef.current.panY + dy * invScale)),
          };
        }
        scheduleCanvasDraw();
        return;
      }

      pendingPointerRef.current = { clientX: e.clientX, clientY: e.clientY };
      if (pointerRafRef.current === null) {
        pointerRafRef.current = window.requestAnimationFrame(() => {
          pointerRafRef.current = null;
          const pt = pendingPointerRef.current;
          if (!pt) return;
          const logicalPt = clientToLogicalPoint(pt.clientX, pt.clientY);
          if (!logicalPt) return;

          const curProj = buildProjection(
            projectionType,
            zoomRef.current,
            panRef.current,
            globeRotationRef.current
          );
          if (!curProj.invert) return;

          const hitCity = layers.cities
            ? findNearestCityAtPoint(projectedCitiesRef.current, logicalPt.x, logicalPt.y, 11)
            : null;
          const prevCityId = hoveredCityRef.current?.id ?? null;
          const nextCityId = hitCity?.id ?? null;
          let shouldRedrawCanvas = false;

          if (prevCityId !== nextCityId) {
            hoveredCityRef.current = hitCity;
            shouldRedrawCanvas = true;
            if (hitLayerRef.current) {
              hitLayerRef.current.style.cursor = hitCity ? 'pointer' : 'crosshair';
            }
          }

          const inv = curProj.invert([logicalPt.x, logicalPt.y]);
          if (inv && Number.isFinite(inv[0]) && Number.isFinite(inv[1])) {
            const lon = normalizeLon(inv[0]);
            const lat = Math.max(-90, Math.min(90, inv[1]));

            // Throttle polygon hit-testing slightly during free mouse sweep
            const nowMs = performance.now();
            if (nowMs - lastCountryCheckMsRef.current >= 40) {
              lastCountryCheckMsRef.current = nowMs;
              const hit = findCountryAtPoint(activeCountryIndex, lon, lat);
              const nextKey = hit?.key ?? null;
              if (nextKey !== hoveredCountryKeyRef.current) {
                hoveredCountryKeyRef.current = nextKey;
                hoveredCountryRef.current = hit;
                shouldRedrawCanvas = true;
              }
            }

            telemetryRef.current?.update({
              coords: { lat, lon },
              countryName: hoveredCountryRef.current?.name ?? null,
              hoveredCity: hitCity,
            });
          } else {
            if (hoveredCountryKeyRef.current !== null) {
              hoveredCountryKeyRef.current = null;
              hoveredCountryRef.current = null;
              shouldRedrawCanvas = true;
            }
            telemetryRef.current?.update({
              coords: null,
              countryName: null,
              hoveredCity: hitCity,
            });
          }

          if (shouldRedrawCanvas) {
            scheduleCanvasDraw();
          }
        });
      }
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      const start = dragStartRef.current;
      isDraggingRef.current = false;
      setIsDragging(false);
      dragStartRef.current = null;

      // Sync final pan/rotation to React state and settle crisp 50m coastline
      if (start?.moved) {
        if (projectionType === 'orthographic') {
          setGlobeRotation([...globeRotationRef.current]);
        } else {
          setPan({ ...panRef.current });
        }
        scheduleCanvasDraw();
        return;
      }

      if (!start) return;
      const logicalPt = clientToLogicalPoint(e.clientX, e.clientY);
      if (!logicalPt) return;

      if (layers.cities) {
        const hitCity = findNearestCityAtPoint(
          projectedCitiesRef.current,
          logicalPt.x,
          logicalPt.y,
          11
        );
        if (hitCity) {
          onSelectCity(hitCity);
          return;
        }
      }

      const curProj = buildProjection(
        projectionType,
        zoomRef.current,
        panRef.current,
        globeRotationRef.current
      );
      if (!curProj.invert) return;
      const inv = curProj.invert([logicalPt.x, logicalPt.y]);
      if (!inv || !Number.isFinite(inv[0]) || !Number.isFinite(inv[1])) return;

      const lon = normalizeLon(inv[0]);
      const lat = Math.max(-89.9, Math.min(89.9, inv[1]));
      const hit = findCountryAtPoint(activeCountryIndex, lon, lat);
      onSelectCoordinate(lat, lon, hit?.name ?? hoveredCountryRef.current?.name);
    };

    const handleResetView = () => {
      zoomRef.current = 1;
      panRef.current = { x: 0, y: 0 };
      globeRotationRef.current = [-15, -20, 0];
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setGlobeRotation([-15, -20, 0]);
    };

    const focusInspectedOnGlobe = () => {
      const targetLon = inspected.kind === 'city' ? inspected.city.lon : inspected.lon;
      const targetLat = inspected.kind === 'city' ? inspected.city.lat : inspected.lat;
      if (projectionType === 'orthographic') {
        const nextRot: [number, number, number] = [-targetLon, -targetLat, 0];
        globeRotationRef.current = nextRot;
        setGlobeRotation(nextRot);
      } else {
        const curProj = buildProjection(
          projectionType,
          zoomRef.current,
          panRef.current,
          globeRotationRef.current
        );
        const projected = curProj([targetLon, targetLat]);
        if (projected) {
          const nextPan = {
            x: panRef.current.x + (MAP_WIDTH / 2 - projected[0]),
            y: panRef.current.y + (MAP_HEIGHT / 2 - projected[1]),
          };
          panRef.current = nextPan;
          setPan(nextPan);
        }
      }
    };

    return (
      <div className="relative flex-1 flex flex-col bg-slate-100 dark:bg-[#06080D] overflow-hidden select-none">
        {/* Top Map HUD Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-white dark:bg-[#0B0F18] border-b border-slate-200 dark:border-slate-800/90 z-10">
          {/* Projection Switcher */}
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 rounded-md">
            <button
              type="button"
              onClick={() => onProjectionChange('equirectangular')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                projectionType === 'equirectangular'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs dark:shadow-none'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              Equirectangular
            </button>
            <button
              type="button"
              onClick={() => onProjectionChange('naturalEarth')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                projectionType === 'naturalEarth'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs dark:shadow-none'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              Natural Earth
            </button>
            <button
              type="button"
              onClick={() => onProjectionChange('orthographic')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                projectionType === 'orthographic'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs dark:shadow-none'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Globe2 className="w-3.5 h-3.5" />
              3D Globe
            </button>
          </div>

          {/* Layer Toggles & Zoom Controls */}
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 rounded-md">
              <button
                type="button"
                onClick={() => onToggleLayer('terminator')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  layers.terminator
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/35'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent'
                }`}
              >
                Day & Night
              </button>
              <button
                type="button"
                onClick={() => onToggleLayer('timeZones')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  layers.timeZones
                    ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 border border-cyan-500/35'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent'
                }`}
              >
                Time Zones
              </button>
              <button
                type="button"
                onClick={() => onToggleLayer('cities')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  layers.cities
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent'
                }`}
              >
                Cities
              </button>
              <button
                type="button"
                onClick={() => onToggleLayer('graticule')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  layers.graticule
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent'
                }`}
              >
                Grid
              </button>
            </div>

            <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 rounded-md p-0.5">
              <button
                type="button"
                onClick={() => {
                  const next = Math.max(0.85, Number((zoomRef.current / 1.25).toFixed(2)));
                  zoomRef.current = next;
                  setZoom(next);
                }}
                aria-label="Zoom out"
                className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded hover:bg-white dark:hover:bg-slate-800/80 transition-colors"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span
                ref={zoomLabelRef}
                className="px-1.5 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400 min-w-[42px] text-center"
              >
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = Math.min(5, Number((zoomRef.current * 1.25).toFixed(2)));
                  zoomRef.current = next;
                  setZoom(next);
                }}
                aria-label="Zoom in"
                className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded hover:bg-white dark:hover:bg-slate-800/80 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={focusInspectedOnGlobe}
                title="Center on selected location"
                className="px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white rounded hover:bg-white dark:hover:bg-slate-800/80 transition-colors whitespace-nowrap shrink-0"
              >
                Center
              </button>
              {isGlobe && (
                <button
                  type="button"
                  onClick={() => setAutoRotate((v) => !v)}
                  aria-pressed={autoRotate}
                  title={autoRotate ? 'Pause globe rotation' : 'Auto-rotate 3D globe'}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    autoRotate
                      ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 border border-cyan-500/35'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800/80 border border-transparent'
                  }`}
                >
                  {autoRotate ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  <span>Spin</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleResetView}
                aria-label="Reset map view"
                title="Reset view"
                className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded hover:bg-white dark:hover:bg-slate-800/80 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Main Cartographic Stage: Zero-SVG-DOM HiDPI Canvas 2D */}
        <div
          ref={stageRef}
          className="relative flex-1 min-h-[380px] flex items-center justify-center overflow-hidden"
        >
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 w-full h-full block"
          />

          <div
            ref={hitLayerRef}
            role="application"
            aria-label="Interactive world map"
            className={`relative w-full h-full ${isDragging ? 'cursor-grabbing' : 'cursor-crosshair'}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              const wasDragging = isDraggingRef.current;
              isDraggingRef.current = false;
              setIsDragging(false);
              dragStartRef.current = null;
              if (wasDragging) {
                if (projectionType === 'orthographic') {
                  setGlobeRotation([...globeRotationRef.current]);
                } else {
                  setPan({ ...panRef.current });
                }
              }
              const hadHover =
                hoveredCountryKeyRef.current !== null || hoveredCityRef.current !== null;
              hoveredCountryKeyRef.current = null;
              hoveredCountryRef.current = null;
              hoveredCityRef.current = null;
              telemetryRef.current?.clear();
              if (hadHover || wasDragging) {
                scheduleCanvasDraw();
              }
            }}
          />

          <MapTelemetryOverlay
            ref={telemetryRef}
            projectionType={projectionType}
            solarBucketDate={solarBucketDate}
            subsolar={subsolar}
            use24Hour={use24Hour}
          />

          {/* Bottom-Right Solar Legend */}
          <div className="pointer-events-none hidden sm:flex items-center gap-3 absolute bottom-3 right-3 bg-white/92 dark:bg-[#0B0F18]/90 border border-slate-300 dark:border-slate-800 rounded-md px-3 py-1.5 text-[11px] text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Sun className="w-3 h-3 text-amber-600 dark:text-amber-400" />
              <span>Subsolar {formatCoords(subsolar.lat, subsolar.lon)}</span>
            </span>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <span>Declination {subsolar.declinationDeg.toFixed(2)}°</span>
          </div>
        </div>
      </div>
    );
  }
);
WorldMap.displayName = 'WorldMap';
