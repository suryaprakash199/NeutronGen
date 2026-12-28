/** 1008790 -> "1,008,790"; 105190.4 -> "105,190.40" (decimals only when needed). */
export function money(v: number | string | null | undefined): string {
  const n = Number(v ?? 0);
  if (!isFinite(n)) return '';
  const whole = Math.round(n * 100) % 100 === 0;
  return n.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
}

/** Quantity with unit as on the paper quotations: "30M", "1 set", "10 Lts", or "-" when there is no quantity. */
export function qtyLabel(q: number | string | null | undefined, unit?: string | null): string {
  if (q === null || q === undefined || q === '') return unit ? unit : '-';
  const n = +q;
  const num = Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  if (!unit) return num;
  return /^[A-Za-z]{1,2}$/.test(unit) && unit === unit.toUpperCase() ? num + unit : `${num} ${unit}`;
}
