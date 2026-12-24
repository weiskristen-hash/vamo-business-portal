import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { EVENT_CATEGORIES, EventCategory } from '../../../core/models/event.model';

/**
 * Authoritative eight VAMO Business Portal categories (excluding the catch-all
 * "other" option, which is represented by "And so much more."), imported directly
 * from EVENT_CATEGORIES so the landing page and portal editor stay 100% in sync.
 */
export const PORTAL_LANDING_CATEGORIES: readonly EventCategory[] = EVENT_CATEGORIES.filter(
  (cat) => cat.value !== 'other',
);

@Component({
  selector: 'app-vamo-business-categories',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="vbc-section"
      [class.vbc-section--light]="surface === 'light'"
      [class.vbc-section--dark]="surface === 'dark'"
      [attr.id]="surface === 'light' ? 'business-categories' : 'desktop-business-categories'"
      [attr.aria-labelledby]="headingId"
      data-testid="vamo-business-categories-section"
    >
      <div class="vbc-container">
        <h2 [attr.id]="headingId" class="vbc-title">
          {{ 'PORTAL.MOBILE_LANDING.CATEGORIES_SECTION_TITLE' | translate }}
        </h2>

        <ul class="vbc-grid" data-testid="vamo-business-categories-grid">
          <li
            *ngFor="let cat of categories"
            class="vbc-card"
            [attr.data-testid]="'vamo-category-card-' + cat.value"
          >
            <picture class="vbc-icon-picture" aria-hidden="true">
              <source [attr.srcset]="toWebpIcon(cat.icon)" type="image/webp" />
              <img
                [src]="cat.icon"
                alt=""
                aria-hidden="true"
                class="vbc-icon-img"
                width="34"
                height="34"
                loading="eager"
                decoding="async"
              />
            </picture>

            <span class="vbc-label">
              {{ 'CATEGORIES.' + cat.value.toUpperCase() | translate }}
            </span>
          </li>
        </ul>

        <p class="vbc-more" data-testid="vamo-business-categories-more">
          {{ 'PORTAL.MOBILE_LANDING.CATEGORIES_SECTION_MORE' | translate }}
        </p>
      </div>
    </section>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    /* ── Light Surface (Mobile & Tablet Landing Page) ────────────── */
    .vbc-section--light {
      background: var(--vamo-web-sand, #f8fafc);
      border-bottom: 1px solid var(--vamo-web-border, #e2e8f0);
      padding: 28px 0 26px;
      font-family: var(--vamo-web-font-sans, 'Inter', sans-serif);
    }

    .vbc-section--light .vbc-container {
      width: 100%;
      max-width: 560px;
      margin: 0 auto;
      padding: 0 18px;
      box-sizing: border-box;
    }

    .vbc-section--light .vbc-title {
      font-family: var(--vamo-web-font-display, 'Inter', sans-serif);
      font-size: 24px;
      font-weight: var(--vamo-web-weight-heading, 800);
      letter-spacing: var(--vamo-web-tracking-h2, -0.025em);
      line-height: 1.16;
      color: var(--vamo-web-ink, #0f172a);
      margin: 0 0 14px;
    }

    .vbc-grid {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }

    .vbc-section--light .vbc-card {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      min-height: 54px;
      border-radius: var(--vamo-radius-md, 14px);
      background: var(--vamo-web-surface, #ffffff);
      border: 1px solid var(--vamo-web-border, #e2e8f0);
      box-shadow: var(--vamo-web-shadow-sm, 0 4px 14px rgba(15, 23, 42, 0.05));
      box-sizing: border-box;
    }

    .vbc-icon-picture {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .vbc-icon-img {
      width: 32px;
      height: 32px;
      object-fit: contain;
      display: block;
      flex-shrink: 0;
      background: transparent;
    }

    .vbc-label {
      font-size: 13px;
      font-weight: 700;
      line-height: 1.24;
      letter-spacing: -0.01em;
      min-width: 0;
    }

    .vbc-section--light .vbc-label {
      color: var(--vamo-web-ink, #0f172a);
    }

    .vbc-more {
      margin: 13px 0 0;
      text-align: center;
      font-size: 13.5px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }

    .vbc-section--light .vbc-more {
      color: var(--vamo-web-ink-soft, #334155);
    }

    /* Four columns on wider viewports (>= 720px) for light surface */
    @media (min-width: 720px) {
      .vbc-section--light .vbc-container {
        max-width: 820px;
      }

      .vbc-section--light .vbc-grid {
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }
    }

    /* ── Dark Surface (Desktop > 960px Left Hero Marketing Panel) ── */
    .vbc-section--dark {
      width: 100%;
      padding: 0;
      font-family: var(--vamo-web-font-sans, 'Inter', sans-serif);
    }

    .vbc-section--dark .vbc-container {
      width: 100%;
      padding: 0;
    }

    .vbc-section--dark .vbc-title {
      font-family: var(--vamo-web-font-display, 'Inter', sans-serif);
      font-size: clamp(1.3rem, 2.1vw, 1.6rem);
      font-weight: 800;
      letter-spacing: -0.02em;
      line-height: 1.2;
      color: #ffffff;
      margin: 0 0 14px;
    }

    .vbc-section--dark .vbc-grid {
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
    }

    .vbc-section--dark .vbc-card {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      justify-content: flex-start;
      gap: 8px;
      padding: 12px;
      border-radius: 12px;
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid rgba(255, 255, 255, 0.13);
      box-sizing: border-box;
      transition: border-color 0.18s ease, background-color 0.18s ease;
    }

    .vbc-section--dark .vbc-card:hover {
      border-color: rgba(254, 57, 127, 0.42);
      background: rgba(255, 255, 255, 0.075);
    }

    .vbc-section--dark .vbc-icon-img {
      width: 32px;
      height: 32px;
      filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.35));
    }

    .vbc-section--dark .vbc-label {
      color: #ffffff;
      font-size: 12.5px;
      line-height: 1.26;
    }

    .vbc-section--dark .vbc-more {
      text-align: left;
      font-size: 13.5px;
      font-weight: 600;
      color: rgba(248, 250, 252, 0.82);
      margin: 12px 0 0;
    }
  `],
})
export class VamoBusinessCategoriesComponent {
  @Input() surface: 'light' | 'dark' = 'light';

  readonly categories: readonly EventCategory[] = PORTAL_LANDING_CATEGORIES;

  get headingId(): string {
    return this.surface === 'light' ? 'mbl-categories-heading' : 'desktop-categories-heading';
  }

  toWebpIcon(iconPath: string): string {
    return iconPath.replace(/\.png$/i, '.webp');
  }
}
