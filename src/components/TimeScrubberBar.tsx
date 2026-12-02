import React from 'react';
import { Calendar, Monitor, Moon, Pause, Play, RotateCcw, Sun } from 'lucide-react';
import type { ThemePreference } from '../utils/theme';

export type SimSpeed = 900 | 3600 | 21600;

interface TimeScrubberBarProps {
  themePreference: ThemePreference;
  onChangeThemePreference: (pref: ThemePreference) => void;
  currentTime: Date;
  isLive: boolean;
  isPlaying: boolean;
  simSpeed: SimSpeed;
  onTogglePlay: () => void;
  onChangeSpeed: (speed: SimSpeed) => void;
  onScrubUtcMinutes: (minutes: number) => void;
  onChangeDateStr: (dateStr: string) => void;
  onPresetSeason: (month: number, day: number) => void;
  onReturnToLive: () => void;
}

const SPEED_OPTIONS: Array<{ value: SimSpeed; label: string }> = [
  { value: 900, label: '15m/s' },
  { value: 3600, label: '1h/s' },
  { value: 21600, label: '6h/s' },
];

export const TimeScrubberBar: React.FC<TimeScrubberBarProps> = React.memo(({
  themePreference,
  onChangeThemePreference,
  currentTime,
  isLive,
  isPlaying,
  simSpeed,
  onTogglePlay,
  onChangeSpeed,
  onScrubUtcMinutes,
  onChangeDateStr,
  onPresetSeason,
  onReturnToLive,
}) => {
  const utcMinutes = currentTime.getUTCHours() * 60 + currentTime.getUTCMinutes();
  const utcTimeStr = `${String(currentTime.getUTCHours()).padStart(2, '0')}:${String(
    currentTime.getUTCMinutes()
  ).padStart(2, '0')}:${String(currentTime.getUTCSeconds()).padStart(2, '0')} UTC`;

  const isoDateStr = `${currentTime.getUTCFullYear()}-${String(
    currentTime.getUTCMonth() + 1
  ).padStart(2, '0')}-${String(currentTime.getUTCDate()).padStart(2, '0')}`;

  return (
    <footer className="bg-white dark:bg-[#0B0F18] border-t border-slate-200 dark:border-slate-800 px-4 py-2.5 space-y-2">
      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        {/* Left: Play/Pause + Speed + UTC Clock */}
        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={onTogglePlay}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              isPlaying
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300'
                : 'bg-slate-50 dark:bg-[#07090E] border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500'
            }`}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? 'Pause' : 'Simulate Day/Night'}</span>
          </button>

          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 rounded-md">
            {SPEED_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangeSpeed(opt.value)}
                className={`px-2 py-1 text-[11px] font-mono rounded transition-colors whitespace-nowrap shrink-0 ${
                  simSpeed === opt.value
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs dark:shadow-none'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="font-mono tabular-nums text-xs font-semibold text-cyan-700 dark:text-cyan-300 px-2.5 py-1 bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 rounded-md whitespace-nowrap">
            {utcTimeStr}
          </div>
        </div>

        {/* Center: 24-Hour UTC Scrubber */}
        <div className="flex-1 flex items-center gap-3 min-w-0">
          <span className="text-[11px] font-mono text-slate-500 shrink-0 hidden sm:inline">00:00</span>
          <div className="flex-1 flex flex-col">
            <input
              type="range"
              min={0}
              max={1439}
              step={1}
              value={utcMinutes}
              onChange={(e) => onScrubUtcMinutes(Number(e.target.value))}
              aria-label="Scrub UTC time across 24 hours"
              className="terra-slider w-full"
            />
          </div>
          <span className="text-[11px] font-mono text-slate-500 shrink-0 hidden sm:inline">24:00</span>
        </div>

        {/* Right: Date Picker + Astronomical Season Presets + Theme Switch + Return to Live */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-1.5 bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 rounded-md px-2.5 py-1 text-xs text-slate-700 dark:text-slate-300">
            <Calendar className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <input
              type="date"
              value={isoDateStr}
              onChange={(e) => {
                if (e.target.value) onChangeDateStr(e.target.value);
              }}
              className="bg-transparent font-mono text-xs text-slate-800 dark:text-slate-200 focus:outline-none"
            />
          </label>

          <div className="hidden xl:flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 rounded-md">
            <button
              type="button"
              onClick={() => onPresetSeason(3, 20)}
              className="px-2 py-1 text-[11px] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded transition-colors whitespace-nowrap shrink-0"
            >
              Mar Equinox
            </button>
            <button
              type="button"
              onClick={() => onPresetSeason(6, 21)}
              className="px-2 py-1 text-[11px] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded transition-colors whitespace-nowrap shrink-0"
            >
              Jun Solstice
            </button>
            <button
              type="button"
              onClick={() => onPresetSeason(9, 22)}
              className="px-2 py-1 text-[11px] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded transition-colors whitespace-nowrap shrink-0"
            >
              Sep Equinox
            </button>
            <button
              type="button"
              onClick={() => onPresetSeason(12, 21)}
              className="px-2 py-1 text-[11px] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded transition-colors whitespace-nowrap shrink-0"
            >
              Dec Solstice
            </button>
          </div>

          <div
            className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 rounded-md"
            role="group"
            aria-label="Theme preference"
          >
            <button
              type="button"
              onClick={() => onChangeThemePreference('system')}
              aria-label="Follow system theme"
              title="System theme"
              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                themePreference === 'system'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs dark:shadow-none'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>System</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeThemePreference('light')}
              aria-label="Light theme"
              title="Light theme"
              className={`p-1 rounded transition-colors ${
                themePreference === 'light'
                  ? 'bg-white dark:bg-slate-800 text-amber-600 shadow-xs dark:shadow-none'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeThemePreference('dark')}
              aria-label="Dark theme"
              title="Dark theme"
              className={`p-1 rounded transition-colors ${
                themePreference === 'dark'
                  ? 'bg-white dark:bg-slate-800 text-cyan-400 shadow-xs dark:shadow-none'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
            </button>
          </div>

          {!isLive && (
            <button
              type="button"
              onClick={onReturnToLive}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-cyan-500/15 border border-cyan-500/40 text-cyan-800 dark:text-cyan-300 hover:bg-cyan-500/25 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Live</span>
            </button>
          )}
        </div>
      </div>

      {/* Quiet Attribution Row */}
      <div className="flex items-center justify-between gap-4 pt-1.5 border-t border-slate-100 dark:border-slate-800/70 text-[11px] text-slate-500 dark:text-slate-400">
        <span>TerraTime · Real-time world clock, time zones &amp; solar terminator</span>
        <a
          href="https://github.com/syxs22"
          target="_blank"
          rel="noopener noreferrer"
          className="hover:text-slate-900 dark:hover:text-slate-100 underline underline-offset-2 transition-colors whitespace-nowrap shrink-0"
        >
          Created by syxs22 on GitHub
        </a>
      </div>
    </footer>
  );
});
TimeScrubberBar.displayName = 'TimeScrubberBar';
