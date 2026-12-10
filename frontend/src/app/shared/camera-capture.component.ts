import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, OnInit, input, output, signal, viewChild } from '@angular/core';
import { IconComponent } from './icon.component';

type CamState = 'starting' | 'live' | 'preview' | 'error';

/**
 * In-app camera (phones and laptops): live view → capture → Use photo / Retake.
 * Several photos can be taken in a row. Needs https (or localhost) and camera permission;
 * otherwise it explains why and offers the normal file / gallery picker instead.
 */
@Component({
  selector: 'app-camera-capture',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `
    <div class="cam-backdrop" (click)="close()">
      <div class="cam" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" [attr.aria-label]="title()">
        <div class="cam-head">
          <b>{{ title() }}</b>
          <span class="count">{{ taken() }} taken · {{ remaining() - taken() }} left</span>
          <button class="x" (click)="close()" aria-label="Close camera"><app-icon name="close" [size]="20" /></button>
        </div>

        <div class="stage">
          <video #video autoplay playsinline muted [class.hide]="state() !== 'live' && state() !== 'starting'"></video>
          @if (state() === 'preview') { <img [src]="previewUrl()" alt="Captured photo" /> }
          @if (state() === 'starting') { <div class="msg"><div class="spinner"></div>Starting camera…</div> }
          @if (state() === 'error') {
            <div class="msg err">
              <app-icon name="camera" [size]="34" />
              <p>{{ error() }}</p>
              <label class="btn primary">Choose a photo instead
                <input type="file" accept="image/*" capture="environment" (change)="fromFile($event)" hidden /></label>
            </div>
          }
          @if (flash()) { <div class="flash"></div> }
        </div>

        <div class="controls">
          @if (state() === 'preview') {
            <button class="btn ghost-w" (click)="retake()"><app-icon name="refresh" [size]="16" /> Retake</button>
            <button class="btn use" (click)="use()"><app-icon name="check" [size]="16" /> Use photo</button>
          } @else {
            <button class="side" (click)="close()">Done</button>
            <button class="shutter" (click)="capture()" [disabled]="state() !== 'live'" aria-label="Capture photo"><span></span></button>
            @if (canSwitch()) {
              <button class="side" (click)="switchCamera()" aria-label="Switch camera"><app-icon name="refresh" [size]="20" /></button>
            } @else { <span class="side"></span> }
          }
        </div>
      </div>
    </div>`,
  styles: `
    .cam-backdrop { position: fixed; inset: 0; z-index: 300; background: rgba(4, 20, 24, .82); display: grid; place-items: center; padding: 12px; }
    .cam { width: min(720px, 100%); max-height: 100%; background: #0B2A31; border-radius: 18px; overflow: hidden; display: flex; flex-direction: column; color: #fff; }
    .cam-head { display: flex; align-items: center; gap: 10px; padding: 12px 14px; b { font-size: 15px; } }
    .count { font-size: 12px; color: #9DC2C6; margin-left: auto; }
    .x { background: transparent; border: 0; color: #fff; cursor: pointer; padding: 4px; display: grid; place-items: center; border-radius: 8px; &:hover { background: rgba(255,255,255,.1); } }
    .stage { position: relative; background: #000; aspect-ratio: 4 / 3; max-height: calc(100vh - 170px); display: grid; place-items: center; overflow: hidden; }
    video, img { width: 100%; height: 100%; object-fit: contain; display: block; }
    video.hide { display: none; }
    .msg { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; text-align: center; padding: 24px; color: #CFE3E5; font-size: 14px;
      p { margin: 0; max-width: 420px; line-height: 1.5; } .spinner { margin: 0; } }
    .flash { position: absolute; inset: 0; background: #fff; animation: flash .25s ease-out forwards; pointer-events: none; }
    @keyframes flash { from { opacity: .8; } to { opacity: 0; } }
    .controls { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 18px 18px; }
    .shutter { width: 68px; height: 68px; border-radius: 50%; border: 4px solid #fff; background: transparent; padding: 4px; cursor: pointer;
      span { display: block; width: 100%; height: 100%; border-radius: 50%; background: #fff; transition: transform .1s; }
      &:active span { transform: scale(.9); } &:disabled { opacity: .4; cursor: default; } }
    .side { width: 64px; height: 44px; border-radius: 12px; border: 1px solid rgba(255,255,255,.3); background: transparent; color: #fff; font: 500 14px var(--font); cursor: pointer; display: grid; place-items: center;
      &:empty { border: 0; } }
    .ghost-w { background: transparent; color: #fff; border-color: rgba(255,255,255,.45); flex: 1; justify-content: center; }
    .use { background: var(--energy); border-color: var(--energy); color: #0B3A24; flex: 1; justify-content: center; }
    @media (max-width: 600px) {
      .cam-backdrop { padding: 0; }
      .cam { width: 100%; height: 100%; border-radius: 0; }
      .stage { flex: 1; aspect-ratio: auto; max-height: none; }
      .controls { padding-bottom: max(18px, env(safe-area-inset-bottom)); }
    }
  `,
})
export class CameraCaptureComponent implements OnInit, OnDestroy {
  readonly title = input('Take photo');
  /** How many photos may still be added. */
  readonly remaining = input(10);
  readonly captured = output<File>();
  readonly closed = output<void>();

