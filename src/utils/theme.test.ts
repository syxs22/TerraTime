import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLD_CITIES } from '../data/cities';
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
