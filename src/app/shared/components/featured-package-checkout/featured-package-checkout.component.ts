import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import type { Stripe, StripeElements } from '@stripe/stripe-js';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { CheckoutAuditService } from '../../../core/services/checkout-audit.service';
import {
  FeaturedPackageConfirmResult,
  FeaturedPackageOffer,
  FeaturedPackageOption,
  FeaturedPackageSlotTakenError,
  FeaturedStartRange,
  StripeService,
} from '../../../core/services/stripe.service';

export interface FeaturedPackagePurchaseEvent {
  packageId: string;
  eventId: string;
  status: 'active' | 'paid' | 'pending';
  bannerStart?: string;
  bannerEnd?: string;
  weeks: number;
  amount: number;
  currency: string;
}

function addDaysYmd(ymd: string, days: number): string {
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return ymd;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

@Component({
  selector: 'app-featured-package-checkout',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe],
  template: `
    <div class="fp-checkout" data-testid="featured-package-checkout">
      <!-- Loading Offer -->
      <div *ngIf="loading()" class="fp-state fp-state--loading" role="status">
        <div class="fp-spinner"></div>
        <span>{{ 'PORTAL.FEATURED_PACKAGE.LOADING_OFFER' | translate }}</span>
      </div>

      <!-- Load Error -->
      <div *ngIf="!loading() && loadError()" class="fp-alert fp-alert--danger" role="alert">
        <span class="fp-alert-icon">⚠️</span>
        <div class="fp-alert-body">
          <p>{{ loadError() }}</p>
          <button type="button" class="btn btn-secondary btn-sm" (click)="loadOffer()">
            {{ 'PORTAL.FEATURED_PACKAGE.RETRY_BTN' | translate }}
          </button>
        </div>
      </div>

      <!-- Success State -->
      <div *ngIf="!loading() && completedResult() as done" class="fp-success" data-testid="featured-package-success" role="status">
        <div class="fp-success-icon">{{ done.status === 'pending' ? '⏳' : '✓' }}</div>
        <div class="fp-success-body">
          <h4>
            {{
              (done.status === 'active'
                ? 'PORTAL.FEATURED_PACKAGE.SUCCESS_ACTIVE_TITLE'
                : done.status === 'paid'
                  ? 'PORTAL.FEATURED_PACKAGE.SUCCESS_SCHEDULED_TITLE'
                  : 'PORTAL.FEATURED_PACKAGE.SUCCESS_PENDING_TITLE') | translate
            }}
          </h4>
          <p *ngIf="done.status !== 'pending' && done.bannerStart && done.bannerEnd">
            {{
              'PORTAL.FEATURED_PACKAGE.SUCCESS_SCHEDULED_DESC'
                | translate : { start: formatDisplayDate(done.bannerStart), end: formatDisplayDate(done.bannerEnd) }
            }}
          </p>
          <p *ngIf="done.status === 'pending'">
            {{ 'PORTAL.FEATURED_PACKAGE.SUCCESS_PENDING_DESC' | translate }}
          </p>
          <p class="fp-compat-note">{{ 'PORTAL.FEATURED_PACKAGE.WHATS_HOT_COMPAT_NOTE' | translate }}</p>
        </div>
      </div>

      <!-- Unavailable / Ineligible State -->
      <div *ngIf="!loading() && !loadError() && !completedResult() && offer() as o">
        <div *ngIf="!o.enabled" class="fp-alert fp-alert--info" data-testid="featured-package-unavailable" role="status">
          <span class="fp-alert-icon">ℹ️</span>
          <div class="fp-alert-body">
            <p>{{ reasonKey(o.reason) | translate }}</p>
          </div>
        </div>

        <!-- Eligible Offer Form -->
        <div *ngIf="o.enabled" class="fp-form">
          <div *ngIf="errorMessage()" class="fp-alert fp-alert--danger" data-testid="featured-package-error" role="alert">
            <span class="fp-alert-icon">⚠️</span>
            <span class="fp-alert-body">{{ errorMessage() }}</span>
          </div>

          <!-- Duration Cards (1 / 2 / 3 months from server) -->
          <div class="fp-durations" role="radiogroup" [attr.aria-label]="'PORTAL.FEATURED_PACKAGE.TITLE' | translate">
            <button
              *ngFor="let opt of o.options"
              type="button"
              class="fp-duration-card"
              [class.fp-duration-card--selected]="selectedOption()?.priceId === opt.priceId"
              [class.fp-duration-card--disabled]="!opt.available || paymentStepActive() || paying()"
              [disabled]="!opt.available || paymentStepActive() || paying()"
              [attr.data-testid]="'fp-duration-' + opt.weeks"
              [attr.aria-pressed]="selectedOption()?.priceId === opt.priceId"
              (click)="selectOption(opt)"
            >
              <span class="fp-duration-title">
                {{
                  opt.months === 1
                    ? ('PORTAL.FEATURED_PACKAGE.MONTH_ONE' | translate)
                    : ('PORTAL.FEATURED_PACKAGE.MONTHS' | translate : { n: opt.months })
                }}
              </span>
              <span class="fp-duration-price">{{ formatMoney(opt.amount, opt.currency) }}</span>
              <span class="fp-duration-sub">
                {{
                  opt.available
                    ? ('PORTAL.FEATURED_PACKAGE.WEEKS_BANNER' | translate : { n: opt.weeks })
                    : ('PORTAL.FEATURED_PACKAGE.NOT_AVAILABLE' | translate)
                }}
              </span>
            </button>
          </div>

          <!-- Start Date & Summary -->
          <div *ngIf="selectedOption() as sel" class="fp-schedule-box">
            <div class="fp-field-row">
              <label class="fp-label" [for]="dateInputId">{{ 'PORTAL.FEATURED_PACKAGE.START_LABEL' | translate }}</label>
              <input
                [id]="dateInputId"
                type="date"
                class="form-control fp-date-input"
                data-testid="fp-start-date-input"
                [min]="sel.earliestStart || ''"
                [max]="sel.latestStart || ''"
                [ngModel]="startDate()"
                (ngModelChange)="onStartDateChange($event)"
                [disabled]="paymentStepActive() || paying()"
              />
            </div>

            <!-- Date Unavailable Warning -->
            <div *ngIf="startDate() && !isStartDateAllowed()" class="fp-date-warning" data-testid="fp-start-date-taken" role="alert">
              <p>{{ 'PORTAL.FEATURED_PACKAGE.START_TAKEN' | translate }}</p>
              <p *ngIf="formattedStartRanges()" class="fp-date-ranges">
                {{ 'PORTAL.FEATURED_PACKAGE.FREE_STARTS' | translate : { ranges: formattedStartRanges() } }}
              </p>
            </div>

            <!-- Banner Range & Visibility Summary -->
            <div *ngIf="startDate() && isStartDateAllowed()" class="fp-summary" data-testid="fp-summary">
              <div class="fp-summary-line">
                <span class="fp-summary-dot"></span>
                <strong>
                  {{
                    'PORTAL.FEATURED_PACKAGE.BANNER_RANGE'
                      | translate : { start: formatDisplayDate(startDate()), end: formatDisplayDate(computedBannerEnd()) }
                  }}
                </strong>
              </div>
              <div *ngIf="o.endsWithBanner" class="fp-summary-sub">
                {{ 'PORTAL.FEATURED_PACKAGE.ENDS_WITH_BANNER' | translate : { date: formatDisplayDate(computedBannerEnd()) } }}
              </div>
              <div *ngIf="!o.endsWithBanner && o.eventEnd" class="fp-summary-sub">
                {{ 'PORTAL.FEATURED_PACKAGE.POST_UNTIL' | translate : { date: formatDisplayDate(o.eventEnd) } }}
              </div>
              <div class="fp-summary-sub fp-no-sub-line">
                {{ 'PORTAL.FEATURED_PACKAGE.NO_SUBSCRIPTION' | translate }}
              </div>
            </div>

            <!-- Mandatory Terms Acceptance -->
            <label class="fp-terms-label" [class.fp-terms-label--disabled]="paymentStepActive() || paying()">
              <input
                type="checkbox"
                data-testid="fp-accept-terms"
                [ngModel]="acceptTerms()"
                (ngModelChange)="acceptTerms.set(!!$event)"
                [disabled]="paymentStepActive() || paying()"
              />
              <span>{{ 'PORTAL.FEATURED_PACKAGE.TERMS' | translate }}</span>
            </label>

            <!-- Inline Stripe Payment Element (Step 2) -->
            <div *ngIf="paymentStepActive()" class="fp-payment-box" data-testid="fp-payment-element-box">
              <div [id]="paymentContainerId" class="fp-stripe-container"></div>
            </div>

            <!-- Action Buttons -->
            <div class="fp-actions">
              <button
                *ngIf="!paymentStepActive()"
                type="button"
                class="btn btn-primary fp-buy-btn"
                data-testid="fp-start-payment-btn"
                [disabled]="!canInitiatePayment()"
                (click)="initiatePayment()"
              >
                <span *ngIf="paying()" class="fp-spinner fp-spinner--sm"></span>
                {{
                  paying()
                    ? ('PORTAL.FEATURED_PACKAGE.PROCESSING' | translate)
                    : ('PORTAL.FEATURED_PACKAGE.BUY_BTN' | translate : { price: formatMoney(sel.amount, sel.currency) })
                }}
              </button>

              <button
                *ngIf="paymentStepActive()"
                type="button"
                class="btn btn-primary fp-buy-btn"
                data-testid="fp-confirm-payment-btn"
                [disabled]="paying() || !paymentElementReady()"
                (click)="confirmPayment()"
              >
                <span *ngIf="paying()" class="fp-spinner fp-spinner--sm"></span>
                {{
                  confirming()
                    ? ('PORTAL.FEATURED_PACKAGE.CONFIRMING' | translate)
                    : paying()
                      ? ('PORTAL.FEATURED_PACKAGE.PROCESSING' | translate)
                      : ('PORTAL.FEATURED_PACKAGE.BUY_BTN' | translate : { price: formatMoney(sel.amount, sel.currency) })
                }}
              </button>

              <button
                *ngIf="paymentStepActive()"
                type="button"
                class="btn btn-secondary"
                data-testid="fp-cancel-payment-btn"
                [disabled]="paying()"
                (click)="cancelPaymentStep()"
              >
                {{ 'PORTAL.FEATURED_PACKAGE.CANCEL_BTN' | translate }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .fp-checkout {
        display: flex;
        flex-direction: column;
        gap: 16px;
      }

      .fp-state--loading {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 16px;
        color: var(--text-secondary, #475569);
        font-size: 0.925rem;
      }

      .fp-spinner {
        width: 18px;
        height: 18px;
        border: 2px solid rgba(128, 112, 192, 0.25);
        border-top-color: var(--vamo-primary, #8070c0);
        border-radius: 50%;
        animation: fpSpin 0.8s linear infinite;
        flex-shrink: 0;
      }

      .fp-spinner--sm {
        width: 14px;
        height: 14px;
        border-color: rgba(255, 255, 255, 0.35);
        border-top-color: #ffffff;
        display: inline-block;
        margin-right: 6px;
      }

      @keyframes fpSpin {
        to {
          transform: rotate(360deg);
        }
      }

      .fp-alert {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        padding: 12px 14px;
        border-radius: 10px;
        font-size: 0.9rem;
        line-height: 1.45;
      }

      .fp-alert--danger {
        background: #fef2f2;
        border: 1px solid #fecaca;
        color: #991b1b;
      }

      .fp-alert--info {
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        color: #334155;
      }

      .fp-alert-body p {
        margin: 0 0 8px;
      }

      .fp-alert-body p:last-child {
        margin-bottom: 0;
      }

      .fp-form {
        display: flex;
        flex-direction: column;
        gap: 16px;
      }

      .fp-durations {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 12px;
      }

      @media (max-width: 640px) {
        .fp-durations {
          grid-template-columns: 1fr;
        }
      }

      .fp-duration-card {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
        padding: 14px 16px;
        border-radius: 12px;
        border: 1.5px solid var(--border-color, #e2e8f0);
        background: #ffffff;
        cursor: pointer;
        text-align: left;
        transition: border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
      }

      .fp-duration-card:hover:not(:disabled) {
        border-color: var(--vamo-primary, #8070c0);
      }

      .fp-duration-card--selected {
        border-color: var(--vamo-primary, #8070c0);
        background: rgba(128, 112, 192, 0.06);
        box-shadow: 0 0 0 2px rgba(128, 112, 192, 0.16);
      }

      .fp-duration-card--disabled {
        opacity: 0.55;
        cursor: not-allowed;
        background: #f8fafc;
      }

      .fp-duration-title {
        font-weight: 600;
        font-size: 0.95rem;
        color: var(--text-primary, #0f172a);
      }

      .fp-duration-price {
        font-size: 1.35rem;
        font-weight: 700;
        color: var(--vamo-primary, #8070c0);
      }

      .fp-duration-sub {
        font-size: 0.8rem;
        color: var(--text-secondary, #64748b);
      }

      .fp-schedule-box {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 16px;
        border-radius: 12px;
        background: #f8fafc;
        border: 1px solid var(--border-color, #e2e8f0);
      }

      .fp-field-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }

      .fp-label {
        font-weight: 600;
        font-size: 0.9rem;
        color: var(--text-primary, #0f172a);
      }

      .fp-date-input {
        max-width: 220px;
        padding: 8px 12px;
        border: 1px solid var(--border-color, #cbd5e1);
        border-radius: 8px;
        background: #ffffff;
        font-size: 0.9rem;
      }

      .fp-date-warning {
        padding: 10px 12px;
        border-radius: 8px;
        background: #fffbeb;
        border: 1px solid #fde68a;
        color: #92400e;
        font-size: 0.85rem;
      }

      .fp-date-warning p {
        margin: 0;
      }

      .fp-date-ranges {
        margin-top: 4px !important;
        font-weight: 600;
      }

      .fp-summary {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 12px 14px;
        border-radius: 10px;
        background: #ffffff;
        border: 1px solid var(--border-color, #e2e8f0);
      }

      .fp-summary-line {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 0.92rem;
        color: var(--text-primary, #0f172a);
      }

      .fp-summary-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--vamo-primary, #8070c0);
        flex-shrink: 0;
      }

      .fp-summary-sub {
        font-size: 0.83rem;
        color: var(--text-secondary, #475569);
      }

      .fp-no-sub-line {
        font-weight: 500;
        color: var(--vamo-primary, #6d5cae);
      }

      .fp-terms-label {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        font-size: 0.84rem;
        line-height: 1.45;
        color: var(--text-secondary, #334155);
        cursor: pointer;
      }

      .fp-terms-label input {
        margin-top: 3px;
        width: 16px;
        height: 16px;
        flex-shrink: 0;
      }

      .fp-terms-label--disabled {
        opacity: 0.65;
        cursor: not-allowed;
      }

      .fp-payment-box {
        padding: 14px;
        border-radius: 10px;
        background: #ffffff;
        border: 1px solid var(--border-color, #e2e8f0);
      }

      .fp-stripe-container {
        min-height: 120px;
      }

      .fp-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px;
      }

      .fp-buy-btn {
        min-height: 44px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }

      .fp-success {
        display: flex;
        align-items: flex-start;
        gap: 12px;
        padding: 16px;
        border-radius: 12px;
        background: #f0fdf4;
        border: 1px solid #bbf7d0;
        color: #166534;
      }

      .fp-success-icon {
        width: 28px;
        height: 28px;
        border-radius: 50%;
        background: #22c55e;
        color: #ffffff;
        display: flex;
        align-items: center;
        justify-content: center;
        font-weight: 700;
        flex-shrink: 0;
      }

      .fp-success-body h4 {
        margin: 0 0 4px;
        font-size: 1rem;
      }

      .fp-success-body p {
        margin: 0 0 4px;
        font-size: 0.9rem;
      }

      .fp-compat-note {
        font-size: 0.82rem !important;
        color: #15803d;
      }
    `,
  ],
})
export class FeaturedPackageCheckoutComponent implements OnChanges, OnDestroy {
  private readonly stripeService = inject(StripeService);
  private readonly i18n = inject(I18nService);
  private readonly auditService = inject(CheckoutAuditService);

