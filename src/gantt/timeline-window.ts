// Adapted from standalone NosyGantt 0.26.0, src/timeline-window.ts
import { DAY, FIRST_TIME, LAST_TIME, type DateRange } from './schedule';
import type { TimeScale } from './time-scale';

export const MAX_TIMELINE_WIDTH = 65_536;
const END_LIMIT = LAST_TIME + 1;

export interface TimelineAxis extends DateRange { scale: TimeScale }
export interface ScrollAnchor { time: number; offset: number }

function firstBoundary(time: number, scale: TimeScale): number {
  return Math.max(FIRST_TIME, scale.floor(time));
}

function lastBoundary(time: number, scale: TimeScale): number {
  const floor = scale.floor(time);
  return Math.min(END_LIMIT, floor === time ? time : scale.next(floor));
}

export function timeAt({ start, scale }: TimelineAxis, scrollLeft: number, offset: number): number {
  return start + (scrollLeft + offset) / scale.rate;
}

export function scrollLeftFor({ start, scale }: TimelineAxis, anchor: ScrollAnchor): number {
  return Math.max(0, (anchor.time - start) * scale.rate - anchor.offset);
}

export function viewportRange(anchor: ScrollAnchor, scale: TimeScale, width: number): DateRange {
  const span = Math.max(1, width) / scale.rate;
  const start = Math.min(END_LIMIT - span, Math.max(FIRST_TIME, anchor.time - anchor.offset / scale.rate));
  return { start, end: start + span };
}

export function normalTimelineRange(dates: DateRange, scale: TimeScale, width: number): DateRange {
  const padding = Math.max(7 * DAY, 280 / scale.rate, ((width + 160) / scale.rate - (dates.end - dates.start)) / 2);
  return {
    start: firstBoundary(dates.start - padding, scale),
    end: lastBoundary(dates.end + padding, scale),
  };
}

// Keep a real calendar window around the viewport even when the desired range spans decades.
export function fitTimelineWindow(preferred: DateRange, visible: DateRange, scale: TimeScale): DateRange {
  const start = firstBoundary(Math.min(preferred.start, visible.start), scale);
  const end = lastBoundary(Math.max(preferred.end, visible.end), scale);
  const span = Math.max(MAX_TIMELINE_WIDTH / scale.rate, (visible.end - visible.start) * 4);
  if (end - start <= span) return { start, end };

  const centered = (visible.start + visible.end - span) / 2;
  const windowStart = firstBoundary(Math.max(start, Math.min(end - span, centered)), scale);
  const windowEnd = Math.min(end, scale.floor(windowStart + span));
  if (visible.end <= windowEnd) return { start: windowStart, end: windowEnd };
  const requiredEnd = lastBoundary(visible.end, scale);
  return { start: lastBoundary(requiredEnd - span, scale), end: requiredEnd };
}

export function navigateTimelineWindow(preferred: DateRange, anchor: ScrollAnchor, scale: TimeScale, width: number): DateRange {
  const visible = viewportRange(anchor, scale, width);
  if (visible.start >= preferred.start && visible.end <= preferred.end) {
    return fitTimelineWindow(preferred, visible, scale);
  }
  const chunk = visible.end - visible.start;
  return fitTimelineWindow({
    start: Math.min(preferred.start, visible.start - chunk),
    end: Math.max(preferred.end, visible.end + chunk),
  }, visible, scale);
}
