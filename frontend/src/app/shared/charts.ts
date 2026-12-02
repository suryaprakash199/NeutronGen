import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { LabelValue } from '../core/models';

/** Fixed categorical palette (status colours reuse the badge colours). */
const PALETTE = ['#2f7d43', '#3b6fd8', '#d0621f', '#7a4fd0', '#12847a', '#b7791f', '#c8372d', '#5f6b63'];
export const STATUS_COLORS: Record<string, string> = {
  New: '#3b6fd8', Assigned: '#7a4fd0', 'In Progress': '#12847a', 'Waiting for Customer': '#b7791f',
  Pending: '#d0621f', Completed: '#2f7d43', Closed: '#93a096',
};

/** Donut chart with legend. */
@Component({
  selector: 'app-donut',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe],
  template: `
    <div class="donut-wrap">
      <svg viewBox="0 0 120 120" class="donut" role="img" [attr.aria-label]="'Total ' + total()">
        <circle cx="60" cy="60" r="46" fill="none" stroke="#eef1ee" stroke-width="16" />
        @for (s of segments(); track s.label) {
          <circle cx="60" cy="60" r="46" fill="none" [attr.stroke]="s.color" stroke-width="16"
            [attr.stroke-dasharray]="s.dash" [attr.stroke-dashoffset]="s.offset" transform="rotate(-90 60 60)">
            <title>{{ s.label }}: {{ s.value }}</title>
          </circle>
        }
        <text x="60" y="58" text-anchor="middle" class="t-num">{{ total() | number }}</text>
        <text x="60" y="74" text-anchor="middle" class="t-lbl">{{ caption() }}</text>
      </svg>
      <ul class="legend">
        @for (s of segments(); track s.label) {
          <li><i [style.background]="s.color"></i><span>{{ s.label }}</span><b>{{ s.value }}</b></li>
        }
      </ul>
    </div>`,
  styles: `
    .donut-wrap { display: flex; align-items: center; gap: 20px; flex-wrap: wrap; }
    .donut { width: 150px; height: 150px; flex-shrink: 0; }
    .t-num { font-size: 22px; font-weight: 700; fill: var(--text); }
    .t-lbl { font-size: 9px; fill: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
    .legend { list-style: none; margin: 0; padding: 0; flex: 1; min-width: 160px; display: grid; gap: 7px; }
    .legend li { display: flex; align-items: center; gap: 8px; font-size: 13px; }
    .legend i { width: 10px; height: 10px; border-radius: 3px; flex-shrink: 0; }
    .legend span { flex: 1; color: var(--muted); }
    .legend b { font-weight: 600; font-variant-numeric: tabular-nums; }`,
})
export class DonutChartComponent {
  readonly data = input<LabelValue[]>([]);
  readonly caption = input('Total');
  readonly useStatusColors = input(false);
  protected total = computed(() => this.data().reduce((a, d) => a + Number(d.value), 0));
  protected segments = computed(() => {
    const c = 2 * Math.PI * 46;
    const total = this.total() || 1;
    let acc = 0;
    return this.data().map((d, i) => {
      const len = (Number(d.value) / total) * c;
      const gap = this.data().length > 1 ? 2 : 0;
      const seg = {
        label: d.label, value: Number(d.value),
        color: (this.useStatusColors() && STATUS_COLORS[d.label]) || PALETTE[i % PALETTE.length],
        dash: `${Math.max(0, len - gap)} ${c}`, offset: -acc,
      };
      acc += len;
      return seg;
    });
  });
}

