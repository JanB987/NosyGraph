// Adapted from standalone NosyGantt 0.26.0, src/timeline-ruler.ts
import { DAY, HOUR, describeTime, wallDate } from './schedule';
import { isoWeek, rulerTicks, weekStart, type Boundary, type TimeScale } from './time-scale';

const dayLabel = new Intl.DateTimeFormat(undefined, { month: 'numeric', day: 'numeric', timeZone: 'UTC' });
const monthLabel = new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: 'UTC' });
const fullDayLabel = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

export class TimelineRuler {
  private rendered = '';
  private readonly ticks: HTMLElement;

  constructor(private readonly labels: HTMLElement, private readonly grid: HTMLElement) {
    this.ticks = labels.createDiv('ngt-ruler-ticks');
  }

  draw(scale: TimeScale, start: number, end: number, left: number, width: number): void {
    const first = Math.max(start, scale.floor(start + Math.max(0, left - 140) / scale.rate));
    const last = Math.min(end, scale.next(start + (left + width + 140) / scale.rate));
    const font = this.labels.ownerDocument.defaultView?.getComputedStyle(this.labels).fontSize ?? '12px';
    const spacing = Math.max(1, Math.ceil(3 * Number.parseFloat(font) / ((scale.next(first) - scale.floor(first)) * scale.rate)));
    const key = [scale.level, start, end, first, last, spacing].join(':');
    if (key === this.rendered) return;
    this.rendered = key;
    this.labels.dataset.zoom = scale.level;
    this.ticks.empty();
    this.grid.empty();
    for (const { time, boundary, nextSlot } of rulerTicks(scale, first, last)) {
      if (time < start || time >= end) continue;
      const date = wallDate(time);
      const offset = `${(time - start) * scale.rate}px`;
      const cls = `ngt-tick ngt-tick--${boundary}`;
      const tick = this.ticks.createDiv({ cls, attr: { title: describeTime(time) } });
      tick.style.left = offset;
      const line = this.grid.createDiv(cls);
      line.style.left = offset;
      const context = contextLabel(scale, boundary, date);
      if (context) tick.createSpan({ cls: 'ngt-tick-context', text: context });
      if (scale.level === 'Daily' && time === weekStart(time)) {
        tick.createSpan({ cls: 'ngt-tick-week', text: `W${isoWeek(time).week}` });
      }
      if (nextSlot === undefined) continue;
      tick.style.width = `${(nextSlot - time) * scale.rate}px`;
      const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
      const dayScale = scale.level === 'Daily' || scale.level === 'Hourly';
      tick.classList.toggle('ngt-tick--weekend', dayScale && weekend);
      const narrowTick = scale.level === 'Hourly' ? time / HOUR : time / DAY;
      if (!dayScale || narrowTick % spacing === 0) {
        tick.createSpan({ cls: 'ngt-tick-label', text: slotLabel(scale, time, date) });
      }
    }
  }
}

function slotLabel(scale: TimeScale, time: number, date: Date): string {
  switch (scale.level) {
    case 'Hourly': return `${String(date.getUTCHours()).padStart(2, '0')}:00`;
    case 'Daily': return dayLabel.format(date);
    case 'Weekly': return `W${isoWeek(time).week}`;
    case 'Monthly': return monthLabel.format(date);
    case 'Quarterly': return `Q${1 + Math.floor(date.getUTCMonth() / 3)}`;
    case 'Yearly': return String(date.getUTCFullYear());
  }
}

function contextLabel(scale: TimeScale, boundary: Boundary, date: Date): string {
  if (scale.level === 'Yearly') return '';
  if (boundary === 'year') return `January ${date.getUTCFullYear()}`;
  if (scale.level === 'Quarterly') return '';
  if (scale.level === 'Monthly') return boundary === 'quarter' ? `Q${1 + Math.floor(date.getUTCMonth() / 3)}` : '';
  if (boundary === 'month' || boundary === 'quarter') return monthLabel.format(date);
  return scale.level === 'Hourly' && boundary !== 'hour' ? fullDayLabel.format(date) : '';
}
