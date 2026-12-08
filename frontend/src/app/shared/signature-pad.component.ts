import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, effect, input, output, signal, viewChild,
} from '@angular/core';

/**
 * Finger / mouse signature pad. Emits a transparent PNG data URL (or null when cleared).
 * <app-signature-pad [value]="sig" (changed)="sig = $event" label="Customer signature" />
 */
@Component({
  selector: 'app-signature-pad',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="sig" [class.disabled]="disabled()">
      @if (value() && !drawing()) {
        <img [src]="value()" alt="Signature" />
      }
      <canvas #canvas [class.hidden]="value() && !drawing()" (pointerdown)="start($event)" (pointermove)="move($event)"
        (pointerup)="end()" (pointerleave)="end()" (pointercancel)="end()" [attr.aria-label]="label()"></canvas>
      @if (!value() && !drawing()) { <span class="hint">Sign here</span> }
      <div class="line"></div>
    </div>
    @if (!disabled()) {
      <div class="actions">
        @if (value()) { <span class="ok">✓ Signed</span> }
        <button type="button" class="btn ghost sm" (click)="clear()">Clear</button>
      </div>
    }`,
  styles: `
    :host { display: block; }
    .sig { position: relative; height: 150px; border: 1.5px dashed var(--border-strong); border-radius: 12px; background: #fff; touch-action: none; overflow: hidden; }
    .sig.disabled { pointer-events: none; background: #fafcf9; }
    canvas, img { position: absolute; inset: 0; width: 100%; height: 100%; }
    img { object-fit: contain; }
    canvas.hidden { opacity: 0; }
    .hint { position: absolute; left: 14px; top: 10px; color: var(--faint); font-size: 13px; pointer-events: none; }
    .line { position: absolute; left: 16px; right: 16px; bottom: 34px; border-bottom: 1px solid #d8dfd7; pointer-events: none; }
    .actions { display: flex; gap: 8px; justify-content: flex-end; align-items: center; margin-top: 6px; }
    .ok { color: var(--green-700); font-size: 12.5px; font-weight: 600; margin-right: auto; }`,
})
export class SignaturePadComponent implements AfterViewInit, OnDestroy {
  readonly value = input<string | null | undefined>(null);
  readonly label = input('Signature');
  readonly disabled = input(false);
  readonly changed = output<string | null>();

  private canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  protected drawing = signal(false);
  protected dirty = signal(false);
  private ctx?: CanvasRenderingContext2D;
  private down = false;
  private last?: { x: number; y: number };
  private ro?: ResizeObserver;
  private lastEmitted: string | null = null;

  constructor() {
    // A different value from outside (e.g. after reload) resets the pad; our own emits don't
    effect(() => {
      const v = this.value() ?? null;
      if (v !== this.lastEmitted) { this.drawing.set(false); this.dirty.set(false); this.lastEmitted = v; }
    });
  }

  ngAfterViewInit() {
    const c = this.canvasRef().nativeElement;
    const size = () => {
      const r = c.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      c.width = Math.max(1, r.width * dpr);
      c.height = Math.max(1, r.height * dpr);
      this.ctx = c.getContext('2d')!;
      this.ctx.scale(dpr, dpr);
      this.ctx.lineWidth = 2.4;
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';
      this.ctx.strokeStyle = '#10235a';
    };
    size();
    this.ro = new ResizeObserver(() => { if (!this.dirty()) size(); });
    this.ro.observe(c);
  }

  ngOnDestroy() { this.ro?.disconnect(); }

  private point(e: PointerEvent) {
    const r = this.canvasRef().nativeElement.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  start(e: PointerEvent) {
    if (this.disabled()) return;
    if (!this.drawing()) {
      // start a fresh signature
      const c = this.canvasRef().nativeElement;
      this.ctx?.clearRect(0, 0, c.width, c.height);
      this.drawing.set(true);
    }
    this.down = true;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    this.last = this.point(e);
    this.ctx?.beginPath();
    this.ctx?.arc(this.last.x, this.last.y, 1.1, 0, Math.PI * 2);
    this.ctx?.fill();
    this.dirty.set(true);
  }

  move(e: PointerEvent) {
    if (!this.down || !this.ctx || !this.last) return;
    const p = this.point(e);
    this.ctx.beginPath();
    this.ctx.moveTo(this.last.x, this.last.y);
    this.ctx.lineTo(p.x, p.y);
    this.ctx.stroke();
    this.last = p;
  }

  end() {
    if (!this.down) return;
    this.down = false;
    // Save after every stroke so nothing is lost if the user forgets a button
    const url = this.canvasRef().nativeElement.toDataURL('image/png');
    this.lastEmitted = url;
    this.changed.emit(url);
  }

  clear() {
    const c = this.canvasRef().nativeElement;
    this.ctx?.clearRect(0, 0, c.width, c.height);
    this.drawing.set(false);
    this.dirty.set(false);
    this.lastEmitted = null;
    this.changed.emit(null);
  }
}
