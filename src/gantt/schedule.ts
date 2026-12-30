// Adapted from standalone NosyGantt 0.26.0, src/schedule.ts
export interface DateRange {
  start: number;
  end: number;
}

// Only interpret validated saved fields, before placement supplies visual endpoints.
export function scheduleEvent({ start, end, warning }: { start?: number; end?: number; warning?: boolean }) {
  if (warning) return;
  if (start !== undefined && end !== undefined) return { kind: "bar", receive: start, supply: end } as const;
  const time = start ?? end;
  if (time === undefined) return { kind: "node" } as const;
  return { kind: "marker", side: start === undefined ? "finish" : "start", receive: time, supply: time } as const;
}

export interface EndpointDate { time: number; dateOnly?: true }
export type EndpointSide = 'start' | 'end';

export const HOUR = 3600;
export const DAY = 24 * HOUR;
export const FIRST_TIME = Date.parse('0000-01-01T00:00:00Z') / 1000;
export const LAST_DAY = Date.parse('9999-12-31T00:00:00Z') / 1000;
export const LAST_TIME = LAST_DAY + DAY - 1;

// UTC is used for arithmetic only. Frontmatter stores local wall-clock fields without an offset.
export function parseWallTime(value: unknown): EndpointDate | undefined {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?)?$/.test(value)) return;
  const dateOnly = value.length === 10;
  const full = dateOnly ? `${value}T00:00:00` : value.length === 16 ? `${value}:00` : value;
  const time = Date.parse(`${full}Z`) / 1000;
  if (!Number.isFinite(time) || formatWallTime(time) !== full) return;
  return dateOnly ? { time, dateOnly: true } : { time };
}

export function wallDate(time: number): Date {
  return new Date(time * 1000);
}

export function localWallTime(date = new Date()): number {
  const wall = new Date(date.getTime());
  wall.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate());
  wall.setUTCHours(date.getHours(), date.getMinutes(), date.getSeconds(), date.getMilliseconds());
  return wall.getTime() / 1000;
}

export function formatWallTime(time: number): string {
  return wallDate(time).toISOString().split('.')[0];
}

export function dayStart(time: number): number {
  return Math.floor(time / DAY) * DAY;
}

export function describeTime(time: number): string {
  return formatWallTime(time).replace('T', ' ');
}

export function boundaryTime(date: EndpointDate, side: EndpointSide): number {
  return side === 'end' && date.dateOnly ? date.time + DAY : date.time;
}

export function invertedRange(start: EndpointDate, end: EndpointDate): boolean {
  return start.time > boundaryTime(end, 'end') || (end.dateOnly === true && start.time === boundaryTime(end, 'end'));
}

export function isBlankDate(value: unknown): boolean {
  return value == null || (typeof value === 'string' && !value.trim());
}
