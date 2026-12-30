// Adapted from standalone NosyGantt 0.26.0, src/time-scale.ts
import { DAY, HOUR, dayStart, wallDate } from './schedule';

export const ZOOM_LEVELS = ['Hourly', 'Daily', 'Weekly', 'Monthly', 'Quarterly', 'Yearly'] as const;
export type ZoomLevel = typeof ZOOM_LEVELS[number];

export interface TimeScale {
  level: ZoomLevel;
  rate: number;
  floor: (time: number) => number;
  next: (time: number) => number;
}

export function weekStart(time: number): number {
  return dayStart(time) - ((wallDate(time).getUTCDay() + 6) % 7) * DAY;
}

export function isoWeek(time: number): { year: number; week: number } {
  const monday = weekStart(time);
  const thursday = wallDate(monday + 3 * DAY);
  const year = thursday.getUTCFullYear();
  thursday.setUTCMonth(0, 4);
  return { year, week: 1 + (monday - weekStart(thursday.getTime() / 1000)) / (7 * DAY) };
}

function monthBoundary(time: number, months: number, advance = 0): number {
  const date = wallDate(dayStart(time));
  const month = Math.floor(date.getUTCMonth() / months) * months + advance * months;
  date.setUTCMonth(month, 1);
  return date.getTime() / 1000;
}

function fixedScale(level: ZoomLevel, period: number, width: number, floor: TimeScale['floor']): TimeScale {
  return {
    level, rate: width / period, floor,
    next: time => floor(time) + period,
  };
}

function monthScale(level: ZoomLevel, months: number, width: number): TimeScale {
  const floor = (time: number) => monthBoundary(time, months);
  return {
    level, rate: width / (months * DAY * 365.2425 / 12), floor,
    next: time => monthBoundary(time, months, 1),
  };
}

const scales: Record<ZoomLevel, TimeScale> = {
  Hourly: fixedScale('Hourly', HOUR, 44, time => Math.floor(time / HOUR) * HOUR),
  Daily: fixedScale('Daily', DAY, 44, dayStart),
  Weekly: fixedScale('Weekly', 7 * DAY, 86, weekStart),
  Monthly: monthScale('Monthly', 1, 108),
  Quarterly: monthScale('Quarterly', 3, 104),
  Yearly: monthScale('Yearly', 12, 104),
};

export const DAILY_SCALE = scales.Daily;

export function timeScale(value: unknown): TimeScale {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(scales, value)
    ? scales[value as ZoomLevel] : DAILY_SCALE;
}

export type Boundary = 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year';
interface Tick {
  time: number;
  boundary: Boundary;
  nextSlot?: number;
}

function boundaryAt(time: number): Boundary {
  if (time % DAY) return 'hour';
  const date = wallDate(time);
  if (date.getUTCDate() === 1) {
    const month = date.getUTCMonth();
    return month === 0 ? 'year' : month % 3 === 0 ? 'quarter' : 'month';
  }
  return date.getUTCDay() === 1 ? 'week' : 'day';
}

export function rulerTicks(scale: TimeScale, start: number, end: number): Tick[] {
  const ticks = new Map<number, Tick>();
  const add = (time: number, nextSlot?: number) => {
    if (time <= end) ticks.set(time, { time, boundary: boundaryAt(time), nextSlot });
  };
  for (let time = scale.floor(start); time <= end;) {
    const next = scale.next(time);
    add(time, next);
    time = next;
  }
  // Weekly cells start on Monday. Month and year boundaries can fall inside them.
  if (scale.level === 'Weekly') {
    for (let time = monthBoundary(start, 1); time <= end; time = monthBoundary(time, 1, 1)) {
      if (!ticks.has(time)) add(time);
    }
  }
  return [...ticks.values()].sort((a, b) => a.time - b.time);
}
