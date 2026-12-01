import React, { useMemo, useRef, useState } from 'react';
import {
  geoCircle,
  geoEquirectangular,
  geoGraticule,
  geoNaturalEarth1,
  geoOrthographic,
  geoPath,
  type GeoProjection,
} from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import countriesAtlas from 'world-atlas/countries-110m.json';
import { Compass, Globe2, Map as MapIcon, Minus, Plus, RotateCcw, Sun } from 'lucide-react';
import { WORLD_CITIES, type WorldCity } from '../data/cities';
import type { InspectedTarget, MapLayers, MapProjectionType } from '../types';
import {
  formatCoords,
  formatLocalTime,
  getAntisolarPoint,
  getSolarMetrics,
  getSubsolarPoint,
  normalizeLon,
} from '../utils/astronomy';

interface CountryProperties {
  name?: string;
}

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

export const WorldMap: React.FC<WorldMapProps> = ({
  theme,
  currentTime,
  projectionType,
  onProjectionChange,
  layers,
  onToggleLayer,
  inspected,
  pinnedIds,
  use24Hour,
  onSelectCity,
  onSelectCoordinate,
}) => {
  const isDark = theme === 'dark';
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [globeRotation, setGlobeRotation] = useState<[number, number, number]>([-15, -20, 0]);

  const [hoveredCountry, setHoveredCountry] = useState<string | null>(null);
  const [hoveredCity, setHoveredCity] = useState<WorldCity | null>(null);
  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    panX: number;
    panY: number;
    rotLon: number;
    rotLat: number;
    moved: boolean;
  } | null>(null);

  const countries = useMemo(() => {
    const topo = countriesAtlas as unknown as Topology<{
      countries: GeometryCollection<CountryProperties>;
    }>;
    return feature(topo, topo.objects.countries);
  }, []);

  const projection = useMemo<GeoProjection>(() => {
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
  }, [projectionType, zoom, pan, globeRotation]);

  const pathGenerator = useMemo(() => geoPath(projection), [projection]);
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

  const subsolar = useMemo(() => getSubsolarPoint(currentTime), [currentTime]);
  const antisolar = useMemo(() => getAntisolarPoint(subsolar), [subsolar]);

  const terminatorLayers = useMemo(() => {
    if (!layers.terminator) return null;
    const center: [number, number] = [antisolar.lon, antisolar.lat];
    return {
      horizon: geoCircle().center(center).radius(90).precision(2)(),
      civil: geoCircle().center(center).radius(84).precision(2)(),
      nautical: geoCircle().center(center).radius(78).precision(2)(),
      astro: geoCircle().center(center).radius(72).precision(2)(),
    };
  }, [antisolar.lat, antisolar.lon, layers.terminator]);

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

  const activeLon = inspected.kind === 'city' ? inspected.city.lon : inspected.lon;
  const activeOffsetBand = Math.round(activeLon / 15);

  const clientToSvgPoint = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const scaleX = MAP_WIDTH / rect.width;
    const scaleY = MAP_HEIGHT / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement).closest('[data-city-marker]')) return;
    setIsDragging(true);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: pan.x,
      panY: pan.y,
      rotLon: globeRotation[0],
      rotLat: globeRotation[1],
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const svgPt = clientToSvgPoint(e.clientX, e.clientY);
    if (svgPt && projection.invert) {
      const inv = projection.invert([svgPt.x, svgPt.y]);
      if (inv && Number.isFinite(inv[0]) && Number.isFinite(inv[1])) {
        const lon = normalizeLon(inv[0]);
        const lat = Math.max(-90, Math.min(90, inv[1]));
        setCursorCoords({ lat, lon });
      } else {
        setCursorCoords(null);
      }
    }

    if (!isDragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.clientX;
    const dy = e.clientY - dragStartRef.current.clientY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      dragStartRef.current.moved = true;
    }

    if (projectionType === 'orthographic') {
      const sensitivity = 0.35 / zoom;
      const nextLon = dragStartRef.current.rotLon + dx * sensitivity;
      const nextLat = Math.max(-85, Math.min(85, dragStartRef.current.rotLat - dy * sensitivity));
      setGlobeRotation([nextLon, nextLat, 0]);
    } else {
      const svg = svgRef.current;
      const ratio = svg ? MAP_WIDTH / Math.max(1, svg.getBoundingClientRect().width) : 1;
      setPan({
        x: Math.max(-600 * zoom, Math.min(600 * zoom, dragStartRef.current.panX + dx * ratio)),
        y: Math.max(-350 * zoom, Math.min(350 * zoom, dragStartRef.current.panY + dy * ratio)),
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const start = dragStartRef.current;
    setIsDragging(false);
    dragStartRef.current = null;

    if (!start || start.moved) return;
    if ((e.target as HTMLElement).closest('[data-city-marker]')) return;

    const svgPt = clientToSvgPoint(e.clientX, e.clientY);
    if (!svgPt || !projection.invert) return;
    const inv = projection.invert([svgPt.x, svgPt.y]);
    if (!inv || !Number.isFinite(inv[0]) || !Number.isFinite(inv[1])) return;

    const lon = normalizeLon(inv[0]);
    const lat = Math.max(-89.9, Math.min(89.9, inv[1]));
    onSelectCoordinate(lat, lon, hoveredCountry ?? undefined);
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    setZoom((z) => Math.max(0.85, Math.min(5, Number((z * factor).toFixed(2)))));
  };

  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setGlobeRotation([-15, -20, 0]);
  };

  const focusInspectedOnGlobe = () => {
    const targetLon = inspected.kind === 'city' ? inspected.city.lon : inspected.lon;
    const targetLat = inspected.kind === 'city' ? inspected.city.lat : inspected.lat;
    if (projectionType === 'orthographic') {
      setGlobeRotation([-targetLon, -targetLat, 0]);
    } else {
      const projected = projection([targetLon, targetLat]);
      if (projected) {
        setPan((prev) => ({
          x: prev.x + (MAP_WIDTH / 2 - projected[0]),
          y: prev.y + (MAP_HEIGHT / 2 - projected[1]),
        }));
      }
    }
  };

  const cursorSolar = useMemo(() => {
    if (!cursorCoords) return null;
    return getSolarMetrics(cursorCoords.lat, cursorCoords.lon, currentTime);
  }, [cursorCoords, currentTime]);

  const subsolarProj = projection([subsolar.lon, subsolar.lat]);
  const antisolarProj = projection([antisolar.lon, antisolar.lat]);

  const inspectedLat = inspected.kind === 'city' ? inspected.city.lat : inspected.lat;
  const inspectedLon = inspected.kind === 'city' ? inspected.city.lon : inspected.lon;
  const inspectedProj = projection([inspectedLon, inspectedLat]);

  const isPointVisible = (lon: number, lat: number) => {
    if (projectionType !== 'orthographic') return true;
    const rotLon = -globeRotation[0];
    const rotLat = -globeRotation[1];
    const d2r = Math.PI / 180;
    const cosDist =
      Math.sin(rotLat * d2r) * Math.sin(lat * d2r) +
      Math.cos(rotLat * d2r) * Math.cos(lat * d2r) * Math.cos((lon - rotLon) * d2r);
    return cosDist > 0.02;
  };

  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);

  // Calibrated cartographic palette for light & dark themes
  const palette = isDark
    ? {
        oceanFlat: '#0A101D',
        sphereStroke: '#1E293B',
        landFill: '#162032',
        landHover: '#23324A',
        landStroke: '#26354C',
        landHoverStroke: '#64748B',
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
        shadow1: 'rgba(4, 7, 15, 0.22)',
        shadow2: 'rgba(3, 6, 13, 0.22)',
        shadow3: 'rgba(2, 4, 10, 0.22)',
        shadow4: 'rgba(1, 3, 8, 0.28)',
        terminatorStroke: 'rgba(245, 158, 11, 0.72)',
        labelColor: '#CBD5E1',
        labelSelected: '#ECFEFF',
        labelHalo: '#07090E',
        markerSelected: '#22D3EE',
        markerDay: '#FBBF24',
        markerNight: '#94A3B8',
      }
    : {
        oceanFlat: '#DCE8F5',
        sphereStroke: '#94A3B8',
        landFill: '#F8FAFC',
        landHover: '#E2E8F0',
        landStroke: '#CBD5E1',
        landHoverStroke: '#64748B',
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
              onClick={() => setZoom((z) => Math.max(0.85, Number((z / 1.25).toFixed(2))))}
              aria-label="Zoom out"
              className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded hover:bg-white dark:hover:bg-slate-800/80 transition-colors"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400 min-w-[42px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(5, Number((z * 1.25).toFixed(2))))}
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

      {/* Main SVG Cartographic Stage */}
      <div className="relative flex-1 min-h-[380px] flex items-center justify-center overflow-hidden">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
          className={`w-full h-full max-h-full ${
            isDragging ? 'cursor-grabbing' : 'cursor-crosshair'
          }`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            setIsDragging(false);
            setCursorCoords(null);
            setHoveredCountry(null);
          }}
          onWheel={handleWheel}
        >
          <defs>
            <clipPath id="earth-sphere-clip">
              <path d={pathGenerator(sphereGeo) || undefined} />
            </clipPath>
            <radialGradient id="ocean-globe-grad-dark" cx="42%" cy="38%" r="65%">
              <stop offset="0%" stopColor="#101B2E" />
              <stop offset="70%" stopColor="#0A111F" />
              <stop offset="100%" stopColor="#060911" />
            </radialGradient>
            <radialGradient id="ocean-globe-grad-light" cx="42%" cy="38%" r="65%">
              <stop offset="0%" stopColor="#E6F0FA" />
              <stop offset="70%" stopColor="#CFE0F2" />
              <stop offset="100%" stopColor="#B8CEE5" />
            </radialGradient>
          </defs>

          {/* Earth Ocean Sphere Backdrop */}
          <path
            d={pathGenerator(sphereGeo) || undefined}
            fill={
              projectionType === 'orthographic'
                ? isDark
                  ? 'url(#ocean-globe-grad-dark)'
                  : 'url(#ocean-globe-grad-light)'
                : palette.oceanFlat
            }
            stroke={palette.sphereStroke}
            strokeWidth={1.25}
          />

          <g clipPath="url(#earth-sphere-clip)">
            {/* Time Zone Meridian Bands */}
            {layers.timeZones &&
              timeZonePolygons.map((band) => {
                const isEven = Math.abs(band.offset) % 2 === 0;
                const isActiveBand = band.offset === activeOffsetBand;
                return (
                  <path
                    key={band.offset}
                    d={pathGenerator(band.geometry) || undefined}
                    fill={
                      isActiveBand
                        ? palette.tzActive
                        : isEven
                          ? palette.tzEven
                          : 'transparent'
                    }
                    stroke={isActiveBand ? palette.tzActiveStroke : palette.tzStroke}
                    strokeWidth={isActiveBand ? 0.9 : 0.45}
                  />
                );
              })}

            {/* Graticule Lines */}
            {layers.graticule && (
              <>
                <path
                  d={pathGenerator(graticuleGeo) || undefined}
                  fill="none"
                  stroke={palette.graticule}
                  strokeWidth={0.5}
                />
                <path
                  d={pathGenerator(specialParallels.equator) || undefined}
                  fill="none"
                  stroke={palette.equator}
                  strokeWidth={0.75}
                />
                <path
                  d={pathGenerator(specialParallels.tropicNorth) || undefined}
                  fill="none"
                  stroke={palette.tropics}
                  strokeWidth={0.6}
                  strokeDasharray="3 4"
                />
                <path
                  d={pathGenerator(specialParallels.tropicSouth) || undefined}
                  fill="none"
                  stroke={palette.tropics}
                  strokeWidth={0.6}
                  strokeDasharray="3 4"
                />
                <path
                  d={pathGenerator(specialParallels.arctic) || undefined}
                  fill="none"
                  stroke={palette.polar}
                  strokeWidth={0.6}
                  strokeDasharray="2 4"
                />
                <path
                  d={pathGenerator(specialParallels.antarctic) || undefined}
                  fill="none"
                  stroke={palette.polar}
                  strokeWidth={0.6}
                  strokeDasharray="2 4"
                />
              </>
            )}

            {/* Countries Vector Polygons */}
            <g>
              {countries.features.map((feat, idx) => {
                const name = feat.properties?.name || `Region ${idx}`;
                const isHovered = hoveredCountry === name;
                return (
                  <path
                    key={feat.id ?? `${name}-${idx}`}
                    d={pathGenerator(feat) || undefined}
                    fill={isHovered ? palette.landHover : palette.landFill}
                    stroke={isHovered ? palette.landHoverStroke : palette.landStroke}
                    strokeWidth={isHovered ? 0.9 : 0.55}
                    onMouseEnter={() => setHoveredCountry(name)}
                    onMouseLeave={() => setHoveredCountry((prev) => (prev === name ? null : prev))}
                  />
                );
              })}
            </g>

            {/* Solar Terminator & Multi-Stage Twilight Shadow */}
            {terminatorLayers && (
              <g pointerEvents="none">
                <path
                  d={pathGenerator(terminatorLayers.horizon) || undefined}
                  fill={palette.shadow1}
                  stroke={palette.terminatorStroke}
                  strokeWidth={1.35}
                />
                <path d={pathGenerator(terminatorLayers.civil) || undefined} fill={palette.shadow2} />
                <path d={pathGenerator(terminatorLayers.nautical) || undefined} fill={palette.shadow3} />
                <path d={pathGenerator(terminatorLayers.astro) || undefined} fill={palette.shadow4} />
              </g>
            )}

            {/* Time Zone Offset Labels */}
            {layers.timeZones &&
              projectionType !== 'orthographic' &&
              TIME_ZONE_BANDS.map((band) => {
                const pt = projection([band.centerLon, 78]);
                if (!pt) return null;
                const isActiveBand = band.offset === activeOffsetBand;
                return (
                  <text
                    key={`lbl-${band.offset}`}
                    x={pt[0]}
                    y={Math.max(16, pt[1])}
                    textAnchor="middle"
                    className="font-mono tabular-nums pointer-events-none"
                    fontSize={9}
                    fill={isActiveBand ? palette.tzLabelActive : palette.tzLabel}
                    fontWeight={isActiveBand ? 600 : 400}
                  >
                    {band.label}
                  </text>
                );
              })}

            {/* Subsolar Point (Zenith Sun) */}
            {layers.terminator && subsolarProj && isPointVisible(subsolar.lon, subsolar.lat) && (
              <g
                transform={`translate(${subsolarProj[0]}, ${subsolarProj[1]})`}
                pointerEvents="none"
              >
                <circle
                  r={11}
                  fill={isDark ? 'rgba(245, 158, 11, 0.14)' : 'rgba(217, 119, 6, 0.16)'}
                  stroke={isDark ? 'rgba(245, 158, 11, 0.45)' : 'rgba(217, 119, 6, 0.6)'}
                  strokeWidth={1}
                />
                <circle r={4} fill={isDark ? '#FBBF24' : '#D97706'} />
                <text
                  x={14}
                  y={3}
                  fontSize={9.5}
                  fill={isDark ? '#FCD34D' : '#92400E'}
                  stroke={palette.labelHalo}
                  strokeWidth={2.5}
                  paintOrder="stroke"
                  className="font-mono"
                >
                  Solar Zenith
                </text>
              </g>
            )}

            {/* Antisolar Point (Solar Midnight) */}
            {layers.terminator && antisolarProj && isPointVisible(antisolar.lon, antisolar.lat) && (
              <g
                transform={`translate(${antisolarProj[0]}, ${antisolarProj[1]})`}
                pointerEvents="none"
              >
                <circle
                  r={6}
                  fill="none"
                  stroke={isDark ? 'rgba(148, 163, 184, 0.45)' : 'rgba(71, 85, 105, 0.5)'}
                  strokeWidth={1}
                  strokeDasharray="2 2"
                />
                <circle r={2} fill={isDark ? '#94A3B8' : '#475569'} />
              </g>
            )}

            {/* City Markers */}
            {layers.cities &&
              WORLD_CITIES.map((city) => {
                if (!isPointVisible(city.lon, city.lat)) return null;
                const pt = projection([city.lon, city.lat]);
                if (!pt) return null;

                const isSelected = inspected.kind === 'city' && inspected.city.id === city.id;
                const isPinned = pinnedSet.has(city.id);
                const solar = getSolarMetrics(city.lat, city.lon, currentTime);
                const isDay = solar.phase === 'Daylight';
                const showLabel = isSelected || isPinned || (city.isMajor && zoom >= 1);

                return (
                  <g
                    key={city.id}
                    data-city-marker="true"
                    transform={`translate(${pt[0]}, ${pt[1]})`}
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectCity(city);
                    }}
                    onMouseEnter={() => setHoveredCity(city)}
                    onMouseLeave={() => setHoveredCity((prev) => (prev?.id === city.id ? null : prev))}
                  >
                    <circle r={8} fill="transparent" />

                    {isSelected && (
                      <circle
                        r={8}
                        fill={isDark ? 'rgba(6, 182, 212, 0.18)' : 'rgba(8, 145, 178, 0.18)'}
                        stroke={palette.markerSelected}
                        strokeWidth={1.3}
                      />
                    )}
                    {isPinned && !isSelected && (
                      <circle
                        r={6}
                        fill="none"
                        stroke={isDark ? 'rgba(245, 158, 11, 0.65)' : 'rgba(217, 119, 6, 0.7)'}
                        strokeWidth={1}
                      />
                    )}

                    <circle
                      r={isSelected ? 3.8 : city.isMajor ? 2.7 : 2.1}
                      fill={
                        isSelected
                          ? palette.markerSelected
                          : isDay
                            ? palette.markerDay
                            : palette.markerNight
                      }
                      stroke={palette.labelHalo}
                      strokeWidth={0.9}
                    />

                    {showLabel && (
                      <text
                        x={6}
                        y={3}
                        fontSize={isSelected ? 10.5 : 9}
                        fontWeight={isSelected ? 600 : 500}
                        fill={isSelected ? palette.labelSelected : palette.labelColor}
                        stroke={palette.labelHalo}
                        strokeWidth={2.6}
                        paintOrder="stroke"
                        className="pointer-events-none"
                      >
                        {city.name}
                      </text>
                    )}
                  </g>
                );
              })}

            {/* Custom Coordinate Probe Pin */}
            {inspected.kind === 'coordinate' &&
              inspectedProj &&
              isPointVisible(inspected.lon, inspected.lat) && (
                <g
                  transform={`translate(${inspectedProj[0]}, ${inspectedProj[1]})`}
                  pointerEvents="none"
                >
                  <circle
                    r={9}
                    fill={isDark ? 'rgba(6, 182, 212, 0.16)' : 'rgba(8, 145, 178, 0.16)'}
                    stroke={palette.markerSelected}
                    strokeWidth={1.3}
                  />
                  <line x1={-12} y1={0} x2={-4} y2={0} stroke={palette.markerSelected} strokeWidth={1.1} />
                  <line x1={4} y1={0} x2={12} y2={0} stroke={palette.markerSelected} strokeWidth={1.1} />
                  <line x1={0} y1={-12} x2={0} y2={-4} stroke={palette.markerSelected} strokeWidth={1.1} />
                  <line x1={0} y1={4} x2={0} y2={12} stroke={palette.markerSelected} strokeWidth={1.1} />
                  <circle r={2.5} fill={palette.markerSelected} />
                </g>
              )}
          </g>
        </svg>

        {/* Floating City Hover Tooltip */}
        {hoveredCity && (
          <div className="pointer-events-none absolute top-3 left-4 bg-white/95 dark:bg-[#0B0F18]/95 border border-slate-300 dark:border-slate-700/80 rounded-md px-3 py-2 text-xs shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between gap-4">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {hoveredCity.name}, {hoveredCity.country}
              </span>
              <span className="font-mono tabular-nums text-amber-700 dark:text-amber-300 font-semibold">
                {formatLocalTime(currentTime, hoveredCity.timeZone, use24Hour, false)}
              </span>
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400 font-mono mt-0.5">
              {hoveredCity.timeZone} · {formatCoords(hoveredCity.lat, hoveredCity.lon)}
            </div>
          </div>
        )}

        {/* Bottom-Left Live Crosshair Telemetry HUD */}
        <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-x-4 gap-y-1 bg-white/92 dark:bg-[#0B0F18]/90 border border-slate-300 dark:border-slate-800 rounded-md px-3 py-1.5 text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-300">
          {cursorCoords ? (
            <>
              <span>{formatCoords(cursorCoords.lat, cursorCoords.lon)}</span>
              <span className="text-slate-300 dark:text-slate-600">|</span>
              <span>
                Band{' '}
                {Math.round(cursorCoords.lon / 15) === 0
                  ? 'UTC'
                  : Math.round(cursorCoords.lon / 15) > 0
                    ? `UTC+${Math.round(cursorCoords.lon / 15)}`
                    : `UTC${Math.round(cursorCoords.lon / 15)}`}
              </span>
              {cursorSolar && (
                <>
                  <span className="text-slate-300 dark:text-slate-600">|</span>
                  <span>
                    Solar Alt {cursorSolar.elevationDeg.toFixed(1)}° ({cursorSolar.phase})
                  </span>
                </>
              )}
              {hoveredCountry && (
                <>
                  <span className="text-slate-300 dark:text-slate-600">|</span>
                  <span className="font-sans text-slate-900 dark:text-slate-200">{hoveredCountry}</span>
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
};
