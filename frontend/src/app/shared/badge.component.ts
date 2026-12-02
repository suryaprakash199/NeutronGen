import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Status / priority pill. <app-badge [value]="e.status" />  <app-badge kind="priority" [value]="e.priority" /> */
@Component({
  selector: 'app-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="badge" [class]="cls()" [class.plain]="kind() === 'priority'">{{ value() }}</span>`,
})
export class BadgeComponent {
  readonly value = input.required<string>();
  readonly kind = input<'status' | 'priority'>('status');
  protected cls = computed(() =>
    'badge ' + (this.kind() === 'priority' ? 'p-' : 's-') + this.value().toLowerCase().replace(/\s+/g, '-'),
  );
}
