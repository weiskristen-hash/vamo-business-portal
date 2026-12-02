import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  ProfileCompletenessCriterion,
  ProfileCompletenessResult,
} from '../../../core/services/profile-completeness.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

@Component({
  selector: 'app-profile-completeness-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, TranslatePipe],
  template: `
    <!-- Incomplete Profile Card -->
    <div
      *ngIf="completeness && !completeness.isComplete"
      class="pcc-card card"
      [class.pcc-card--todo]="mode === 'dashboard-todo'"
      [class.pcc-card--profile]="mode === 'profile'"
    >
      <div class="pcc-header">
        <div class="pcc-heading-group">
          <div class="pcc-title-row">
            <span *ngIf="mode === 'dashboard-todo'" class="pcc-todo-badge">
              {{ 'PORTAL.COMPLETENESS.TODO_BADGE' | translate }}
            </span>
            <span class="pcc-eyebrow">{{ 'PORTAL.COMPLETENESS.TITLE' | translate }}</span>
          </div>
          <h3 *ngIf="mode === 'dashboard-todo'" class="pcc-main-title">
            {{ 'PORTAL.COMPLETENESS.TODO_TITLE' | translate }}
          </h3>
        </div>
        <div class="pcc-percent-block">
          <span class="pcc-percent-value">{{ completeness.percentage }}%</span>
          <span class="pcc-remaining-pill">
            {{
              (completeness.missing.length === 1
                ? 'PORTAL.COMPLETENESS.REMAINING_ONE'
                : 'PORTAL.COMPLETENESS.REMAINING_MANY')
                | translate : { count: completeness.missing.length }
            }}
          </span>
        </div>
      </div>

      <!-- Horizontal Brand Gradient Progress Bar -->
      <div
        class="pcc-progress-track"
        role="progressbar"
        [attr.aria-label]="'PORTAL.COMPLETENESS.TITLE' | translate"
        [attr.aria-valuenow]="completeness.percentage"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <div
          class="pcc-progress-fill"
          [style.width.%]="completeness.percentage"
        ></div>
      </div>

      <p class="pcc-desc">
        {{ 'PORTAL.COMPLETENESS.TODO_DESC' | translate }}
      </p>

      <!-- Suggested Improvements -->
      <div *ngIf="completeness.suggestedImprovements.length > 0" class="pcc-suggestions">
        <p class="pcc-suggestions-label">
          {{ 'PORTAL.COMPLETENESS.SUGGESTED_IMPROVEMENTS' | translate }}
        </p>
        <ul class="pcc-suggestions-list">
          <li *ngFor="let item of completeness.suggestedImprovements; trackBy: trackById">
            <button
              type="button"
              class="pcc-suggestion-item"
              [attr.data-criterion]="item.id"
              (click)="onSelectItem(item)"
            >
              <span class="pcc-item-icon" aria-hidden="true">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                  <line x1="12" y1="5" x2="12" y2="19"></line>
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                </svg>
              </span>
              <span class="pcc-item-text">{{ item.actionKey | translate }}</span>
              <svg class="pcc-item-arrow" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="9 18 15 12 9 6"></polyline>
              </svg>
            </button>
          </li>
        </ul>
      </div>

      <!-- Primary CTA (shown on dashboard; on profile editor user is already editing) -->
      <div *ngIf="mode === 'dashboard-todo'" class="pcc-footer">
        <button
          type="button"
          class="btn btn-brand pcc-cta-btn"
          (click)="onCompleteProfileClick()"
        >
          <span>{{ 'PORTAL.COMPLETENESS.COMPLETE_CTA' | translate }}</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="5" y1="12" x2="19" y2="12"></line>
            <polyline points="12 5 19 12 12 19"></polyline>
          </svg>
        </button>
      </div>
    </div>

    <!-- Compact Completed Banner (only when showCompletedState is true, e.g. Business Profile editor) -->
    <div
      *ngIf="completeness && completeness.isComplete && showCompletedState"
      class="pcc-complete-banner card"
      role="status"
    >
      <div class="pcc-complete-left">
        <span class="pcc-complete-icon" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
            <polyline points="22 4 12 14.01 9 11.01"></polyline>
          </svg>
        </span>
        <div>
          <strong class="pcc-complete-title">{{ 'PORTAL.COMPLETENESS.COMPLETE_TITLE' | translate }}</strong>
          <span class="pcc-complete-sub">{{ 'PORTAL.COMPLETENESS.TITLE' | translate }}</span>
        </div>
      </div>
      <span class="pcc-complete-pct">100%</span>
    </div>
  `,
  styles: [`
    :host {
      display: block;
    }

    .pcc-card {
      padding: 16px 18px;
      background: var(--vamo-surface, #ffffff);
      border: 1px solid var(--vamo-border, #e2e8f0);
      border-radius: var(--vamo-radius-md, 14px);
      display: flex;
      flex-direction: column;
      gap: 10px;
      position: relative;
      overflow: hidden;
    }

    .pcc-card::before {
      content: '';
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 3px;
      background: var(--vamo-gradient-brand, linear-gradient(135deg, #F93CAD 0%, #8070C0 50%, #0AB2DC 100%));
    }

    .pcc-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
    }

    .pcc-heading-group {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }

    .pcc-title-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .pcc-todo-badge {
      display: inline-flex;
      align-items: center;
      padding: 2px 9px;
      border-radius: var(--vamo-radius-full, 9999px);
      background: var(--vamo-pink-light, rgba(249, 60, 173, 0.12));
      color: var(--vamo-secondary, #F93CAD);
      font-size: 0.7rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }

    .pcc-eyebrow {
      font-size: 0.85rem;
      font-weight: 700;
      color: var(--vamo-text, #0f172a);
    }

    .pcc-card--todo .pcc-eyebrow {
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--vamo-text-muted, #475569);
    }

    .pcc-main-title {
      font-size: 1.05rem;
      font-weight: 700;
      color: var(--vamo-text, #0f172a);
      margin: 0;
      line-height: 1.25;
    }

    .pcc-percent-block {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      text-align: right;
      gap: 2px;
      flex-shrink: 0;
    }

    .pcc-percent-value {
      font-size: 1.35rem;
      font-weight: 800;
      line-height: 1;
      background: var(--vamo-gradient-brand, linear-gradient(135deg, #F93CAD 0%, #8070C0 50%, #0AB2DC 100%));
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      background-clip: text;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .pcc-remaining-pill {
      font-size: 0.72rem;
      font-weight: 600;
      color: var(--vamo-text-muted, #475569);
      line-height: 1.25;
    }

    .pcc-progress-track {
      width: 100%;
      height: 8px;
      border-radius: var(--vamo-radius-full, 9999px);
      background: var(--vamo-surface-subtle, #f1f5f9);
      overflow: hidden;
    }

    .pcc-progress-fill {
      height: 100%;
      border-radius: var(--vamo-radius-full, 9999px);
      background: var(--vamo-gradient-brand, linear-gradient(135deg, #F93CAD 0%, #8070C0 50%, #0AB2DC 100%));
      transition: width 0.35s cubic-bezier(0.4, 0, 0.2, 1);
      min-width: 4px;
    }

    .pcc-desc {
      margin: 0;
      font-size: 0.86rem;
      color: var(--vamo-text-muted, #475569);
      line-height: 1.45;
    }

    .pcc-suggestions {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .pcc-suggestions-label {
      margin: 0;
      font-size: 0.72rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--vamo-text-muted, #475569);
    }

    .pcc-suggestions-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(215px, 1fr));
      gap: 6px;
    }

    .pcc-card--profile .pcc-suggestions-list {
      grid-template-columns: 1fr;
    }

    .pcc-suggestion-item {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 9px;
      min-height: 40px;
      padding: 7px 11px;
      border-radius: var(--vamo-radius-sm, 8px);
      border: 1px solid var(--vamo-border, #e2e8f0);
      background: var(--vamo-background, #f8fafc);
      color: var(--vamo-text, #0f172a);
      font-size: 0.84rem;
      font-weight: 600;
      text-align: left;
      cursor: pointer;
      transition: border-color 0.16s ease, background 0.16s ease, transform 0.16s ease;
      font-family: inherit;
    }

    .pcc-suggestion-item:hover {
      border-color: var(--vamo-secondary, #F93CAD);
      background: var(--vamo-surface, #ffffff);
      transform: translateY(-1px);
    }

    .pcc-item-icon {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      background: var(--vamo-pink-light, rgba(249, 60, 173, 0.12));
      color: var(--vamo-secondary, #F93CAD);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .pcc-item-text {
      flex: 1;
      min-width: 0;
      line-height: 1.3;
    }

    .pcc-item-arrow {
      color: var(--vamo-text-dim, #94a3b8);
      flex-shrink: 0;
      transition: transform 0.16s ease, color 0.16s ease;
    }

    .pcc-suggestion-item:hover .pcc-item-arrow {
      color: var(--vamo-secondary, #F93CAD);
      transform: translateX(2px);
    }

    .pcc-footer {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      padding-top: 0;
    }

    .pcc-cta-btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 18px;
      min-height: 40px;
    }

    /* Compact Completed Banner */
    .pcc-complete-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      padding: 14px 18px;
      background: var(--vamo-success-bg, rgba(16, 185, 129, 0.1));
      border: 1px solid rgba(16, 185, 129, 0.3);
      border-radius: var(--vamo-radius-md, 14px);
    }

    .pcc-complete-left {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }

    .pcc-complete-icon {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: var(--vamo-success, #10b981);
      color: #ffffff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .pcc-complete-title {
      display: block;
      font-size: 0.92rem;
      font-weight: 700;
      color: var(--vamo-text, #0f172a);
    }

    .pcc-complete-sub {
      display: block;
      font-size: 0.76rem;
      color: var(--vamo-text-muted, #475569);
    }

    .pcc-complete-pct {
      font-size: 1rem;
      font-weight: 800;
      color: var(--vamo-success, #10b981);
      flex-shrink: 0;
    }

    @media (max-width: 768px) {
      .pcc-card {
        padding: 14px 15px;
        gap: 10px;
      }

      .pcc-suggestion-item {
        min-height: 44px;
        padding: 9px 12px;
      }
    }

    @media (max-width: 640px) {
      .pcc-suggestions-list {
        grid-template-columns: 1fr;
      }

      .pcc-footer {
        justify-content: stretch;
      }

      .pcc-cta-btn {
        width: 100%;
        min-height: 44px;
      }
    }

    @media (max-width: 360px) {
      .pcc-card {
        padding: 12px 13px;
      }

      .pcc-header {
        gap: 8px;
      }

      .pcc-percent-value {
        font-size: 1.2rem;
      }

      .pcc-remaining-pill {
        font-size: 0.68rem;
      }
    }
  `],
})
export class ProfileCompletenessCardComponent {
  private router = inject(Router);

  @Input() completeness: ProfileCompletenessResult | null = null;
  @Input() mode: 'dashboard-todo' | 'profile' = 'dashboard-todo';
  @Input() showCompletedState = false;
  /** When true, emits selectImprovement instead of performing router navigation (used inside BusinessProfileComponent). */
  @Input() handleNavigationExternally = false;

  @Output() selectImprovement = new EventEmitter<ProfileCompletenessCriterion>();

  trackById(_index: number, item: ProfileCompletenessCriterion): string {
    return item.id;
  }

  onSelectItem(item: ProfileCompletenessCriterion): void {
    this.selectImprovement.emit(item);
    if (!this.handleNavigationExternally) {
      void this.router.navigate([item.route], {
        queryParams: {
          section: item.sectionId,
          focus: item.focusElementId,
        },
      });
    }
  }

  onCompleteProfileClick(): void {
    const firstMissing = this.completeness?.suggestedImprovements[0];
    if (firstMissing) {
      this.onSelectItem(firstMissing);
      return;
    }
    void this.router.navigate(['/app/business']);
  }
}
