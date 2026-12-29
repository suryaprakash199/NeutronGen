import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FILTER_TYPES, GeneratorFilter } from '../core/models';
import { IconComponent } from './icon.component';

export interface FilterRow extends Omit<GeneratorFilter, 'filter_id' | 'label'> { draft: string; }

/** Rows of filter type (+ position), main part number, equivalent numbers (chips) and quantity. */
@Component({
  selector: 'app-filter-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IconComponent],
  template: `
    @if (rows().length) {
      <div class="head" aria-hidden="true"><span>Type</span><span>Position</span><span>Part number</span><span>Equivalent numbers</span><span>Qty</span><span></span></div>
    }
    @for (r of rows(); track $index; let i = $index) {
      <div class="row">
        <div class="cell">
          <label class="sr" [for]="'ft-' + i">Filter type</label>
          <select class="input" [id]="'ft-' + i" [name]="'ft-' + i" [attr.name]="'ft-' + i" [ngModel]="r.filter_type" (ngModelChange)="set(i, 'filter_type', $event)" [class.invalid]="err(i, 'filter_type')">
            <option value="" disabled>Choose…</option>
            @for (t of types; track t) { <option [value]="t">{{ t }}</option> }
          </select>
          @if (r.filter_type === 'Other') {
            <input class="input other" [name]="'fo-' + i" [attr.name]="'fo-' + i" [ngModel]="r.other_name" (ngModelChange)="set(i, 'other_name', $event)" placeholder="Filter name, e.g. Hydraulic"
              [class.invalid]="err(i, 'other_name')" aria-label="Filter name" maxlength="60" />
          }
          @if (err(i, 'filter_type') || err(i, 'other_name')) { <span class="error">{{ err(i, 'filter_type') || err(i, 'other_name') }}</span> }
        </div>
        <div class="cell"><input class="input" [name]="'fp-' + i" [attr.name]="'fp-' + i" [ngModel]="r.position" (ngModelChange)="set(i, 'position', $event)" placeholder="e.g. Primary" aria-label="Position" maxlength="40" /></div>
        <div class="cell">
          <input class="input mono" [name]="'fn-' + i" [attr.name]="'fn-' + i" [ngModel]="r.part_no" (ngModelChange)="set(i, 'part_no', $event)" placeholder="e.g. LF9009" aria-label="Part number"
            [class.invalid]="err(i, 'part_no')" maxlength="60" />
          @if (err(i, 'part_no')) { <span class="error">{{ err(i, 'part_no') }}</span> }
        </div>
        <div class="cell">
          <div class="chips" [class.invalid]="err(i, 'equivalents')">
            @for (e of r.equivalents; track e) {
              <span class="chip">{{ e }}<button type="button" (click)="removeEq(i, e)" [attr.aria-label]="'Remove ' + e">×</button></span>
            }
            <input [name]="'fe-' + i" [attr.name]="'fe-' + i" [ngModel]="r.draft" (ngModelChange)="set(i, 'draft', $event)" (keydown)="eqKey(i, $event)" (blur)="commitEq(i)"
              [placeholder]="r.equivalents.length ? '' : 'Type, press Enter'" aria-label="Equivalent part numbers" />
          </div>
          @if (err(i, 'equivalents')) { <span class="error">{{ err(i, 'equivalents') }}</span> }
        </div>
        <div class="cell">
          <input class="input" type="number" min="1" step="1" [name]="'fq-' + i" [attr.name]="'fq-' + i" [ngModel]="r.quantity" (ngModelChange)="set(i, 'quantity', $event)" aria-label="Quantity"
            [class.invalid]="err(i, 'quantity')" />
          @if (err(i, 'quantity')) { <span class="error">{{ err(i, 'quantity') }}</span> }
        </div>
        <button type="button" class="btn ghost icon del" (click)="remove(i)" [attr.aria-label]="'Remove filter ' + (i + 1)"><app-icon name="trash" [size]="15" /></button>
      </div>
    }
    <button type="button" class="btn sm add" (click)="add()"><app-icon name="plus" [size]="14" /> Add filter</button>
    @if (!rows().length) { <span class="hint">No filters recorded yet.</span> }`,
  styles: `
    :host { display: block; }
    .head, .row { display: grid; grid-template-columns: 1.25fr .85fr 1fr 1.9fr .55fr 34px; gap: 8px; }
    .head { font-size: 12px; color: var(--muted); font-weight: 600; margin-bottom: 4px; }
    .row { align-items: start; margin-bottom: 8px; }
    .cell { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .error { font-size: 12px; color: var(--red); }
    .mono { font-family: var(--mono, ui-monospace, monospace); text-transform: uppercase; &::placeholder { text-transform: none; } }
    .chips { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; min-height: 40px; padding: 5px 7px; border: 1px solid var(--border-strong, #cfdcdc); border-radius: 11px; background: #fff;
      &:focus-within { border-color: var(--green-500); box-shadow: 0 0 0 3px rgba(18,124,122,.12); }
      &.invalid { border-color: var(--red); }
      input { flex: 1; min-width: 90px; border: 0; outline: 0; font: inherit; padding: 4px 2px; background: transparent; text-transform: uppercase; &::placeholder { text-transform: none; } } }
    .chip { display: inline-flex; align-items: center; gap: 4px; background: var(--green-50); color: var(--green-800); border: 1px solid #CDE7E4; border-radius: 7px; padding: 2px 4px 2px 8px;
      font: 600 12px var(--mono, ui-monospace, monospace);
      button { border: 0; background: none; cursor: pointer; color: var(--muted); font-size: 14px; line-height: 1; padding: 0 3px; &:hover { color: var(--red); } } }
    .del { margin-top: 3px; color: var(--muted); &:hover { color: var(--red); } }
    .add { margin-right: 8px; }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
    @media (max-width: 760px) {
      .head { display: none; }
      .row { grid-template-columns: 1fr 1fr; padding: 10px; border: 1px solid var(--border); border-radius: 12px; }
      .row .cell:nth-child(4) { grid-column: 1 / -1; }
      .del { justify-self: end; } }`,
})
export class FilterEditorComponent {
  readonly rows = model.required<FilterRow[]>();
  /** server/client errors keyed "filters.N.field" */
  readonly errors = input<Record<string, string>>({});
  protected types = FILTER_TYPES;

