import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, RouterStateSnapshot, TitleStrategy } from '@angular/router';

export const APP_SHORT_NAME = 'GenTrack';
export const APP_FULL_NAME = 'Neutron Energy Kenya';
export const SITE_URL = 'https://crm.nek.co.ke';

/**
 * Browser tab shows "GenTrack · <page>", e.g. "GenTrack · Job Cards".
 * Only the public welcome page (route data `seo: true`) may be indexed by search engines;
 * every other page gets `noindex` (they are private and need a login anyway).
 */
@Injectable({ providedIn: 'root' })
export class NekTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly doc = inject(DOCUMENT);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const page = this.buildTitle(snapshot);
    const seo = this.isSeoPage(snapshot.root);
    this.title.setTitle(seo
      ? `GenTrack: ${page} | Neutron Energy Kenya`
      : page ? `${APP_SHORT_NAME} · ${page}` : `${APP_SHORT_NAME} · ${APP_FULL_NAME}`);
    this.meta.updateTag({ name: 'robots', content: seo ? 'index, follow' : 'noindex, nofollow' });
    this.setCanonical(seo ? SITE_URL + '/' : null);
  }

  private isSeoPage(r: ActivatedRouteSnapshot): boolean {
    let s: ActivatedRouteSnapshot | null = r;
    while (s) { if (s.data?.['seo']) return true; s = s.firstChild; }
    return false;
  }

  private setCanonical(url: string | null) {
    let link = this.doc.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!url) { link?.remove(); return; }
    if (!link) { link = this.doc.createElement('link'); link.rel = 'canonical'; this.doc.head.appendChild(link); }
    link.href = url;
  }
}