  @Input({ required: true }) eventId!: string;
  @Input() eventName = '';
  @Input() acquisitionSource = 'billing';

  @Output() purchased = new EventEmitter<FeaturedPackagePurchaseEvent>();
  @Output() cancelled = new EventEmitter<void>();

  readonly loading = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly offer = signal<FeaturedPackageOffer | null>(null);
  readonly selectedOption = signal<FeaturedPackageOption | null>(null);
  readonly startDate = signal<string>('');
  readonly acceptTerms = signal(false);

  readonly paymentStepActive = signal(false);
  readonly paymentElementReady = signal(false);
  readonly paying = signal(false);
  readonly confirming = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly completedResult = signal<FeaturedPackageConfirmResult | null>(null);

  private activeStripe: Stripe | null = null;
  private activeElements: StripeElements | null = null;
  private activePackageId: string | null = null;
  private activeClientSecret: string | null = null;
  private activePaymentIntentId: string | null = null;
  private activeBannerStart: string | null = null;
  private activeBannerEnd: string | null = null;
  private activeAmount = 0;
  private activeCurrency = 'usd';
  private activeWeeks = 4;

  readonly dateInputId = `fp-start-date-${Math.random().toString(36).slice(2, 8)}`;
  readonly paymentContainerId = `fp-payment-el-${Math.random().toString(36).slice(2, 8)}`;

