/**
 * Turn the A4 ".sheet" elements of a print page into a PDF (in the browser), so it can be e-mailed.
 * Each sheet is rendered to an image; sheets taller than A4 (long quotations) are split into pages
 * at the bottom of a table row / paragraph, never through the middle of a line.
 */
const A4_W_MM = 210;
const A4_H_MM = 297;

export async function sheetsToPdf(doc: Document = document): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
  const sheets = Array.from(doc.querySelectorAll<HTMLElement>('.sheet'));
  if (!sheets.length) throw new Error('Nothing to put in the PDF');
  await inlineForeignImages(doc);
  await waitForImages(doc);

  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  let first = true;
  for (const sheet of sheets) {
    const scale = 2;
    const canvas = await html2canvas(sheet, { scale, useCORS: true, backgroundColor: '#ffffff', logging: false, windowWidth: sheet.scrollWidth });
    const pxPerMm = canvas.width / A4_W_MM;
    const pageH = Math.floor(A4_H_MM * pxPerMm);
    const breaks = breakPoints(sheet).map(y => Math.round(y * scale));
    // A sheet that is (almost) exactly one A4 page goes on one page, scaled to fit
    // Fixed one-page forms (data-one-page) always fit their page; others up to 25% too tall are scaled, longer ones split
    if (canvas.height <= pageH * 1.25 || sheet.hasAttribute('data-one-page')) {
      if (!first) pdf.addPage();
      first = false;
      const h = Math.min(A4_H_MM, canvas.height / pxPerMm);
      const w = A4_W_MM * (h / (canvas.height / pxPerMm));
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.88), 'JPEG', (A4_W_MM - w) / 2, 0, w, h, undefined, 'FAST');
      continue;
    }
    let top = 0;
    while (top < canvas.height - 4) {
      let bottom = Math.min(top + pageH, canvas.height);
      if (bottom < canvas.height) {
        // last safe break inside this page (keep at least 40% of the page used)
        const safe = breaks.filter(b => b > top + pageH * 0.4 && b <= top + pageH).pop();
        if (safe) bottom = safe;
      }
      const slice = doc.createElement('canvas');
      slice.width = canvas.width;
      slice.height = bottom - top;
      const ctx = slice.getContext('2d')!;
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, slice.width, slice.height);
      ctx.drawImage(canvas, 0, top, canvas.width, bottom - top, 0, 0, canvas.width, bottom - top);
      if (!first) pdf.addPage();
      first = false;
      pdf.addImage(slice.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, A4_W_MM, (bottom - top) / pxPerMm, undefined, 'FAST');
      top = bottom;
    }
  }
  return pdf.output('blob');
}

/** Bottom edges (CSS px, relative to the sheet) of rows and blocks where a page may end. */
function breakPoints(sheet: HTMLElement): number[] {
  const base = sheet.getBoundingClientRect().top;
  const els = sheet.querySelectorAll('tr, li, p, h4, .sign, .attn, .top, .box, .kv, .ruled .ln, figure, .test-cols, .chk-cols');
  const ys = new Set<number>();
  els.forEach(e => ys.add((e as HTMLElement).getBoundingClientRect().bottom - base));
  return Array.from(ys).sort((a, b) => a - b);
}

/** Images from another origin (the API's signature/stamp) are swapped for local blob copies so the canvas can draw them. */
async function inlineForeignImages(doc: Document): Promise<void> {
  const origin = doc.defaultView?.location.origin;
  await Promise.all(Array.from(doc.images).map(async img => {
    if (!img.src || img.src.startsWith('data:') || img.src.startsWith('blob:') || new URL(img.src).origin === origin) return;
    try {
      const r = await fetch(img.src, { mode: 'cors', cache: 'no-store' });
      if (!r.ok) return;
      const url = URL.createObjectURL(await r.blob());
      await new Promise<void>(res => { img.onload = img.onerror = () => res(); img.src = url; setTimeout(res, 8000); });
    } catch { /* keep the original image */ }
  }));
}

function waitForImages(doc: Document): Promise<void> {
  const imgs = Array.from(doc.images).filter(i => !i.complete);
  return Promise.all(imgs.map(i => new Promise<void>(res => { i.onload = i.onerror = () => res(); setTimeout(res, 8000); }))).then(() => undefined);
}

/**
 * Print pages opened with ?embed=1 inside a hidden frame call this when their data is shown,
 * so the parent page can ask for the PDF (window.__nekPdf()).
 */
export function exposePdfForEmbed() {
  if (!new URLSearchParams(location.search).has('embed')) return;
  const w = window as unknown as { __nekPdf?: () => Promise<Blob>; __nekReady?: boolean };
  w.__nekPdf = () => sheetsToPdf(document);
  // wait one frame so the template has rendered the data
  requestAnimationFrame(() => setTimeout(() => (w.__nekReady = true), 150));
}

/** Render a print page (same app, hidden frame) and return its PDF. */
export function pdfFromPrintPage(path: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const f = document.createElement('iframe');
    f.setAttribute('aria-hidden', 'true');
    Object.assign(f.style, { position: 'fixed', left: '-10000px', top: '0', width: '1000px', height: '1400px', border: '0', visibility: 'hidden' });
    f.src = path + (path.includes('?') ? '&' : '?') + 'embed=1';
    const started = Date.now();
    const done = (fn: () => void) => { clearInterval(t); fn(); setTimeout(() => f.remove(), 500); };
    const t = setInterval(async () => {
      const w = f.contentWindow as unknown as { __nekPdf?: () => Promise<Blob>; __nekReady?: boolean } | null;
      if (w?.__nekReady && w.__nekPdf) {
        clearInterval(t);
        try { const b = await w.__nekPdf(); done(() => resolve(b)); } catch (e) { done(() => reject(e)); }
      } else if (Date.now() - started > 30000) {
        done(() => reject(new Error('The PDF took too long to prepare. Please try again')));
      }
    }, 250);
    document.body.appendChild(f);
  });
}

/**
 * Browser printing: a sheet taller than A4 (e.g. a long checklist) is scaled down to fit its page.
 * Measures each .sheet on screen and stores the factor in --print-fit, used by the page's @media print rules.
 */
export function fitSheetsForPrint(doc: Document = document): () => void {
  const a4 = 297 * 96 / 25.4;   // A4 height in CSS px
  const win = doc.defaultView!;
  const measure = () => {
    if (win.matchMedia('print').matches) return;   // only the on-screen layout shows the natural height
    doc.querySelectorAll<HTMLElement>('section.sheet').forEach(sh => {
      sh.style.removeProperty('--print-fit');
      const h = sh.getBoundingClientRect().height;
      if (h > a4 + 2) sh.style.setProperty('--print-fit', (a4 / h).toFixed(4));
    });
  };
  win.addEventListener('beforeprint', measure);
  setTimeout(measure, 300);
  setTimeout(measure, 1500);   // again once photos and fonts have loaded
  return () => win.removeEventListener('beforeprint', measure);
}