  static toRows(list: GeneratorFilter[] | null | undefined): FilterRow[] {
    return (list ?? []).map(f => ({ filter_type: f.filter_type, other_name: f.other_name ?? '', position: f.position ?? '', part_no: f.part_no,
      equivalents: [...(f.equivalents ?? [])], quantity: f.quantity, draft: '' }));
  }

  /** Rows to send: the typed-but-not-entered equivalent is kept; fully empty rows are dropped. */
  static toPayload(rows: FilterRow[]) {
    return rows
      .map(r => ({ ...r, equivalents: [...r.equivalents, ...split(r.draft)] }))
      .filter(r => r.filter_type || r.part_no.trim() || r.equivalents.length)
      .map(r => ({ filter_type: r.filter_type, other_name: r.filter_type === 'Other' ? r.other_name : null, position: r.position || null,
        part_no: r.part_no.trim().toUpperCase(), equivalents: r.equivalents, quantity: Number(r.quantity) }));
  }

  /** Client-side check; returns errors keyed like the server's */
  static check(rows: FilterRow[]): Record<string, string> {
    const err: Record<string, string> = {};
    rows.forEach((r, i) => {
      const empty = !r.filter_type && !r.part_no.trim() && !r.equivalents.length && !r.draft.trim();
      if (empty) return;
      if (!r.filter_type) err[`filters.${i}.filter_type`] = 'Choose the filter type';
      if (r.filter_type === 'Other' && !r.other_name?.trim()) err[`filters.${i}.other_name`] = 'Name the filter';
      if (!r.part_no.trim()) err[`filters.${i}.part_no`] = 'Part number is required';
      const q = Number(r.quantity);
      if (!Number.isInteger(q) || q < 1) err[`filters.${i}.quantity`] = 'Whole number from 1';
    });
    return err;
  }

  err(i: number, k: string) { return this.errors()[`filters.${i}.${k}`] ?? ''; }

  set(i: number, k: keyof FilterRow, v: unknown) {
    this.rows.update(list => list.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  }

  add() {
    this.rows.update(list => [...list, { filter_type: '' as GeneratorFilter['filter_type'], other_name: '', position: '', part_no: '', equivalents: [], quantity: 1, draft: '' }]);
  }

  remove(i: number) { this.rows.update(list => list.filter((_, j) => j !== i)); }

  eqKey(i: number, ev: KeyboardEvent) {
    if (ev.key === 'Enter' || ev.key === ',' || ev.key === ';') { ev.preventDefault(); this.commitEq(i); }
    else if (ev.key === 'Backspace' && !this.rows()[i].draft && this.rows()[i].equivalents.length) {
      this.rows.update(list => list.map((r, j) => (j === i ? { ...r, equivalents: r.equivalents.slice(0, -1) } : r)));
    }
  }

  commitEq(i: number) {
    this.rows.update(list => list.map((r, j) => {
      if (j !== i || !r.draft.trim()) return r;
      const add = split(r.draft).filter(x => x !== r.part_no.trim().toUpperCase() && !r.equivalents.includes(x));
      return { ...r, equivalents: [...r.equivalents, ...add].slice(0, 12), draft: '' };
    }));
  }

  removeEq(i: number, e: string) {
    this.rows.update(list => list.map((r, j) => (j === i ? { ...r, equivalents: r.equivalents.filter(x => x !== e) } : r)));
  }
}

function split(s: string): string[] {
  return [...new Set((s ?? '').split(/[,;\n]+/).map(x => x.trim().toUpperCase()).filter(Boolean))];
}
