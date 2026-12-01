import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesCityQuery, WORLD_CITIES } from '../data/cities';
import { getTimeZoneOffsetMinutes } from './astronomy';
import { parseThemePreference, resolveTheme } from './theme';

test('parseThemePreference defaults to system for missing or unknown values', () => {
  assert.equal(parseThemePreference(null), 'system');
  assert.equal(parseThemePreference(''), 'system');
  assert.equal(parseThemePreference('invalid'), 'system');
  assert.equal(parseThemePreference('system'), 'system');
  assert.equal(parseThemePreference('light'), 'light');
  assert.equal(parseThemePreference('dark'), 'dark');
});

test('resolveTheme follows system preference when set to system', () => {
  assert.equal(resolveTheme('system', true), 'dark');
  assert.equal(resolveTheme('system', false), 'light');
});

test('resolveTheme respects explicit light or dark override regardless of system setting', () => {
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('light', false), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
  assert.equal(resolveTheme('dark', true), 'dark');
});

test('WORLD_CITIES includes all 12 official Mexican IANA time zones with valid offsets', () => {
  const expectedZones = [
    'America/Tijuana',
    'America/Hermosillo',
    'America/Mazatlan',
    'America/Ciudad_Juarez',
    'America/Chihuahua',
    'America/Bahia_Banderas',
    'America/Ojinaga',
    'America/Monterrey',
    'America/Mexico_City',
    'America/Matamoros',
    'America/Merida',
    'America/Cancun',
  ];

  const mexicoZones = new Set(
    WORLD_CITIES.filter((c) => c.country === 'Mexico').map((c) => c.timeZone)
  );

  for (const tz of expectedZones) {
    assert.ok(mexicoZones.has(tz), `Missing Mexican timeZone: ${tz}`);
    const offset = getTimeZoneOffsetMinutes(new Date('2026-12-01T12:00:00Z'), tz);
    assert.ok(Number.isFinite(offset) && offset < 0, `Invalid offset for ${tz}: ${offset}`);
  }
});

test('WORLD_CITIES includes all 36 official US state and territory IANA time zones', () => {
  const expectedUsZones = [
    'Pacific/Honolulu',
    'America/Adak',
    'America/Anchorage',
    'America/Juneau',
    'America/Sitka',
    'America/Metlakatla',
    'America/Yakutat',
    'America/Nome',
    'America/Los_Angeles',
    'America/Phoenix',
    'America/Boise',
    'America/Denver',
    'America/North_Dakota/Beulah',
    'America/North_Dakota/New_Salem',
    'America/North_Dakota/Center',
    'America/Chicago',
    'America/Menominee',
    'America/Indiana/Knox',
    'America/Indiana/Tell_City',
    'America/Indiana/Vincennes',
    'America/Indiana/Petersburg',
    'America/Indiana/Winamac',
    'America/Indiana/Marengo',
    'America/Indiana/Indianapolis',
    'America/Indiana/Vevay',
    'America/Kentucky/Louisville',
    'America/Kentucky/Monticello',
    'America/Detroit',
    'America/New_York',
    'America/Puerto_Rico',
    'America/St_Thomas',
    'Pacific/Guam',
    'Pacific/Saipan',
    'Pacific/Wake',
    'Pacific/Midway',
    'Pacific/Pago_Pago',
  ];

  const usCities = WORLD_CITIES.filter((c) => c.country.startsWith('United States'));
  const usZones = new Set(usCities.map((c) => c.timeZone));

  for (const tz of expectedUsZones) {
    assert.ok(usZones.has(tz), `Missing US timeZone: ${tz}`);
    const offset = getTimeZoneOffsetMinutes(new Date('2026-12-01T12:00:00Z'), tz);
    assert.ok(Number.isFinite(offset), `Invalid offset for ${tz}: ${offset}`);
  }
});

test('matchesCityQuery matches USA/US aliases and city names', () => {
  const usCities = WORLD_CITIES.filter((c) => matchesCityQuery(c, 'USA'));
  assert.ok(usCities.length >= 36, `Expected >= 36 US matches, got ${usCities.length}`);
  assert.ok(usCities.some((c) => c.timeZone === 'America/Adak'));
  assert.ok(usCities.some((c) => c.timeZone === 'America/Puerto_Rico'));
  assert.ok(usCities.some((c) => c.timeZone === 'Pacific/Guam'));
  assert.ok(!usCities.some((c) => c.country === 'Mexico'));
});
