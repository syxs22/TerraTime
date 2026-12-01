import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLD_CITIES, type WorldCity } from '../data/cities';
import {
  buildPlannerGrid,
  classifyHourBand,
  formatDayDeltaTag,
  formatMeetingInviteText,
  getDayDelta,
  zonedWallTimeToUtc,
} from './planner';

function getCity(id: string): WorldCity {
  const found = WORLD_CITIES.find((c) => c.id === id);
  if (!found) {
    throw new Error(`Expected city ${id} to exist`);
  }
  return found;
}

test('classifyHourBand categorizes work, shoulder, and night hours accurately', () => {
  assert.equal(classifyHourBand(9, 0), 'work');
  assert.equal(classifyHourBand(17, 30), 'work');
  assert.equal(classifyHourBand(18, 0), 'shoulder');
  assert.equal(classifyHourBand(7, 0), 'shoulder');
  assert.equal(classifyHourBand(22, 0), 'night');
  assert.equal(classifyHourBand(3, 15), 'night');
});

test('zonedWallTimeToUtc maps winter New York wall clock to exact UTC instant', () => {
  const utc = zonedWallTimeToUtc(2026, 12, 1, 9, 0, 'America/New_York');
  assert.equal(utc.toISOString(), '2026-12-01T14:00:00.000Z');
});

test('getDayDelta detects date boundary crossings for Tokyo and Sydney vs New York', () => {
  // 2026-12-01 20:00 in New York -> 2026-12-02 01:00 UTC -> 2026-12-02 10:00 in Tokyo (+1d)
  const instant = zonedWallTimeToUtc(2026, 12, 1, 20, 0, 'America/New_York');
  assert.equal(getDayDelta(instant, 'Asia/Tokyo', 'America/New_York'), 1);
  assert.equal(formatDayDeltaTag(1), '+1d');
  assert.equal(formatDayDeltaTag(0), null);
  assert.equal(formatDayDeltaTag(-1), '-1d');
});

test('buildPlannerGrid builds 24 columns and highlights ideal overlap between New York and London', () => {
  const cities = [getCity('new-york'), getCity('london')];
  const sampleDate = new Date('2026-12-01T14:00:00.000Z');
  const grid = buildPlannerGrid(cities, 'America/New_York', sampleDate, 0);

  assert.equal(grid.columns.length, 24);
  assert.equal(grid.activeColumnIndex, 9); // 14:00 UTC is 09:00 in NY (EST)

  // NY 09:00..12:00 corresponds to London 14:00..17:00 -> both within 09:00..18:00 work hours!
  assert.equal(grid.columns[9].quality, 'ideal');
  assert.equal(grid.columns[12].quality, 'ideal');
  assert.equal(grid.columns[13].quality, 'workable'); // London is 18:00 (shoulder)

  assert.ok(grid.bestWindows.length >= 1);
  assert.equal(grid.bestWindows[0].quality, 'ideal');
  assert.equal(grid.bestWindows[0].startHourIndex, 9);
  assert.equal(grid.bestWindows[0].endHourIndex, 12);
});

test('buildPlannerGrid formats half-hour time zones like Mumbai cleanly', () => {
  const cities = [getCity('london'), getCity('mumbai')];
  const sampleDate = new Date('2026-12-01T10:00:00.000Z');
  const grid = buildPlannerGrid(cities, 'Europe/London', sampleDate, 0);

  const mumbaiCellAt10Utc = grid.columns[10].cells[1];
  assert.equal(mumbaiCellAt10Utc.hour, 15);
  assert.equal(mumbaiCellAt10Utc.minute, 30);
  assert.equal(mumbaiCellAt10Utc.shortLabel, '15:30');
});

test('formatMeetingInviteText produces readable multi-city schedule', () => {
  const cities = [getCity('new-york'), getCity('london'), getCity('tokyo')];
  const start = new Date('2026-12-01T14:00:00.000Z');
  const text = formatMeetingInviteText(cities, start, 60, 'America/New_York', true);

  assert.match(text, /Meeting Time · Tue, Dec 1, 2026 \(60 min\)/);
  assert.match(text, /UTC: 14:00 - 15:00/);
  assert.match(text, /- New York \(UTC-05:00\): 09:00 - 10:00/);
  assert.match(text, /- London \(UTC\+00:00\): 14:00 - 15:00/);
  assert.match(text, /- Tokyo \(UTC\+09:00\): 23:00 - 00:00 \(\+1d end\)/);
});

test('buildPlannerGrid formats 12H labels cleanly when use24Hour is false', () => {
  const cities = [getCity('new-york'), getCity('mumbai')];
  const sampleDate = new Date('2026-12-01T14:00:00.000Z');
  const grid = buildPlannerGrid(cities, 'America/New_York', sampleDate, 0, undefined, false);

  assert.equal(grid.columns[0].cells[0].shortLabel, '12a');
  assert.equal(grid.columns[9].cells[0].shortLabel, '9a');
  assert.equal(grid.columns[9].cells[1].shortLabel, '7:30p');
});
