import type { WorldCity } from './data/cities';

export type MapProjectionType = 'equirectangular' | 'naturalEarth' | 'orthographic';

export type ViewTab = 'map' | 'planner' | 'timezones' | 'solar' | 'directory';

export interface MapLayers {
  terminator: boolean;
  timeZones: boolean;
  cities: boolean;
  graticule: boolean;
}

export type InspectedTarget =
  | {
      kind: 'city';
      city: WorldCity;
    }
  | {
      kind: 'coordinate';
      lat: number;
      lon: number;
      label: string;
      nearestCity: WorldCity;
      estimatedOffsetMinutes: number;
    };
