export interface SubsolarPoint {
  lat: number;
  lon: number;
  declinationDeg: number;
  equationOfTimeMin: number;
}

export type DaylightPhase =
  | 'Daylight'
  | 'Civil Twilight'
  | 'Nautical Twilight'
  | 'Astronomical Twilight'
  | 'Night';

export interface SolarMetrics {
  elevationDeg: number;
  azimuthDeg: number;
  phase: DaylightPhase;
  sunriseUtc: Date | null;
  sunsetUtc: Date | null;
  solarNoonUtc: Date;
  dayLengthHours: number;
  polarState: 'normal' | 'midnight-sun' | 'polar-night';
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export function normalizeLon(lon: number): number {
  let l = ((lon + 180) % 360 + 360) % 360 - 180;
  if (l === -180) l = 180;
  return l;
}

/**
 * Computes Julian Date from a JS Date object.
 */
export function toJulianDate(date: Date): number {
  return date.getTime() / 86400000 + 2440587.5;
}

const offsetPartsFormatters = new Map<string, Intl.DateTimeFormat>();
const localTimeFormatters = new Map<string, Intl.DateTimeFormat>();
const localDateFormatters = new Map<string, Intl.DateTimeFormat>();
const UTC_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

let lastSubsolarMs = NaN;
let lastSubsolarPoint: SubsolarPoint | null = null;

/**
 * Computes the subsolar latitude (solar declination) and longitude
 * for a given UTC Date using NOAA / astronomical low-precision formulas (~0.01 deg accuracy).
 */
export function getSubsolarPoint(date: Date): SubsolarPoint {
  const ms = date.getTime();
  if (ms === lastSubsolarMs && lastSubsolarPoint !== null) {
    return lastSubsolarPoint;
  }

  const jd = toJulianDate(date);
  const n = jd - 2451545.0; // Days since J2000.0
  const T = n / 36525.0;

  // Mean longitude & mean anomaly of the Sun (degrees)
  const L0 = (280.46646 + T * (36000.76983 + 0.0003032 * T)) % 360;
  const M = (357.52911 + T * (35999.05029 - 0.0001537 * T)) % 360;
  const Mrad = M * DEG2RAD;

  // Eccentricity of Earth's orbit
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);

  // Sun's equation of center
  const C =
    (1.914602 - T * (0.004817 + 0.000014 * T)) * Math.sin(Mrad) +
    (0.019993 - 0.000101 * T) * Math.sin(2 * Mrad) +
    0.000289 * Math.sin(3 * Mrad);

  const trueLon = L0 + C;
  const omega = 125.04 - 1934.136 * T;
  const apparentLon = trueLon - 0.00569 - 0.00478 * Math.sin(omega * DEG2RAD);

  // Mean obliquity & corrected obliquity of the ecliptic
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(omega * DEG2RAD);

  const sinDec = Math.sin(eps * DEG2RAD) * Math.sin(apparentLon * DEG2RAD);
  const declinationRad = Math.asin(Math.max(-1, Math.min(1, sinDec)));
  const declinationDeg = declinationRad * RAD2DEG;

  // Equation of time (minutes)
  const y = Math.tan((eps / 2) * DEG2RAD) ** 2;
  const L0rad = L0 * DEG2RAD;
  const eotRad =
    y * Math.sin(2 * L0rad) -
    2 * e * Math.sin(Mrad) +
    4 * e * y * Math.sin(Mrad) * Math.cos(2 * L0rad) -
    0.5 * y * y * Math.sin(4 * L0rad) -
    1.25 * e * e * Math.sin(2 * Mrad);
  const equationOfTimeMin = 4 * eotRad * RAD2DEG;

  // UTC minutes from 00:00
  const utcMinutes =
    date.getUTCHours() * 60 +
    date.getUTCMinutes() +
    date.getUTCSeconds() / 60 +
    date.getUTCMilliseconds() / 60000;

  // Subsolar longitude: at 12:00 solar UTC, sun is at 0°
  const trueSolarTimeMin = utcMinutes + equationOfTimeMin;
  const lon = normalizeLon((720 - trueSolarTimeMin) / 4);

  const result: SubsolarPoint = {
    lat: declinationDeg,
    lon,
    declinationDeg,
    equationOfTimeMin,
  };
  lastSubsolarMs = ms;
  lastSubsolarPoint = result;
  return result;
}

/**
 * Returns the antisolar point (center of Earth's night hemisphere).
 */
export function getAntisolarPoint(subsolar: SubsolarPoint): { lat: number; lon: number } {
  return {
    lat: -subsolar.lat,
    lon: normalizeLon(subsolar.lon + 180),
  };
}

/**
 * Computes solar elevation, azimuth, daylight phase, and sunrise/sunset for any coordinate and UTC date.
 */
