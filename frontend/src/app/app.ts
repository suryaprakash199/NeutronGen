import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastService } from './core/toast.service';
import { IconComponent } from './shared/icon.component';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, IconComponent],
  template: `
    <router-outlet />
    <div class="toasts" aria-live="polite">
      @for (t of toast.toasts(); track t.id) {
        <div class="toast" [class]="'toast ' + t.kind" role="status">
          <app-icon [name]="t.kind === 'success' ? 'checkCircle' : t.kind === 'error' ? 'alert' : 'bell'" [size]="18" />
          <span>{{ t.text }}</span>
          <button (click)="toast.dismiss(t.id)" aria-label="Dismiss"><app-icon name="close" [size]="14" /></button>
        </div>
      }
    </div>`,
  styles: `
    .toasts { position: fixed; top: 16px; right: 16px; z-index: 200; display: flex; flex-direction: column; gap: 10px; max-width: min(420px, calc(100vw - 32px)); }
    .toast { display: flex; align-items: flex-start; gap: 10px; padding: 12px 14px; border-radius: 12px; background: #fff;
      box-shadow: 0 10px 30px rgba(14,55,64,.18); border: 1px solid var(--border); font-size: 14px; animation: rise .18s ease-out; }
    .toast span { flex: 1; }
    .toast.success { border-left: 4px solid var(--green-500); app-icon { color: var(--green-600); } }
    .toast.error { border-left: 4px solid var(--red); app-icon { color: var(--red); } }
    .toast.info { border-left: 4px solid var(--blue); app-icon { color: var(--blue); } }
    .toast button { border: 0; background: none; cursor: pointer; color: var(--faint); padding: 2px; }
    @keyframes rise { from { opacity: 0; transform: translateY(-6px); } }`,
})
export class App {
  protected toast = inject(ToastService);
}