  readonly isStartDateAllowed = computed(() => {
    const opt = this.selectedOption();
    const date = this.startDate();
    if (!opt || !date) return false;
    return this.isDateInRanges(date, opt.startRanges);
  });

  readonly computedBannerEnd = computed(() => {
    const opt = this.selectedOption();
    const start = this.startDate();
    if (!opt || !start) return '';
    return addDaysYmd(start, opt.weeks * 7);
  });

  readonly formattedStartRanges = computed(() => {
    const opt = this.selectedOption();
    if (!opt?.startRanges?.length) return '';
    return opt.startRanges
      .map((r) => (r.from === r.to ? this.formatDisplayDate(r.from) : `${this.formatDisplayDate(r.from)} – ${this.formatDisplayDate(r.to)}`))
      .join(', ');
  });

  readonly canInitiatePayment = computed(() => {
    const opt = this.selectedOption();
    return Boolean(
      opt &&
        opt.available &&
        this.startDate() &&
        this.isStartDateAllowed() &&
        this.acceptTerms() &&
        !this.paying() &&
        !this.paymentStepActive(),
    );
  });

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['eventId'] && this.eventId) {
      this.resetPaymentSession();
      this.completedResult.set(null);
      void this.loadOffer();
    }
  }

  ngOnDestroy(): void {
    this.resetPaymentSession();
  }

  async loadOffer(): Promise<void> {
    const cleanId = (this.eventId ?? '').trim();
    if (!cleanId) return;

    this.loading.set(true);
    this.loadError.set(null);
    this.errorMessage.set(null);
    this.resetPaymentSession();

    try {
      const offer = await this.stripeService.getFeaturedPackageOffer(cleanId);
      this.offer.set(offer);

      this.auditService.record('featured_package_viewed', {
        eventId: cleanId,
        source: this.acquisitionSource,
        reason: offer.enabled ? 'eligible' : offer.reason || 'disabled',
      });

      const firstAvailable = offer.options.find((opt) => opt.available) ?? null;
      this.selectedOption.set(firstAvailable);
      this.startDate.set(firstAvailable?.earliestStart ?? '');
    } catch {
      this.loadError.set(this.i18n.t('PORTAL.FEATURED_PACKAGE.ERROR_LOAD_FAILED'));
    } finally {
      this.loading.set(false);
    }
  }

  selectOption(opt: FeaturedPackageOption): void {
    if (!opt.available || this.paymentStepActive() || this.paying()) return;
    this.selectedOption.set(opt);
    this.errorMessage.set(null);

    const currentStart = this.startDate();
    if (!currentStart || !this.isDateInRanges(currentStart, opt.startRanges)) {
      this.startDate.set(opt.earliestStart ?? '');
    }

    this.auditService.record('featured_package_duration_selected', {
      eventId: this.eventId,
      priceId: opt.priceId,
      weeks: opt.weeks,
      approvedAmount: opt.amount,
      currency: opt.currency,
      source: this.acquisitionSource,
    });
  }

  onStartDateChange(value: string): void {
    this.startDate.set((value ?? '').trim());
    this.errorMessage.set(null);
  }

  async initiatePayment(): Promise<void> {
    const opt = this.selectedOption();
    const start = this.startDate();
    if (!opt || !start || !this.canInitiatePayment()) return;

    this.paying.set(true);
    this.errorMessage.set(null);

    this.auditService.record('featured_package_cta_clicked', {
      eventId: this.eventId,
      priceId: opt.priceId,
      weeks: opt.weeks,
      approvedAmount: opt.amount,
      currency: opt.currency,
      source: this.acquisitionSource,
    });

    try {
      const created = await this.stripeService.createFeaturedPackagePayment(this.eventId, opt.priceId, start);
      this.activePackageId = created.packageId;
      this.activeClientSecret = created.clientSecret;
      this.activePaymentIntentId = created.paymentIntentId;
      this.activeBannerStart = created.bannerStart;
      this.activeBannerEnd = created.bannerEnd;
      this.activeAmount = created.amount;
      this.activeCurrency = created.currency;
      this.activeWeeks = opt.weeks;

      this.auditService.record('featured_package_checkout_initiated', {
        eventId: this.eventId,
        packageId: created.packageId,
        paymentIntentId: created.paymentIntentId,
        priceId: opt.priceId,
        weeks: opt.weeks,
        approvedAmount: created.amount,
        currency: created.currency,
        source: this.acquisitionSource,
      });

      this.paymentStepActive.set(true);
      this.paymentElementReady.set(false);

      await new Promise((resolve) => setTimeout(resolve, 0));
      const mounted = await this.stripeService.mountPaymentElement(created.clientSecret, this.paymentContainerId, {
        onReady: () => this.paymentElementReady.set(true),
        onLoadError: (err) => {
          this.errorMessage.set(err?.message || this.i18n.t('PORTAL.FEATURED_PACKAGE.ERROR_LOAD_FAILED'));
          this.paymentStepActive.set(false);
        },
      });
      this.activeStripe = mounted.stripe;
      this.activeElements = mounted.elements;
    } catch (err: any) {
      if (err instanceof FeaturedPackageSlotTakenError || err?.code === 'SLOT_TAKEN') {
        this.errorMessage.set(this.i18n.t('PORTAL.FEATURED_PACKAGE.SLOT_TAKEN'));
        this.auditService.record('featured_package_payment_failed', {
          eventId: this.eventId,
          priceId: opt.priceId,
          weeks: opt.weeks,
          errorCode: 'SLOT_TAKEN',
          source: this.acquisitionSource,
        });
        await this.loadOffer();
      } else {
        this.errorMessage.set(err?.message || this.i18n.t('PORTAL.FEATURED_PACKAGE.ERROR_LOAD_FAILED'));
        this.auditService.record('featured_package_payment_failed', {
          eventId: this.eventId,
          priceId: opt.priceId,
          weeks: opt.weeks,
          errorCode: err?.code || 'CREATE_PAYMENT_FAILED',
          source: this.acquisitionSource,
        });
      }
    } finally {
      this.paying.set(false);
    }
  }

  async confirmPayment(): Promise<void> {
    if (!this.activeStripe || !this.activeElements || !this.activePackageId || !this.activeClientSecret) {
      return;
    }

    this.paying.set(true);
    this.errorMessage.set(null);

    try {
      const returnUrl = this.stripeService.buildPortalReturnUrl('/app/billing', {
        package: 'featured',
        eventId: this.eventId,
        featured_confirm: this.activePackageId,
      });

      const result = await this.stripeService.confirmPayment(
        this.activeStripe,
        this.activeElements,
        returnUrl,
        this.activeClientSecret,
      );

      if (result?.error) {
        this.errorMessage.set(result.error.message || this.i18n.t('PORTAL.FEATURED_PACKAGE.ERROR_LOAD_FAILED'));
        this.auditService.record('featured_package_payment_failed', {
          eventId: this.eventId,
          packageId: this.activePackageId,
          paymentIntentId: this.activePaymentIntentId,
          weeks: this.activeWeeks,
          errorCode: result.error.code || 'STRIPE_CONFIRM_FAILED',
          source: this.acquisitionSource,
        });
        return;
      }

      // Payment succeeded — confirm with Directus flow (retry up to 3x at 2s intervals if 'pending')
      this.confirming.set(true);
      let confirmed: FeaturedPackageConfirmResult = {
        status: 'pending',
        bannerStart: this.activeBannerStart ?? this.startDate(),
        bannerEnd: this.activeBannerEnd ?? this.computedBannerEnd(),
      };

      for (let attempt = 0; attempt < 3; attempt++) {
        confirmed = await this.stripeService.confirmFeaturedPackage(this.activePackageId);
        if (confirmed.status === 'active' || confirmed.status === 'paid') {
          break;
        }
        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
        }
      }

      const packageId = this.activePackageId;
      const paymentIntentId = this.activePaymentIntentId;
      const amount = this.activeAmount;
      const currency = this.activeCurrency;
      const weeks = this.activeWeeks;

      this.auditService.record('featured_package_payment_succeeded', {
        eventId: this.eventId,
        packageId,
        paymentIntentId,
        weeks,
        actualAmount: amount,
        currency,
        reason: confirmed.status,
        source: this.acquisitionSource,
      });

      this.resetPaymentSession();
      this.completedResult.set(confirmed);
      this.purchased.emit({
        packageId,
        eventId: this.eventId,
        status: confirmed.status,
        bannerStart: confirmed.bannerStart ?? this.startDate(),
        bannerEnd: confirmed.bannerEnd ?? this.computedBannerEnd(),
        weeks,
        amount,
        currency,
      });
    } catch (err: any) {
      this.errorMessage.set(err?.message || this.i18n.t('PORTAL.FEATURED_PACKAGE.ERROR_LOAD_FAILED'));
      this.auditService.record('featured_package_payment_failed', {
        eventId: this.eventId,
        packageId: this.activePackageId,
        weeks: this.activeWeeks,
        errorCode: err?.code || 'CONFIRM_EXCEPTION',
        source: this.acquisitionSource,
      });
    } finally {
      this.confirming.set(false);
      this.paying.set(false);
    }
  }

  cancelPaymentStep(): void {
    this.auditService.record('featured_package_checkout_cancelled', {
      eventId: this.eventId,
      packageId: this.activePackageId,
      weeks: this.activeWeeks,
      source: this.acquisitionSource,
    });
    this.resetPaymentSession();
    this.errorMessage.set(this.i18n.t('PORTAL.FEATURED_PACKAGE.ERROR_PAYMENT_CANCELLED'));
    this.cancelled.emit();
  }

  reasonKey(reason?: string): string {
    const code = (reason || 'disabled').toUpperCase();
    const known = new Set([
      'DISABLED',
      'ALREADY_FEATURED',
      'POST_TOO_SOON',
      'POST_ENDED',
      'POST_NO_DATE',
      'SOLD_OUT',
      'NO_PRICES',
      'NOT_OWNER',
      'ARCHIVED',
    ]);
    return `PORTAL.FEATURED_PACKAGE.REASON.${known.has(code) ? code : 'DISABLED'}`;
  }

  formatMoney(amountMinor: number, currency: string = 'usd'): string {
    const major = (Number(amountMinor) || 0) / 100;
    const curr = (currency || 'usd').toUpperCase();
    try {
      return new Intl.NumberFormat(this.i18n.dateLocale(), {
        style: 'currency',
        currency: curr,
        minimumFractionDigits: major % 1 === 0 ? 0 : 2,
        maximumFractionDigits: 2,
      }).format(major);
    } catch {
      return `$${major.toFixed(2)}`;
    }
  }

  formatDisplayDate(ymd: string): string {
    if (!ymd) return '';
    const parts = ymd.split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return ymd;
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
    try {
      return new Intl.DateTimeFormat(this.i18n.dateLocale(), {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(dt);
    } catch {
      return ymd;
    }
  }

  private isDateInRanges(ymd: string, ranges: FeaturedStartRange[]): boolean {
    if (!ymd || !Array.isArray(ranges) || ranges.length === 0) return false;
    return ranges.some((r) => ymd >= r.from && ymd <= r.to);
  }

  private resetPaymentSession(): void {
    this.stripeService.cleanup();
    this.activeStripe = null;
    this.activeElements = null;
    this.activePackageId = null;
    this.activeClientSecret = null;
    this.activePaymentIntentId = null;
    this.paymentStepActive.set(false);
    this.paymentElementReady.set(false);
  }
}