export function getSolarMetrics(
  lat: number,
  lon: number,
  date: Date,
  precomputedSubsolar?: SubsolarPoint
): SolarMetrics {
  const subsolar = precomputedSubsolar ?? getSubsolarPoint(date);
  const latRad = lat * DEG2RAD;
  const decRad = subsolar.declinationDeg * DEG2RAD;
  const hourAngleDeg = normalizeLon(lon - subsolar.lon);
  const hourAngleRad = hourAngleDeg * DEG2RAD;

  const cosZenith =
    Math.sin(latRad) * Math.sin(decRad) +
    Math.cos(latRad) * Math.cos(decRad) * Math.cos(hourAngleRad);
  const clampedCos = Math.max(-1, Math.min(1, cosZenith));
  const zenithRad = Math.acos(clampedCos);
  const elevationDeg = 90 - zenithRad * RAD2DEG;

  // Azimuth (clockwise from North)
  const sinAz = -Math.cos(decRad) * Math.sin(hourAngleRad);
  const cosAz =
    Math.cos(latRad) * Math.sin(decRad) -
    Math.sin(latRad) * Math.cos(decRad) * Math.cos(hourAngleRad);
  let azimuthDeg = Math.atan2(sinAz, cosAz) * RAD2DEG;
  azimuthDeg = ((azimuthDeg % 360) + 360) % 360;

  let phase: DaylightPhase = 'Night';
  if (elevationDeg > -0.833) phase = 'Daylight';
  else if (elevationDeg > -6) phase = 'Civil Twilight';
  else if (elevationDeg > -12) phase = 'Nautical Twilight';
  else if (elevationDeg > -18) phase = 'Astronomical Twilight';

  // Approximate sunrise, solar noon, sunset on this UTC calendar day
  const utcDayStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0);
  const solarNoonMin = 720 - 4 * lon - subsolar.equationOfTimeMin;
  const solarNoonUtc = new Date(utcDayStart + solarNoonMin * 60000);

  // Standard solar zenith for sunrise/sunset with refraction & solar radius: 90.833°
  const cosHa =
    (Math.cos(90.833 * DEG2RAD) - Math.sin(latRad) * Math.sin(decRad)) /
    (Math.cos(latRad) * Math.cos(decRad));

  if (cosHa > 1) {
    return {
      elevationDeg,
      azimuthDeg,
      phase,
      sunriseUtc: null,
      sunsetUtc: null,
      solarNoonUtc,
      dayLengthHours: 0,
      polarState: 'polar-night',
    };
  }
  if (cosHa < -1) {
    return {
      elevationDeg,
      azimuthDeg,
      phase,
      sunriseUtc: null,
      sunsetUtc: null,
      solarNoonUtc,
      dayLengthHours: 24,
      polarState: 'midnight-sun',
    };
  }

  const haDeg = Math.acos(cosHa) * RAD2DEG;
  const sunriseMin = solarNoonMin - haDeg * 4;
  const sunsetMin = solarNoonMin + haDeg * 4;

  return {
    elevationDeg,
    azimuthDeg,
    phase,
    sunriseUtc: new Date(utcDayStart + sunriseMin * 60000),
    sunsetUtc: new Date(utcDayStart + sunsetMin * 60000),
    solarNoonUtc,
    dayLengthHours: (haDeg * 8) / 60,
    polarState: 'normal',
  };
}

function getOffsetPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = offsetPartsFormatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    offsetPartsFormatters.set(timeZone, fmt);
  }
  return fmt;
}

/**
 * Returns the exact UTC offset in minutes for a given IANA timeZone at a specific Date.
 */
export function getTimeZoneOffsetMinutes(date: Date, timeZone: string): number {
  const parts = getOffsetPartsFormatter(timeZone).formatToParts(date);

  let year = 0;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    switch (p.type) {
      case 'year':
        year = Number(p.value);
        break;
      case 'month':
        month = Number(p.value);
        break;
      case 'day':
        day = Number(p.value);
        break;
      case 'hour':
        hour = Number(p.value);
        break;
      case 'minute':
        minute = Number(p.value);
        break;
      case 'second':
        second = Number(p.value);
        break;
    }
  }
  if (hour === 24) hour = 0;
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const utcSec = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUtc - utcSec) / 60000);
}

export function formatUtcOffset(offsetMinutes: number): string {
  if (offsetMinutes === 0) return 'UTC+00:00';
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  return `UTC${sign}${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function formatTimeDelta(deltaMinutes: number): string {
  if (deltaMinutes === 0) return 'Same time';
  const sign = deltaMinutes > 0 ? '+' : '-';
  const abs = Math.abs(deltaMinutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (m === 0) return `${sign}${h}h`;
  return `${sign}${h}h ${m}m`;
}

export function formatLocalTime(
  date: Date,
  timeZone: string,
  use24Hour = true,
  includeSeconds = true
): string {
  const key = `${timeZone}|${use24Hour ? 1 : 0}|${includeSeconds ? 1 : 0}`;
  let fmt = localTimeFormatters.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      ...(includeSeconds ? { second: '2-digit' } : {}),
      hour12: !use24Hour,
    });
    localTimeFormatters.set(key, fmt);
  }
  return fmt.format(date);
}

export function formatLocalDate(date: Date, timeZone: string): string {
  let fmt = localDateFormatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    localDateFormatters.set(timeZone, fmt);
  }
  return fmt.format(date);
}

/**
 * Formats a Date shifted by a fixed minute offset (useful for open-ocean / arbitrary coordinates).
 */
export function formatFixedOffsetTime(
  date: Date,
  offsetMinutes: number,
  use24Hour = true,
  includeSeconds = true
): { time: string; dateLabel: string } {
  const shifted = new Date(date.getTime() + offsetMinutes * 60000);
  const hours24 = shifted.getUTCHours();
  const mins = String(shifted.getUTCMinutes()).padStart(2, '0');
  const secs = String(shifted.getUTCSeconds()).padStart(2, '0');

  let time: string;
  if (use24Hour) {
    time = includeSeconds
      ? `${String(hours24).padStart(2, '0')}:${mins}:${secs}`
      : `${String(hours24).padStart(2, '0')}:${mins}`;
  } else {
    const suffix = hours24 >= 12 ? 'PM' : 'AM';
    const h12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
    time = includeSeconds
      ? `${String(h12).padStart(2, '0')}:${mins}:${secs} ${suffix}`
      : `${String(h12).padStart(2, '0')}:${mins} ${suffix}`;
  }

  const dateLabel = UTC_DATE_FORMATTER.format(shifted);

  return { time, dateLabel };
}

export function formatCoords(lat: number, lon: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lonDir = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}° ${latDir}, ${Math.abs(lon).toFixed(2)}° ${lonDir}`;
}
