import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { LabelValue } from '../core/models';

/** Fixed categorical palette (status colours reuse the badge colours). */
const PALETTE = ['#127C7A', '#3b6fd8', '#d0621f', '#7a4fd0', '#12847a', '#b7791f', '#c8372d', '#5f6b63'];
export const STATUS_COLORS: Record<string, string> = {
  'Awaiting Approval': '#c88a12', Declined: '#c0392b', New: '#3b6fd8', Assigned: '#7a4fd0', 'In Progress': '#12847a', 'Waiting for Customer': '#b7791f',
  Pending: '#d0621f', Completed: '#127C7A', Closed: '#93a096',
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
      <path [attr.d]="line('received')" fill="none" stroke="#127C7A" stroke-width="2.2" stroke-linejoin="round" />
      <path [attr.d]="line('completed')" fill="none" stroke="#3b6fd8" stroke-width="2" stroke-dasharray="5 4" stroke-linejoin="round" />
      @for (p of points(); track p.day; let i = $index) {
        <circle [attr.cx]="p.x" [attr.cy]="p.yr" r="3.2" fill="#fff" stroke="#127C7A" stroke-width="2"><title>{{ p.day }}: {{ p.received }} received, {{ p.completed }} completed</title></circle>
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
    .g { background: #127C7A; } .b { background: #3b6fd8; }`,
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

/**
 * Striped band chart (reference "Client Onboarding" style): the band runs between
 * "completed" (lower line) and "received" (upper line). Hover shows a pill with the values.
 */
@Component({
  selector: 'app-band-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap" (mouseleave)="hover.set(-1)">
      <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" preserveAspectRatio="none" class="band" role="img" aria-label="Enquiry trend chart">
        <defs>
          <pattern id="bandStripes" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="9" height="9" fill="#ffffff" /><rect width="4.5" height="9" fill="#34C27A" />
          </pattern>
        </defs>
        @for (g of grid(); track g.y) {
          <text [attr.x]="10" [attr.y]="g.y + 4" class="ax">{{ g.v }}</text>
        }
        @for (p of pts(); track p.label; let i = $index) {
          <line [attr.x1]="p.x" [attr.x2]="p.x" y1="8" [attr.y2]="H - 26" stroke="#e7ede6" />
        }
        <path [attr.d]="area()" fill="url(#bandStripes)" opacity=".9" />
        <path [attr.d]="line('yTop')" fill="none" stroke="#2f8f1f" stroke-width="2" stroke-linejoin="round" />
        <path [attr.d]="line('yBot')" fill="none" stroke="#0E3740" stroke-width="1.8" stroke-dasharray="5 4" stroke-linejoin="round" />
        @for (p of pts(); track p.label; let i = $index) {
          <circle [attr.cx]="p.x" [attr.cy]="p.yTop" r="3.2" fill="#2f8f1f" stroke="#fff" stroke-width="1.5" />
          <circle [attr.cx]="p.x" [attr.cy]="p.yBot" r="2.6" fill="#0E3740" />
          <text [attr.x]="p.x" [attr.y]="H - 8" text-anchor="middle" class="ax">{{ p.label }}</text>
          <rect [attr.x]="p.x - step() / 2" y="0" [attr.width]="step()" [attr.height]="H" fill="transparent" (mouseenter)="hover.set(i)" />
        }
        @if (active(); as a) {
          <line [attr.x1]="a.x" [attr.x2]="a.x" y1="8" [attr.y2]="H - 26" stroke="#12434E" stroke-dasharray="3 3" />
          <circle [attr.cx]="a.x" [attr.cy]="a.yTop" r="5" fill="#fff" stroke="#12434E" stroke-width="2" />
        }
      </svg>
      @if (active(); as a) {
        <div class="pill" [style.left.%]="(a.x / W) * 100" [style.top.%]="((a.yTop - 26) / H) * 100">
          <b>{{ a.rate }}%</b>
          <span>{{ a.received }} in · {{ a.completed }} done</span>
        </div>
      }
    </div>
    <div class="key"><span><i class="g"></i>Enquiries received</span><span><i class="d"></i>Completed</span><span class="muted">Hover for details</span></div>`,
  styles: `
    .wrap { position: relative; }
    .band { width: 100%; height: 200px; display: block; }
    .ax { font-size: 10px; fill: #6b7a70; }
    .pill { position: absolute; transform: translate(-50%, -50%); background: #0E3740; color: #fff; border-radius: 9px; padding: 4px 9px;
      font-size: 11px; white-space: nowrap; pointer-events: none; display: flex; flex-direction: column; align-items: center; line-height: 1.25;
      box-shadow: 0 6px 16px rgba(18,58,27,.35); border: 2px solid #fff; }
    .pill b { font-size: 12px; } .pill span { font-size: 10px; color: #9EE8C2; }
    .key { display: flex; gap: 18px; font-size: 12px; color: var(--muted); margin-top: 4px; } .key .muted { margin-left: auto; }
    .key i.d { background: none; border: 0; border-top: 2px dashed #0E3740; height: 0; border-radius: 0; }
    .key i { display: inline-block; width: 18px; height: 8px; margin-right: 6px; vertical-align: middle; border-radius: 2px;
      background: repeating-linear-gradient(45deg, #34C27A 0 3px, #fff 3px 6px); border: 1px solid #34C27A; }`,
})
export class BandChartComponent {
  readonly data = input<{ label: string; received: number; completed: number }[]>([]);
  readonly W = 560; readonly H = 200; private readonly L = 30; private readonly R = 18;
  protected hover = signal(-1);
  /** Round the axis max up to a multiple of 4 so the 4 grid steps are whole numbers. */
  private max = computed(() => Math.ceil(Math.max(4, ...this.data().map(d => Number(d.received))) / 4) * 4);
  protected step = computed(() => (this.W - this.L - this.R) / Math.max(1, this.data().length - 1));
  private y(v: number) { return 12 + (this.H - 46) * (1 - v / this.max()); }
  protected grid = computed(() => {
    const m = this.max(); const n = 4;
    return Array.from({ length: n + 1 }, (_, i) => ({ v: Math.round((m / n) * i), y: this.y((m / n) * i) }));
  });
  protected pts = computed(() => this.data().map((d, i) => {
    const received = Number(d.received); const completed = Number(d.completed);
    return { label: d.label, received, completed, x: this.L + i * this.step(), yTop: this.y(received), yBot: this.y(completed),
      rate: received ? Math.round((completed / received) * 100) : 0 };
  }));
  protected active = computed(() => this.pts()[this.hover()] ?? null);
  /** Striped area under the "received" line, down to the baseline. */
  protected area() {
    const p = this.pts();
    if (!p.length) return '';
    const base = this.y(0);
    const top = p.map((q, i) => `${i ? 'L' : 'M'}${q.x},${q.yTop}`).join(' ');
    return `${top} L${p[p.length - 1].x},${base} L${p[0].x},${base} Z`;
  }
  protected line(k: 'yTop' | 'yBot') {
    return this.pts().map((q, i) => `${i ? 'L' : 'M'}${q.x},${q[k]}`).join(' ');
  }
}
