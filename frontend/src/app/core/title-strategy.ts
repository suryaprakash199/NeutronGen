import { Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

export const APP_SHORT_NAME = 'GenTrack';
export const APP_FULL_NAME = 'Neutron Energy Kenya';

/** Browser tab shows "GenTrack · <page>", e.g. "GenTrack · Job Cards". */
@Injectable({ providedIn: 'root' })
export class NekTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  override updateTitle(snapshot: RouterStateSnapshot): void {
    const page = this.buildTitle(snapshot);
    this.title.setTitle(page ? `${APP_SHORT_NAME} · ${page}` : `${APP_SHORT_NAME} · ${APP_FULL_NAME}`);
  }
}
