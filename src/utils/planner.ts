import type { WorldCity } from '../data/cities';
import {
  formatLocalTime,
  formatUtcOffset,
  getTimeZoneOffsetMinutes,
} from './astronomy';

export type AvailabilityBand = 'work' | 'shoulder' | 'night';

export type SlotQuality = 'ideal' | 'workable' | 'poor';

export interface WorkHoursConfig {
  workStartHour: number;
  workEndHour: number; // exclusive, e.g. 18 means 09:00..17:59
  awakeStartHour: number;
  awakeEndHour: number; // exclusive, e.g. 22 means 07:00..21:59
}

export const DEFAULT_WORK_HOURS: WorkHoursConfig = {
  workStartHour: 9,
  workEndHour: 18,
  awakeStartHour: 7,
  awakeEndHour: 22,
};

export interface LocalDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: string;
  monthShort: string;
  dayEpoch: number;
}

export interface CitySlotInfo {
  city: WorldCity;
  hour: number;
  minute: number;
  dayDelta: number;
  offsetMinutes: number;
  band: AvailabilityBand;
  shortLabel: string;
  dayTag: string | null;
}

export interface PlannerColumn {
  hourIndex: number;
  slotDate: Date;
  refHour: number;
  refMinute: number;
  isCurrentHour: boolean;
  quality: SlotQuality;
  workCount: number;
  nightCount: number;
  cells: CitySlotInfo[];
}

export interface OverlapWindow {
  startHourIndex: number;
  endHourIndex: number;
  quality: 'ideal' | 'workable';
  lengthHours: number;
  startDate: Date;
  endDate: Date;
}

export interface PlannerGrid {
  referenceTimeZone: string;
  referenceDateLabel: string;
  columns: PlannerColumn[];
  bestWindows: OverlapWindow[];
  activeColumnIndex: number;
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const localPartsFormatters = new Map<string, Intl.DateTimeFormat>();

function getLocalPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = localPartsFormatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    localPartsFormatters.set(timeZone, fmt);
  }
  return fmt;
}

/**
 * Extracts calendar and clock parts in a target IANA time zone.
 */
export function getLocalDateTimeParts(date: Date, timeZone: string): LocalDateTimeParts {
  const parts = getLocalPartsFormatter(timeZone).formatToParts(date);

  let year = 0;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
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
    }
  }
  if (hour === 24) hour = 0;

  const utcMs = Date.UTC(year, month - 1, day);
  const utcForDay = new Date(utcMs);
  const dayEpoch = Math.floor(utcMs / 86400000);

  return {
    year,
    month,
    day,
    hour,
    minute,
    weekday: WEEKDAY_NAMES[utcForDay.getUTCDay()],
    monthShort: MONTH_NAMES[month - 1],
    dayEpoch,
  };
}

/**
 * Computes calendar day difference (+1, 0, -1, etc.) between targetTimeZone and referenceTimeZone at a given Date.
 */
export function getDayDelta(date: Date, targetTimeZone: string, referenceTimeZone: string): number {
  const target = getLocalDateTimeParts(date, targetTimeZone);
  const ref = getLocalDateTimeParts(date, referenceTimeZone);
  return target.dayEpoch - ref.dayEpoch;
}

/**
 * Formats a day difference as "+1d", "-1d", or null when same calendar day.
 */
export function formatDayDeltaTag(dayDelta: number): string | null {
  if (dayDelta === 0) return null;
  return dayDelta > 0 ? `+${dayDelta}d` : `${dayDelta}d`;
}

/**
 * Converts a local wall-clock date/time in an IANA time zone into a UTC Date.
 */
export function zonedWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  const guessUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const offset1 = getTimeZoneOffsetMinutes(new Date(guessUtcMs), timeZone);
  const candidate1 = new Date(guessUtcMs - offset1 * 60000);
  const offset2 = getTimeZoneOffsetMinutes(candidate1, timeZone);
  return new Date(guessUtcMs - offset2 * 60000);
}

/**
 * Classifies a local hour (fractional or integer) into work, shoulder, or night.
 */
export function classifyHourBand(
  localHour: number,
  localMinute = 0,
  config: WorkHoursConfig = DEFAULT_WORK_HOURS
): AvailabilityBand {
  const decimalHour = localHour + localMinute / 60;
  if (decimalHour >= config.workStartHour && decimalHour < config.workEndHour) {
    return 'work';
  }
  if (decimalHour >= config.awakeStartHour && decimalHour < config.awakeEndHour) {
    return 'shoulder';
  }
  return 'night';
}