/** Horizontal bar list — good for categories/employees. */
@Component({
  selector: 'app-hbars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bars">
      @for (d of data(); track d.label) {
        <div class="row">
          <span class="lbl">{{ d.label }}</span>
          <div class="track"><span [style.width.%]="(d.value / max()) * 100"></span></div>
          <b>{{ d.value }}</b>
        </div>
      } @empty { <p class="muted small">No data for this period.</p> }
    </div>`,
  styles: `
    .bars { display: grid; gap: 10px; }
    .row { display: grid; grid-template-columns: 130px 1fr 32px; align-items: center; gap: 10px; font-size: 13px; }
    .lbl { color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .track { height: 10px; border-radius: 99px; background: var(--green-50); overflow: hidden; }
    .track span { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, var(--green-500), var(--green-700)); }
    b { text-align: right; font-variant-numeric: tabular-nums; }`,
})
export class HBarsComponent {
  readonly data = input<LabelValue[]>([]);
  protected max = computed(() => Math.max(1, ...this.data().map(d => Number(d.value))));
}

/** 14-day trend: received vs completed (striped area like the reference design). */
@Component({
  selector: 'app-trend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" class="trend" preserveAspectRatio="none" role="img" aria-label="Enquiry trend">
      <defs>
        <pattern id="stripes" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="8" height="8" fill="#e5f4e3" /><rect width="3.5" height="8" fill="#3e9b57" opacity=".55" />
        </pattern>
      </defs>
      @for (g of gridY(); track g.y) {
        <line [attr.x1]="P" [attr.x2]="W - 8" [attr.y1]="g.y" [attr.y2]="g.y" stroke="#e4ebe3" stroke-dasharray="3 4" />
        <text [attr.x]="P - 8" [attr.y]="g.y + 4" text-anchor="end" class="ax">{{ g.v }}</text>
      }
      <path [attr.d]="area()" fill="url(#stripes)" />
      <path [attr.d]="line('received')" fill="none" stroke="#2f7d43" stroke-width="2.2" stroke-linejoin="round" />
      <path [attr.d]="line('completed')" fill="none" stroke="#3b6fd8" stroke-width="2" stroke-dasharray="5 4" stroke-linejoin="round" />
      @for (p of points(); track p.day; let i = $index) {
        <circle [attr.cx]="p.x" [attr.cy]="p.yr" r="3.2" fill="#fff" stroke="#2f7d43" stroke-width="2"><title>{{ p.day }}: {{ p.received }} received, {{ p.completed }} completed</title></circle>
        @if (i % labelEvery() === 0 || i === points().length - 1) {
          <text [attr.x]="p.x" [attr.y]="H - 6" text-anchor="middle" class="ax">{{ p.short }}</text>
        }
      }
    </svg>
    <div class="key"><span><i class="g"></i>Received</span><span><i class="b"></i>Completed</span></div>`,
  styles: `
    .trend { width: 100%; height: 220px; display: block; }
    .ax { font-size: 10px; fill: #93a096; }
    .key { display: flex; gap: 16px; font-size: 12px; color: var(--muted); margin-top: 6px; }
    .key i { display: inline-block; width: 14px; height: 3px; border-radius: 2px; margin-right: 6px; vertical-align: middle; }
    .g { background: #2f7d43; } .b { background: #3b6fd8; }`,
})
export class TrendChartComponent {
  readonly data = input<{ day: string; received: number; completed: number }[]>([]);
  readonly W = 640; readonly H = 220; readonly P = 34;

  /** Fill missing days so the x-axis is continuous for the last 14 days. */
  private series = computed(() => {
    const map = new Map(this.data().map(d => [d.day, d]));
    const out: { day: string; received: number; completed: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const v = map.get(key);
      out.push({ day: key, received: Number(v?.received ?? 0), completed: Number(v?.completed ?? 0) });
    }
    return out;
  });
  private max = computed(() => Math.max(4, ...this.series().map(s => s.received)));
  protected labelEvery = computed(() => 2);
  protected gridY = computed(() => {
    const m = this.max(); const steps = 4;
    return Array.from({ length: steps + 1 }, (_, i) => ({ v: Math.round((m / steps) * i), y: this.y((m / steps) * i) }));
  });
  protected points = computed(() => {
    const s = this.series(); const step = (this.W - this.P - 34) / Math.max(1, s.length - 1);
    return s.map((d, i) => ({
      ...d, x: this.P + 6 + i * step, yr: this.y(d.received), yc: this.y(d.completed),
      short: new Date(d.day + 'T00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
    }));
  });
  private y(v: number) { return 12 + (this.H - 36) * (1 - v / this.max()); }
  protected line(k: 'received' | 'completed') {
    return this.points().map((p, i) => `${i ? 'L' : 'M'}${p.x},${k === 'received' ? p.yr : p.yc}`).join(' ');
  }
  protected area() {
    const p = this.points();
    if (!p.length) return '';
    const top = p.map((q, i) => `${i ? 'L' : 'M'}${q.x},${q.yr}`).join(' ');
    const bottom = [...p].reverse().map(q => `L${q.x},${q.yc}`).join(' ');
    return `${top} ${bottom} Z`;
  }
}
