import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

export interface OfficialVamoBusinessCategory {
  readonly id:
    | 'food'
    | 'live'
    | 'excursions'
    | 'sports'
    | 'wellness'
    | 'arts'
    | 'personalized'
    | 'celebrations';
  readonly translationKey: string;
}

/**
 * Authoritative eight VAMO discovery categories shared with the VAMO mobile app
 * and VAMO Business Portal Listing Editor.
 */
export const OFFICIAL_VAMO_BUSINESS_CATEGORIES: readonly OfficialVamoBusinessCategory[] = [
  { id: 'food', translationKey: 'CATEGORIES.FOOD' },
  { id: 'live', translationKey: 'CATEGORIES.LIVE' },
  { id: 'excursions', translationKey: 'CATEGORIES.EXCURSIONS' },
  { id: 'sports', translationKey: 'CATEGORIES.SPORTS' },
  { id: 'wellness', translationKey: 'CATEGORIES.WELLNESS' },
  { id: 'arts', translationKey: 'CATEGORIES.ARTS' },
  { id: 'personalized', translationKey: 'CATEGORIES.PERSONALIZED' },
  { id: 'celebrations', translationKey: 'CATEGORIES.CELEBRATIONS' },
] as const;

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
            [attr.data-testid]="'vamo-category-card-' + cat.id"
          >
            <span class="vbc-icon" aria-hidden="true" [ngSwitch]="cat.id">
              <!-- 1. Food & Drink (Fork & Knife) -->
              <svg *ngSwitchCase="'food'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"></path>
                <path d="M7 2v20"></path>
                <path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"></path>
              </svg>

              <!-- 2. Live Music & Nightlife (Beamed Music Note) -->
              <svg *ngSwitchCase="'live'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                <path d="M9 18V5l12-2v13"></path>
                <circle cx="6" cy="18" r="3"></circle>
                <circle cx="18" cy="16" r="3"></circle>
              </svg>

              <!-- 3. Excursions & Rentals (Excursion Boat on Waves) -->
              <svg *ngSwitchCase="'excursions'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2 20c.8.6 1.7 1 2.7 1 2.2 0 2.2-1.5 4.4-1.5s2.2 1.5 4.4 1.5 2.2-1.5 4.4-1.5c1 0 1.9.4 2.7 1"></path>
                <path d="M4 15.5 20 13l-2.2 4.2H6.5L4 15.5Z"></path>
                <path d="M9 14.5V6h3.5c2.4 0 4.3 2.5 5 6.8"></path>
              </svg>

              <!-- 4. Sports & Outdoor (Surfboard & Ocean Waves — official VAMO motif) -->
              <svg *ngSwitchCase="'sports'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.05" stroke-linecap="round" stroke-linejoin="round">
                <ellipse cx="11.5" cy="11.5" rx="4.1" ry="9.4" transform="rotate(24 11.5 11.5)"></ellipse>
                <line x1="15.3" y1="3.0" x2="7.7" y2="20.0"></line>
                <path d="M2 16.2c1-.8 2.1-.8 3.1 0"></path>
                <path d="M15.4 15.6c1.1-.8 2.2-.8 3.3 0s2.2.8 3.3 0"></path>
                <path d="M14.6 19.4c1.1-.8 2.2-.8 3.3 0s2.2.8 3.3 0"></path>
              </svg>

              <!-- 5. Yoga & Wellness (Lotus Flower) -->
              <svg *ngSwitchCase="'wellness'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.05" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 4.5C9.4 8 8.7 12.2 12 17c3.3-4.8 2.6-9 0-12.5Z"></path>
                <path d="M12 17c-4.2-.3-7-3.2-7.2-7.8 2.7.2 5 .9 6.4 2.7"></path>
                <path d="M12 17c4.2-.3 7-3.2 7.2-7.8-2.7.2-5 .9-6.4 2.7"></path>
                <path d="M4.5 18.5c2.2 1.1 4.8 1.2 7.5-.5 2.7 1.7 5.3 1.6 7.5.5"></path>
              </svg>

              <!-- 6. Arts & Culture (Artist Palette) -->
              <svg *ngSwitchCase="'arts'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="13.5" cy="6.5" r=".8" fill="currentColor"></circle>
                <circle cx="17.5" cy="10.5" r=".8" fill="currentColor"></circle>
                <circle cx="8.5" cy="7.5" r=".8" fill="currentColor"></circle>
                <circle cx="6.5" cy="12.5" r=".8" fill="currentColor"></circle>
                <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.84-.44-1.13-.29-.29-.44-.65-.44-1.12a1.64 1.64 0 0 1 1.67-1.67h1.99c3.05 0 5.55-2.5 5.55-5.55C21.97 6.01 17.46 2 12 2Z"></path>
              </svg>

              <!-- 7. Personalized Services (Camera) -->
              <svg *ngSwitchCase="'personalized'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z"></path>
                <circle cx="12" cy="13" r="3.5"></circle>
              </svg>

              <!-- 8. Celebrations & Festivities (Sparkle / Festive Burst) -->
              <svg *ngSwitchCase="'celebrations'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3Z"></path>
                <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z"></path>
                <path d="M5 16l.7 1.6L7.3 18.3l-1.6.7L5 20.6l-.7-1.6-1.6-.7 1.6-.7L5 16Z"></path>
              </svg>
            </span>

            <span class="vbc-label">{{ cat.translationKey | translate }}</span>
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
      padding: 10px 11px;
      min-height: 52px;
      border-radius: 13px;
      background: var(--vamo-web-surface, #ffffff);
      border: 1px solid var(--vamo-web-border, #e2e8f0);
      box-shadow: var(--vamo-web-shadow-sm, 0 4px 14px rgba(15, 23, 42, 0.05));
      box-sizing: border-box;
    }

    .vbc-icon {
      width: 32px;
      height: 32px;
      border-radius: 9px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .vbc-section--light .vbc-icon {
      background: var(--vamo-web-pink-soft, #fff2f7);
      border: 1px solid var(--vamo-web-pink-border, #f8cfe0);
      color: var(--vamo-web-pink, #fe397f);
    }

    .vbc-icon svg {
      width: 17px;
      height: 17px;
      display: block;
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
      padding: 11px 11px;
      border-radius: 12px;
      background: rgba(255, 255, 255, 0.045);
      border: 1px solid rgba(255, 255, 255, 0.12);
      box-sizing: border-box;
      transition: border-color 0.18s ease, background-color 0.18s ease;
    }

    .vbc-section--dark .vbc-card:hover {
      border-color: rgba(254, 57, 127, 0.42);
      background: rgba(255, 255, 255, 0.065);
    }

    .vbc-section--dark .vbc-icon {
      width: 30px;
      height: 30px;
      border-radius: 8px;
      background: rgba(254, 57, 127, 0.16);
      border: 1px solid rgba(254, 57, 127, 0.34);
      color: var(--vamo-web-pink, #fe397f);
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

  readonly categories = OFFICIAL_VAMO_BUSINESS_CATEGORIES;

  get headingId(): string {
    return this.surface === 'light' ? 'mbl-categories-heading' : 'desktop-categories-heading';
  }
}