export function formatGridSlotLabel(hour: number, minute: number, use24Hour: boolean): string {
  if (use24Hour) {
    return minute === 0
      ? String(hour).padStart(2, '0')
      : `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  }
  const suffix = hour >= 12 ? 'p' : 'a';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return minute === 0 ? `${h12}${suffix}` : `${h12}:${String(minute).padStart(2, '0')}${suffix}`;
}

/**
 * Builds a 24-hour planning grid anchored on referenceTimeZone's local calendar date for currentTime.
 */
export function buildPlannerGrid(
  cities: WorldCity[],
  referenceTimeZone: string,
  currentTime: Date,
  minuteOffset = 0,
  config: WorkHoursConfig = DEFAULT_WORK_HOURS,
  use24Hour = true
): PlannerGrid {
  const refNow = getLocalDateTimeParts(currentTime, referenceTimeZone);
  const referenceDateLabel = `${refNow.weekday}, ${refNow.monthShort} ${refNow.day}, ${refNow.year}`;

  const columns: PlannerColumn[] = [];

  for (let h = 0; h < 24; h++) {
    const slotDate = zonedWallTimeToUtc(
      refNow.year,
      refNow.month,
      refNow.day,
      h,
      minuteOffset,
      referenceTimeZone
    );
    const refSlotParts = getLocalDateTimeParts(slotDate, referenceTimeZone);

    let workCount = 0;
    let nightCount = 0;

    const cells: CitySlotInfo[] = cities.map((city) => {
      const local = getLocalDateTimeParts(slotDate, city.timeZone);
      const dayDelta = local.dayEpoch - refSlotParts.dayEpoch;
      const offsetMinutes = getTimeZoneOffsetMinutes(slotDate, city.timeZone);
      const band = classifyHourBand(local.hour, local.minute, config);

      if (band === 'work') workCount += 1;
      if (band === 'night') nightCount += 1;

      const shortLabel = formatGridSlotLabel(local.hour, local.minute, use24Hour);

      const dayTag =
        local.hour === 0 && local.minute === 0
          ? `${local.weekday} ${local.day}`
          : formatDayDeltaTag(dayDelta);

      return {
        city,
        hour: local.hour,
        minute: local.minute,
        dayDelta,
        offsetMinutes,
        band,
        shortLabel,
        dayTag,
      };
    });

    let quality: SlotQuality = 'poor';
    if (cities.length > 0) {
      if (workCount === cities.length) quality = 'ideal';
      else if (nightCount === 0) quality = 'workable';
    }

    columns.push({
      hourIndex: h,
      slotDate,
      refHour: refSlotParts.hour,
      refMinute: refSlotParts.minute,
      isCurrentHour: h === refNow.hour,
      quality,
      workCount,
      nightCount,
      cells,
    });
  }

  const bestWindows = findBestOverlapWindows(columns, cities.length);

  return {
    referenceTimeZone,
    referenceDateLabel,
    columns,
    bestWindows,
    activeColumnIndex: refNow.hour,
  };
}

/**
 * Extracts contiguous ideal or workable meeting windows from the 24-hour columns.
 */
export function findBestOverlapWindows(
  columns: PlannerColumn[],
  cityCount: number
): OverlapWindow[] {
  if (cityCount === 0 || columns.length === 0) return [];

  const idealWindows = extractRuns(columns, 'ideal');
  if (idealWindows.length > 0) return idealWindows;

  return extractRuns(columns, 'workable');
}

function extractRuns(
  columns: PlannerColumn[],
  targetQuality: 'ideal' | 'workable'
): OverlapWindow[] {
  const runs: OverlapWindow[] = [];
  let start: number | null = null;

  for (let i = 0; i < columns.length; i++) {
    const matches =
      targetQuality === 'ideal'
        ? columns[i].quality === 'ideal'
        : columns[i].quality === 'ideal' || columns[i].quality === 'workable';

    if (matches && start === null) {
      start = i;
    } else if (!matches && start !== null) {
      const end = i - 1;
      runs.push({
        startHourIndex: start,
        endHourIndex: end,
        quality: targetQuality,
        lengthHours: end - start + 1,
        startDate: columns[start].slotDate,
        endDate: new Date(columns[end].slotDate.getTime() + 3600000),
      });
      start = null;
    }
  }

  if (start !== null) {
    const end = columns.length - 1;
    runs.push({
      startHourIndex: start,
      endHourIndex: end,
      quality: targetQuality,
      lengthHours: end - start + 1,
      startDate: columns[start].slotDate,
      endDate: new Date(columns[end].slotDate.getTime() + 3600000),
    });
  }

  return runs.sort((a, b) => b.lengthHours - a.lengthHours);
}

/**
 * Generates a clean multi-line meeting invite snippet for clipboard sharing.
 */
export function formatMeetingInviteText(
  cities: WorldCity[],
  startDate: Date,
  durationMinutes: number,
  referenceTimeZone: string,
  use24Hour: boolean
): string {
  const endDate = new Date(startDate.getTime() + durationMinutes * 60000);
  const refParts = getLocalDateTimeParts(startDate, referenceTimeZone);
  const utcStart = formatUtcTime(startDate);
  const utcEnd = formatUtcTime(endDate);

  const lines: string[] = [
    `Meeting Time · ${refParts.weekday}, ${refParts.monthShort} ${refParts.day}, ${refParts.year} (${durationMinutes} min)`,
    `UTC: ${utcStart} - ${utcEnd}`,
  ];

  for (const city of cities) {
    const startStr = formatLocalTime(startDate, city.timeZone, use24Hour, false);
    const endStr = formatLocalTime(endDate, city.timeZone, use24Hour, false);
    const offset = formatUtcOffset(getTimeZoneOffsetMinutes(startDate, city.timeZone));
    const delta = getDayDelta(startDate, city.timeZone, referenceTimeZone);
    const deltaTag = formatDayDeltaTag(delta);
    const endDelta = getDayDelta(endDate, city.timeZone, startDate ? city.timeZone : referenceTimeZone);
    const crossMidnight =
      getLocalDateTimeParts(endDate, city.timeZone).dayEpoch !==
      getLocalDateTimeParts(startDate, city.timeZone).dayEpoch;
    void endDelta;

    const suffix = deltaTag
      ? ` (${deltaTag})`
      : crossMidnight
        ? ' (+1d end)'
        : '';

    lines.push(`- ${city.name} (${offset}): ${startStr} - ${endStr}${suffix}`);
  }

  return lines.join('\n');
}

function formatUtcTime(date: Date): string {
  return `${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}`;
}
