import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { Compass, Globe2, Map as MapIcon, Minus, Pause, Play, Plus, RotateCcw, Sun } from 'lucide-react';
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
import {
  buildCountryHitIndex,
  computeOrbitalTicks,
  computeStageFitTransform,
  computeSunLightDirection,
  findCountryAtPoint,
  generateStarfield,
  quantizeSolarBucketMs,
  selectVisibleCityLabels,
  type IndexedCountryFeature,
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

export const WorldMap: React.FC<WorldMapProps> = React.memo(({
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
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
  });

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [globeRotation, setGlobeRotation] = useState<[number, number, number]>([-15, -20, 0]);
  const [autoRotate, setAutoRotate] = useState(false);

  const [hoveredCountry, setHoveredCountry] = useState<IndexedCountryFeature<CountryProperties> | null>(null);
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

  const [countries50m, setCountries50m] = useState<FeatureCollection<Geometry, CountryProperties> | null>(null);
  const pointerRafRef = useRef<number | null>(null);
  const pendingPointerRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const hoveredCountryKeyRef = useRef<string | null>(null);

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
      }
    };
  }, []);

  const countries50mIndex = useMemo(
    () => (countries50m ? buildCountryHitIndex(countries50m.features) : null),
    [countries50m]
  );

  const activeCountries = countries50m ?? COUNTRIES_110M;
  const activeCountryIndex = countries50mIndex ?? COUNTRIES_110M_INDEX;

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

  useEffect(() => {
    if (projectionType !== 'orthographic' || !autoRotate || isDragging) return;
    let last = performance.now();
    let rafId = 0;
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setGlobeRotation(([lon, lat, roll]) => [lon + dt * 7.5, lat, roll]);
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [projectionType, autoRotate, isDragging]);

  // Quantize heavy global terminator & city solar phase updates to 15-second buckets
  const solarBucketMs = quantizeSolarBucketMs(currentTime.getTime(), 15000);
  const solarBucketDate = useMemo(() => new Date(solarBucketMs), [solarBucketMs]);

  const subsolar = useMemo(() => getSubsolarPoint(solarBucketDate), [solarBucketDate]);
  const antisolar = useMemo(() => getAntisolarPoint(subsolar), [subsolar]);
  const isGlobe = projectionType === 'orthographic';
  const globeRadius = 265 * zoom;

  const cityIsDayMap = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const city of WORLD_CITIES) {
      map.set(city.id, getSolarMetrics(city.lat, city.lon, solarBucketDate).phase === 'Daylight');
    }
    return map;
  }, [solarBucketDate]);

  const sunLight = useMemo(
    () => computeSunLightDirection(subsolar, globeRotation),
    [subsolar, globeRotation]
  );

  const starfield = useMemo(
    () => generateStarfield(150, Math.max(1, Math.round(stageSize.width)), Math.max(1, Math.round(stageSize.height))),
    [stageSize.width, stageSize.height]
  );

  const orbitalTicks = useMemo(() => {
    if (!isGlobe || globeRadius > 296) return [];
    return computeOrbitalTicks(MAP_WIDTH / 2, MAP_HEIGHT / 2, globeRadius + 13, 15);
  }, [isGlobe, globeRadius]);

  const terminatorLayers = useMemo(() => {
    if (!layers.terminator) return null;
    const center: [number, number] = [antisolar.lon, antisolar.lat];
    return {
      horizon: geoCircle().center(center).radius(90).precision(4)(),
      civil: geoCircle().center(center).radius(84).precision(4)(),
      nautical: geoCircle().center(center).radius(78).precision(4)(),
      astro: geoCircle().center(center).radius(72).precision(4)(),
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

  // Calibrated cartographic palette for light & dark themes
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

  // HiDPI HTML5 Canvas base map renderer: renders 50m coastlines, volumetric 3D globe shading,
  // Rayleigh atmosphere limb glow, starfield, and solar twilight without heavy SVG polygon DOM nodes.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(1, Math.round(stageSize.width));
    const ch = Math.max(1, Math.round(stageSize.height));
    const targetW = Math.round(cw * dpr);
    const targetH = Math.round(ch * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    // 1. Full-stage deep-space / celestial backdrop
    if (isGlobe) {
      const bgGrad = ctx.createRadialGradient(
        cw * 0.5,
        ch * 0.5,
        Math.min(cw, ch) * 0.08,
        cw * 0.5,
        ch * 0.5,
        Math.max(cw, ch) * 0.72
      );
      if (isDark) {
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

      if (isDark) {
        for (let i = 0; i < starfield.length; i++) {
          const s = starfield[i];
          ctx.globalAlpha = s.opacity;
          ctx.fillStyle = s.color;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    } else {
      ctx.fillStyle = palette.stageBg;
      ctx.fillRect(0, 0, cw, ch);
    }

    // 2. Transform into exact 1200x640 SVG preserveAspectRatio="xMidYMid meet" space
    const fit = computeStageFitTransform(cw, ch, MAP_WIDTH, MAP_HEIGHT);
    ctx.save();
    ctx.translate(fit.offsetX, fit.offsetY);
    ctx.scale(fit.scale, fit.scale);

    const canvasPath = geoPath(projection, ctx);
    const cx = MAP_WIDTH / 2;
    const cy = MAP_HEIGHT / 2;

    // 3. 3D Globe Outer Atmosphere Glow & Precision Orbital Azimuth Ring
    if (isGlobe) {
      const haloOuter = globeRadius * 1.15;
      const haloGrad = ctx.createRadialGradient(cx, cy, globeRadius * 0.9, cx, cy, haloOuter);
      if (isDark) {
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

      // Sun-directional atmospheric crescent glow on the lit hemisphere limb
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
        const alpha = (isDark ? 0.2 : 0.14) * sunLight.frontLitFactor;
        limbGrad.addColorStop(0, `rgba(125, 211, 252, ${alpha.toFixed(3)})`);
        limbGrad.addColorStop(1, 'rgba(125, 211, 252, 0)');
        ctx.fillStyle = limbGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, globeRadius * 1.12, 0, Math.PI * 2);
        ctx.fill();
      }

      if (orbitalTicks.length > 0) {
        ctx.save();
        ctx.globalAlpha = isDark ? 0.55 : 0.45;
        ctx.beginPath();
        ctx.arc(cx, cy, globeRadius + 13, 0, Math.PI * 2);
        ctx.strokeStyle = isDark ? '#334155' : '#94A3B8';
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
            ? isDark
              ? '#38BDF8'
              : '#0284C7'
            : isDark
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
    canvasPath(sphereGeo);
    if (isGlobe) {
      const fx = cx + ((sunLight.fxPercent - 50) / 50) * globeRadius;
      const fy = cy + ((sunLight.fyPercent - 50) / 50) * globeRadius;
      const oceanGrad = ctx.createRadialGradient(fx, fy, globeRadius * 0.04, cx, cy, globeRadius * 1.08);
      if (isDark) {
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
      ctx.fillStyle = palette.oceanFlat;
    }
    ctx.fill();

    // 5. Clip Interior Layers to Sphere Boundary
    ctx.save();
    ctx.beginPath();
    canvasPath(sphereGeo);
    ctx.clip();

    // 5a. Time Zone Meridian Bands
    if (layers.timeZones && timeZonePolygons.length > 0) {
      for (let i = 0; i < timeZonePolygons.length; i++) {
        const band = timeZonePolygons[i];
        const isEven = Math.abs(band.offset) % 2 === 0;
        const isActiveBand = band.offset === activeOffsetBand;
        ctx.beginPath();
        canvasPath(band.geometry);
        if (isActiveBand) {
          ctx.fillStyle = palette.tzActive;
          ctx.fill();
        } else if (isEven) {
          ctx.fillStyle = palette.tzEven;
          ctx.fill();
        }
        ctx.strokeStyle = isActiveBand ? palette.tzActiveStroke : palette.tzStroke;
        ctx.lineWidth = isActiveBand ? 0.9 : 0.45;
        ctx.stroke();
      }
    }

    // 5b. Graticule & Reference Parallels
    if (layers.graticule) {
      ctx.beginPath();
      canvasPath(graticuleGeo);
      ctx.strokeStyle = palette.graticule;
      ctx.lineWidth = 0.5;
      ctx.stroke();

      ctx.beginPath();
      canvasPath(specialParallels.equator);
      ctx.strokeStyle = palette.equator;
      ctx.lineWidth = 0.85;
      ctx.stroke();

      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      canvasPath(specialParallels.tropicNorth);
      canvasPath(specialParallels.tropicSouth);
      ctx.strokeStyle = palette.tropics;
      ctx.lineWidth = 0.6;
      ctx.stroke();

      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      canvasPath(specialParallels.arctic);
      canvasPath(specialParallels.antarctic);
      ctx.strokeStyle = palette.polar;
      ctx.lineWidth = 0.6;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 5c. Country Polygons (50m resolution batched in a single Canvas 2D path)
    ctx.beginPath();
    canvasPath(activeCountries);
    if (isGlobe) {
      // Subtle continental shelf shadow rim on 3D Globe
      ctx.strokeStyle = isDark ? 'rgba(2, 6, 23, 0.55)' : 'rgba(15, 23, 42, 0.14)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.fillStyle = palette.landFill;
    ctx.fill();

    ctx.strokeStyle = palette.landStroke;
    ctx.lineWidth = 0.65;
    ctx.stroke();

    // Hovered Country Highlight
    if (hoveredCountry) {
      ctx.beginPath();
      canvasPath(hoveredCountry.feature as Feature<Geometry>);
      ctx.fillStyle = palette.landHover;
      ctx.fill();
      ctx.strokeStyle = palette.landHoverStroke;
      ctx.lineWidth = 1.15;
      ctx.stroke();
    }

    // 5d. Multi-Stage Solar Terminator & Twilight Glow
    if (terminatorLayers) {
      ctx.beginPath();
      canvasPath(terminatorLayers.horizon);
      ctx.fillStyle = palette.shadow1;
      ctx.fill();

      ctx.beginPath();
      canvasPath(terminatorLayers.civil);
      ctx.fillStyle = palette.shadow2;
      ctx.fill();

      ctx.beginPath();
      canvasPath(terminatorLayers.nautical);
      ctx.fillStyle = palette.shadow3;
      ctx.fill();

      ctx.beginPath();
      canvasPath(terminatorLayers.astro);
      ctx.fillStyle = palette.shadow4;
      ctx.fill();

      // Atmospheric golden-amber scattering along the solar terminator horizon
      ctx.beginPath();
      canvasPath(terminatorLayers.horizon);
      if (isGlobe) {
        ctx.strokeStyle = isDark ? 'rgba(251, 191, 36, 0.26)' : 'rgba(217, 119, 6, 0.22)';
        ctx.lineWidth = 5.5;
        ctx.stroke();
      }
      ctx.strokeStyle = palette.terminatorStroke;
      ctx.lineWidth = 1.35;
      ctx.stroke();
    }

    // 5e. Volumetric 3D Spherical Shading & Inner Fresnel Atmospheric Rim
    if (isGlobe) {
      const fx = cx + ((sunLight.fxPercent - 50) / 50) * globeRadius;
      const fy = cy + ((sunLight.fyPercent - 50) / 50) * globeRadius;
      const shadeGrad = ctx.createRadialGradient(fx, fy, globeRadius * 0.04, cx, cy, globeRadius);
      if (isDark) {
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
    canvasPath(sphereGeo);
    ctx.strokeStyle = isGlobe
      ? isDark
        ? 'rgba(56, 189, 248, 0.50)'
        : 'rgba(2, 132, 199, 0.48)'
      : palette.sphereStroke;
    ctx.lineWidth = isGlobe ? 1.5 : 1.25;
    ctx.stroke();

    ctx.restore(); // End 1200x640 transform
  }, [
    stageSize,
    isDark,
    isGlobe,
    globeRadius,
    projection,
    palette,
    starfield,
    sunLight,
    orbitalTicks,
    sphereGeo,
    layers.timeZones,
    layers.graticule,
    timeZonePolygons,
    activeOffsetBand,
    graticuleGeo,
    specialParallels,
    activeCountries,
    hoveredCountry,
    terminatorLayers,
  ]);

  const clientToSvgPoint = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const fit = computeStageFitTransform(rect.width, rect.height, MAP_WIDTH, MAP_HEIGHT);
    return {
      x: (clientX - rect.left - fit.offsetX) / fit.scale,
      y: (clientY - rect.top - fit.offsetY) / fit.scale,
    };
  }, []);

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
    if (!isDragging || !dragStartRef.current) {
      pendingPointerRef.current = { clientX: e.clientX, clientY: e.clientY };
      if (pointerRafRef.current === null) {
        pointerRafRef.current = window.requestAnimationFrame(() => {
          pointerRafRef.current = null;
          const pt = pendingPointerRef.current;
          if (!pt || !projection.invert) return;
          const svgPt = clientToSvgPoint(pt.clientX, pt.clientY);
          if (!svgPt) return;
          const inv = projection.invert([svgPt.x, svgPt.y]);
          if (inv && Number.isFinite(inv[0]) && Number.isFinite(inv[1])) {
            const lon = normalizeLon(inv[0]);
            const lat = Math.max(-90, Math.min(90, inv[1]));
            setCursorCoords({ lat, lon });
            const hit = findCountryAtPoint(activeCountryIndex, lon, lat);
            const nextKey = hit?.key ?? null;
            if (nextKey !== hoveredCountryKeyRef.current) {
              hoveredCountryKeyRef.current = nextKey;
              setHoveredCountry(hit);
            }
          } else {
            setCursorCoords(null);
            if (hoveredCountryKeyRef.current !== null) {
              hoveredCountryKeyRef.current = null;
              setHoveredCountry(null);
            }
          }
        });
      }
      return;
    }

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
      const rect = svg?.getBoundingClientRect();
      const fit = rect
        ? computeStageFitTransform(rect.width, rect.height, MAP_WIDTH, MAP_HEIGHT)
        : { scale: 1 };
      const invScale = 1 / Math.max(0.1, fit.scale);
      setPan({
        x: Math.max(-600 * zoom, Math.min(600 * zoom, dragStartRef.current.panX + dx * invScale)),
        y: Math.max(-350 * zoom, Math.min(350 * zoom, dragStartRef.current.panY + dy * invScale)),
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
    const hit = findCountryAtPoint(activeCountryIndex, lon, lat);
    onSelectCoordinate(lat, lon, hit?.name ?? hoveredCountry?.name);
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
    return getSolarMetrics(cursorCoords.lat, cursorCoords.lon, solarBucketDate);
  }, [cursorCoords, solarBucketDate]);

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

  const { visibleCities, visibleLabelIds } = useMemo(() => {
    if (!layers.cities) {
      return { visibleCities: [], visibleLabelIds: new Set<string>() };
    }
    const items: Array<{ city: WorldCity; pt: [number, number]; isSelected: boolean; isPinned: boolean }> = [];
    const candidates: Array<{ id: string; x: number; y: number; text: string; priority: number }> = [];
    const selectedCityId = inspected.kind === 'city' ? inspected.city.id : null;

    for (let i = 0; i < WORLD_CITIES.length; i++) {
      const city = WORLD_CITIES[i];
      if (!isPointVisible(city.lon, city.lat)) continue;
      const pt = projection([city.lon, city.lat]);
      if (!pt) continue;
      const isSelected = selectedCityId === city.id;
      const isPinned = pinnedSet.has(city.id);
      items.push({ city, pt, isSelected, isPinned });
      if (isSelected || isPinned || (city.isMajor && zoom >= 1)) {
        candidates.push({
          id: city.id,
          x: pt[0],
          y: pt[1],
          text: city.name,
          priority: isSelected ? 3 : isPinned ? 2 : 1,
        });
      }
    }

    return {
      visibleCities: items,
      visibleLabelIds: selectVisibleCityLabels(candidates),
    };
  }, [layers.cities, projectionType, globeRotation, projection, inspected, pinnedSet, zoom]);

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

      {/* Main Cartographic Stage: HiDPI Canvas base + Lightweight Interactive SVG Marker Overlay */}
      <div
        ref={stageRef}
        className="relative flex-1 min-h-[380px] flex items-center justify-center overflow-hidden"
      >
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full block"
        />

        <svg
          ref={svgRef}
          viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
          className={`relative w-full h-full max-h-full ${
            isDragging ? 'cursor-grabbing' : 'cursor-crosshair'
          }`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            setIsDragging(false);
            setCursorCoords(null);
            hoveredCountryKeyRef.current = null;
            setHoveredCountry(null);
          }}
          onWheel={handleWheel}
        >
          {/* Time Zone Offset Labels (Flat projections) */}
          {layers.timeZones &&
            projectionType !== 'orthographic' &&
            TIME_ZONE_BANDS.map((band) => {
              const pt = projection([band.centerLon, 78]);
              if (!pt) return null;
              const isActiveBand = band.offset === activeOffsetBand;
              return (
                <text
                  key={`lbl-${band.offset}`}
                  x={Math.min(MAP_WIDTH - 14, Math.max(14, pt[0]))}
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
            visibleCities.map(({ city, pt, isSelected, isPinned }) => {
              const isDay = cityIsDayMap.get(city.id) ?? true;
              const showLabel = visibleLabelIds.has(city.id);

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

                  {isGlobe && !isDay && !isSelected && (
                    <circle
                      r={4.8}
                      fill={isDark ? 'rgba(251, 191, 36, 0.24)' : 'rgba(217, 119, 6, 0.16)'}
                    />
                  )}

                  <circle
                    r={isSelected ? 3.8 : city.isMajor ? 2.7 : 2.1}
                    fill={
                      isSelected
                        ? palette.markerSelected
                        : isDay
                          ? palette.markerDay
                          : isGlobe && isDark
                            ? '#FDE68A'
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
                  <span className="font-sans text-slate-900 dark:text-slate-200">{hoveredCountry.name}</span>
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
});
WorldMap.displayName = 'WorldMap';