  private video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  protected state = signal<CamState>('starting');
  protected error = signal('');
  protected previewUrl = signal('');
  protected taken = signal(0);
  protected flash = signal(false);
  protected canSwitch = signal(false);
  private stream: MediaStream | null = null;
  private facing: 'environment' | 'user' = 'environment';
  private blob: Blob | null = null;

  ngOnInit() {
    document.body.style.overflow = 'hidden';
    this.start();
  }

  ngOnDestroy() {
    this.stop();
    this.revoke();
    document.body.style.overflow = '';
  }

  private async start() {
    this.state.set('starting');
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      this.fail('The camera only works when the app is opened over https (for example https://crm.nek.co.ke). You can still choose a photo.');
      return;
    }
    try {
      this.stop();
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: this.facing }, width: { ideal: 1920 }, height: { ideal: 1440 } },
        audio: false,
      });
      const v = this.video().nativeElement;
      v.srcObject = this.stream;
      await v.play().catch(() => {});
      this.state.set('live');
      const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
      this.canSwitch.set(cams.length > 1);
    } catch (e) {
      const name = (e as DOMException)?.name;
      this.fail(name === 'NotAllowedError' || name === 'SecurityError'
        ? 'Camera permission was refused. Allow the camera for this site in your browser settings, or choose a photo instead.'
        : name === 'NotFoundError' || name === 'OverconstrainedError'
          ? 'No camera was found on this device. You can choose a photo instead.'
          : 'The camera could not be started. Close other apps using the camera, or choose a photo instead.');
    }
  }

  private fail(msg: string) { this.stop(); this.error.set(msg); this.state.set('error'); }

  private stop() {
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = null;
  }

  private revoke() { if (this.previewUrl()) URL.revokeObjectURL(this.previewUrl()); this.previewUrl.set(''); }

  capture() {
    const v = this.video().nativeElement;
    if (!v.videoWidth) return;
    const scale = Math.min(1, 1600 / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(v.videoWidth * scale);
    c.height = Math.round(v.videoHeight * scale);
    const ctx = c.getContext('2d')!;
    if (this.facing === 'user') { ctx.translate(c.width, 0); ctx.scale(-1, 1); } // selfie view: keep it as seen
    ctx.drawImage(v, 0, 0, c.width, c.height);
    this.flash.set(true); setTimeout(() => this.flash.set(false), 260);
    c.toBlob(b => {
      if (!b) return;
      this.blob = b;
      this.revoke();
      this.previewUrl.set(URL.createObjectURL(b));
      this.state.set('preview');
    }, 'image/jpeg', 0.85);
  }

  retake() { this.blob = null; this.revoke(); this.state.set('live'); }

  use() {
    if (!this.blob) return;
    const f = new File([this.blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' });
    this.captured.emit(f);
    this.taken.update(n => n + 1);
    this.blob = null; this.revoke();
    if (this.taken() >= this.remaining()) { this.close(); return; }
    this.state.set('live');
  }

  async switchCamera() {
    this.facing = this.facing === 'environment' ? 'user' : 'environment';
    await this.start();
  }

  fromFile(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const f = input.files?.[0]; input.value = '';
    if (f) { this.captured.emit(f); this.close(); }
  }

  close() { this.stop(); this.closed.emit(); }
}
