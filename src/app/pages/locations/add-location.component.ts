import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { BusinessService } from '../../core/services/business.service';
import { LocationsService } from '../../core/services/locations.service';
import {
  LocationIntelligenceService,
  PotentialDuplicateBusiness,
} from '../../core/services/location-intelligence.service';
import { CustomerErrorService } from '../../core/services/customer-error.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { OpeningHour, Provider } from '../../core/models/provider.model';
import { Area } from '../../core/models/event.model';
import { brandPrefix, nearestArea } from '../../core/models/business-location.model';
import { environment } from '../../../environments/environment';
import { runtimeConfig } from '../../core/config/runtime-config';
import {
  QuickSetupPanelComponent,
  QuickSetupResult,
} from '../../shared/components/quick-setup-panel/quick-setup-panel.component';

/** Brand fields copied from the active location to the new branch (matching Isla-Labs-DR/vamo-app). */
export const COPIED_LOCATION_FIELDS = [
  'business_type',
  'description',
  'offerings',
  'website',
  'instagram',
  'facebook',
  'email',
  'google_business_link',
] as const;

const DAYS_OF_WEEK: readonly OpeningHour['day'][] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

function createDefaultOpeningHours(): OpeningHour[] {
  return DAYS_OF_WEEK.map((day) => ({
    day,
    opens_at: '09:00',
    closes_at: '21:00',
    closed: false,
  }));
}

export function isValidLocationPhone(raw: string): boolean {
  const digits = (raw || '').replace(/[^\d]/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

@Component({
  selector: 'app-add-location',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslatePipe, QuickSetupPanelComponent],
  template: `
    <div class="add-loc-page">
      <header class="add-loc-header">
        <a routerLink="/app/locations" class="btn btn-ghost btn-sm add-loc-back">
          ← {{ 'PORTAL.LOCATIONS.MANAGE_LINK' | translate }}
        </a>
        <h1 class="page-title">{{ 'PORTAL.LOCATIONS.ADD_TITLE' | translate }}</h1>
        <p class="page-subtitle">{{ 'PORTAL.LOCATIONS.ADD_INTRO' | translate }}</p>
      </header>

      <div *ngIf="loading()" class="card add-loc-state" role="status">
        <div class="spinner spinner-primary"></div>
        <p>{{ 'PORTAL.OVERVIEW.LOADING_TITLE' | translate }}</p>
      </div>

      <div *ngIf="!loading() && !canAdd()" class="card add-loc-state" role="alert">
        <p>{{ 'PORTAL.LOCATIONS.NOT_AVAILABLE' | translate }}</p>
        <a routerLink="/app/overview" class="btn btn-secondary">
          {{ 'COMMON.BACK' | translate }}
        </a>
      </div>

      <form
        *ngIf="!loading() && canAdd() && source() as src"
        class="add-loc-form"
        (ngSubmit)="createLocation()"
        novalidate
      >
        <!-- Brand Inheritance Summary -->
        <section class="card add-loc-copied-card">
          <div class="add-loc-copied-logo" *ngIf="sourceLogoUrl() as logoUrl; else logoFallback">
            <img [src]="logoUrl" [alt]="src.name" />
          </div>
          <ng-template #logoFallback>
            <div class="add-loc-copied-logo add-loc-copied-logo--text">
              {{ getInitials(src.name) }}
            </div>
          </ng-template>
          <div class="add-loc-copied-body">
            <strong>{{ 'PORTAL.LOCATIONS.COPY_FROM' | translate: { name: src.name } }}</strong>
            <p>{{ 'PORTAL.LOCATIONS.COPY_WHAT' | translate }}</p>
          </div>
        </section>

        <!-- Optional Quick Setup AI prefill for new branch -->
        <app-quick-setup-panel
          *ngIf="quickSetupAvailable"
          mode="add-location"
          (extracted)="applyQuickSetup($event)"
        ></app-quick-setup-panel>

        <!-- Potential Duplicate Business Warning -->
        <div *ngIf="potentialDuplicates().length > 0" class="qs-dup-banner" role="alert" data-testid="add-loc-duplicate-warning">
          <strong>{{ 'PORTAL.QUICK_SETUP.DUPLICATE_TITLE' | translate }}</strong>
          <span>{{ 'PORTAL.QUICK_SETUP.DUPLICATE_DESC' | translate }}</span>
          <ul>
            <li *ngFor="let dup of potentialDuplicates()">
              <strong>{{ dup.name }}</strong><span *ngIf="dup.city"> · {{ dup.city }}</span>
            </li>
          </ul>
        </div>

        <!-- Error Banner -->
        <div *ngIf="submitError()" class="alert alert-error" role="alert">
          <span>{{ submitError() }}</span>
        </div>

        <!-- 1. Location Name -->
        <section class="card add-loc-section">
          <h2 class="card-title">{{ 'PORTAL.LOCATIONS.SECTION_IDENTITY' | translate }}</h2>

          <div class="form-group">
            <label for="add-loc-name" class="form-label">
              {{ 'PORTAL.LOCATIONS.NAME' | translate }}
              <span class="required-star">*</span>
            </label>
            <input
              id="add-loc-name"
              name="name"
              type="text"
              class="form-control"
              [class.is-invalid]="touched.name && !nameValid()"
              maxlength="80"
              [(ngModel)]="name"
              (blur)="touched.name = true; checkDuplicateBusinesses()"
              (ngModelChange)="touched.name = true"
              [disabled]="saving()"
              required
            />
            <span *ngIf="touched.name && !name.trim()" class="form-error" role="alert">
              {{ 'ONBOARDING.ERROR_BUSINESS_NAME_REQUIRED' | translate }}
            </span>
            <span *ngIf="touched.name && name.trim() && nameTaken()" class="form-error" role="alert">
              {{ 'PORTAL.LOCATIONS.NAME_TAKEN' | translate }}
            </span>
            <span *ngIf="!touched.name || nameValid()" class="form-hint">
              {{ 'PORTAL.LOCATIONS.NAME_HINT' | translate }}
            </span>
          </div>
        </section>

        <!-- 2. Address, Map Pin & Destination -->
        <section class="card add-loc-section">
          <h2 class="card-title">{{ 'ONBOARDING.BUSINESS_LOCATION' | translate }}</h2>

          <div class="form-group">
            <label for="add-loc-address" class="form-label">
              {{ 'ONBOARDING.BUSINESS_ADDRESS' | translate }}
              <span class="required-star">*</span>
            </label>
            <div class="add-loc-search-row">
              <input
                id="add-loc-address"
                name="address"
                type="text"
                class="form-control"
                [class.is-invalid]="touched.address && !address.trim()"
                [(ngModel)]="address"
                (blur)="touched.address = true"
                [placeholder]="'PORTAL.LOCATIONS.ADDRESS_PLACEHOLDER' | translate"
                [disabled]="saving()"
                required
              />
              <button
                type="button"
                class="btn btn-secondary btn-sm add-loc-search-btn"
                [disabled]="searchingAddress() || !address.trim() || saving()"
                (click)="searchAddress()"
              >
                {{ (searchingAddress() ? 'PORTAL.LOCATIONS.SEARCHING' : 'PORTAL.LOCATIONS.FIND_ON_MAP') | translate }}
              </button>
            </div>
            <span *ngIf="touched.address && !address.trim()" class="form-error" role="alert">
              {{ 'ONBOARDING.ERROR_ADDRESS_REQUIRED' | translate }}
            </span>
            <span *ngIf="addressSearchError()" class="form-hint">{{ addressSearchError() }}</span>
          </div>

          <div class="add-loc-map-wrap">
            <div #mapContainer class="add-loc-map" [attr.aria-label]="'ONBOARDING.BUSINESS_LOCATION' | translate"></div>
            <p class="form-hint add-loc-map-hint">
              {{ 'PORTAL.LOCATIONS.MAP_PIN_HINT' | translate }}
              <span *ngIf="lat !== null && lng !== null">
                ({{ lat.toFixed(5) }}, {{ lng.toFixed(5) }})
              </span>
            </p>
            <span *ngIf="touched.address && !location" class="form-error" role="alert">
              {{ 'PORTAL.LOCATIONS.PIN_REQUIRED' | translate }}
            </span>
          </div>

          <div class="form-group">
            <label for="add-loc-area" class="form-label">
              {{ 'PORTAL.LOCATIONS.AREA' | translate }}
              <span class="required-star">*</span>
            </label>
            <select
              id="add-loc-area"
              name="areaId"
              class="form-select"
              [(ngModel)]="selectedAreaId"
              [disabled]="saving()"
              required
            >
              <option value="">{{ 'PORTAL.LOCATIONS.AREA_PLACEHOLDER' | translate }}</option>
              <option *ngFor="let a of areas()" [value]="a.id">
                {{ a.emoji ? a.emoji + ' ' : '' }}{{ a.name }}
              </option>
            </select>
            <span *ngIf="touched.area && !selectedAreaId" class="form-error" role="alert">
              {{ 'PORTAL.LOCATIONS.AREA_REQUIRED' | translate }}
            </span>
            <span *ngIf="!touched.area || selectedAreaId" class="form-hint">
              {{ 'PORTAL.LOCATIONS.AREA_HINT' | translate }}
            </span>
          </div>
        </section>

        <!-- 3. Contact & Opening Hours -->
        <section class="card add-loc-section">
          <h2 class="card-title">{{ 'PORTAL.LOCATIONS.SECTION_CONTACT_HOURS' | translate }}</h2>

          <div class="form-group">
            <label for="add-loc-phone" class="form-label">
              {{ 'ONBOARDING.BUSINESS_PHONE' | translate }}
              <span class="required-star">*</span>
            </label>
            <input
              id="add-loc-phone"
              name="phone"
              type="tel"
              class="form-control"
              [class.is-invalid]="touched.phone && !phoneValid()"
              [(ngModel)]="phone"
              (blur)="touched.phone = true"
              placeholder="+1 809 555 0100"
              [disabled]="saving()"
              required
            />
            <span *ngIf="touched.phone && !phone.trim()" class="form-error" role="alert">
              {{ 'ONBOARDING.ERROR_PHONE_REQUIRED' | translate }}
            </span>
            <span *ngIf="touched.phone && phone.trim() && !phoneValid()" class="form-error" role="alert">
              {{ 'PORTAL.LOCATIONS.PHONE_INVALID' | translate }}
            </span>
          </div>

          <label class="add-loc-toggle-row">
            <input
              type="checkbox"
              name="waSameAsPhone"
              [(ngModel)]="waSameAsPhone"
              [disabled]="saving()"
            />
            <span>{{ 'ONBOARDING.WA_SAME_AS_PHONE' | translate }}</span>
          </label>

          <div class="form-group" *ngIf="!waSameAsPhone">
            <label for="add-loc-whatsapp" class="form-label">
              {{ 'ONBOARDING.BUSINESS_WHATSAPP' | translate }}
            </label>
            <input
              id="add-loc-whatsapp"
              name="whatsapp"
              type="tel"
              class="form-control"
              [class.is-invalid]="whatsapp.trim() && !whatsappValid()"
              [(ngModel)]="whatsapp"
              placeholder="+1 809 555 0100"
              [disabled]="saving()"
            />
            <span *ngIf="whatsapp.trim() && !whatsappValid()" class="form-error" role="alert">
              {{ 'PORTAL.LOCATIONS.PHONE_INVALID' | translate }}
            </span>
          </div>

          <label *ngIf="hasSourceOpeningTimes()" class="add-loc-toggle-row">
            <input
              type="checkbox"
              name="copyOpeningTimes"
              [(ngModel)]="copyOpeningTimes"
              [disabled]="saving()"
            />
            <span>{{ 'PORTAL.LOCATIONS.SAME_OPENING_TIMES' | translate }}</span>
          </label>

          <div *ngIf="!copyOpeningTimes" class="add-loc-hours-editor">
            <div class="add-loc-hours-row" *ngFor="let row of customOpeningHours; let i = index">
              <span class="add-loc-hours-day">{{ ('DAYS.' + row.day) | translate }}</span>
              <label class="add-loc-hours-closed">
                <input
                  type="checkbox"
                  [name]="'closed_' + row.day"
                  [(ngModel)]="row.closed"
                  [disabled]="saving()"
                />
                <span>{{ 'COMMON.CLOSED' | translate }}</span>
              </label>
              <div class="add-loc-hours-times" *ngIf="!row.closed">
                <input
                  type="time"
                  class="form-control"
                  [name]="'open_' + row.day"
                  [(ngModel)]="row.opens_at"
                  [disabled]="saving()"
                />
                <span>–</span>
                <input
                  type="time"
                  class="form-control"
                  [name]="'close_' + row.day"
                  [(ngModel)]="row.closes_at"
                  [disabled]="saving()"
                />
              </div>
            </div>
          </div>
        </section>

        <!-- Shared Subscription Assurance Note (no extra checkout!) -->
        <div class="alert alert-info add-loc-sub-note">
          <span>{{ 'PORTAL.LOCATIONS.SUBSCRIPTION_NOTE' | translate }}</span>
        </div>

        <div class="add-loc-actions">
          <a routerLink="/app/overview" class="btn btn-secondary">
            {{ 'COMMON.CANCEL' | translate }}
          </a>
          <button
            type="submit"
            class="btn btn-primary"
            [disabled]="saving()"
          >
            <span *ngIf="saving()" class="spinner" aria-hidden="true"></span>
            <span>{{ (saving() ? 'PORTAL.LOCATIONS.CREATING' : 'PORTAL.LOCATIONS.CREATE') | translate }}</span>
          </button>
        </div>
      </form>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }
    .add-loc-page {
      max-width: 780px;
      display: flex;
      flex-direction: column;
      gap: 18px;
      padding-bottom: 48px;
    }
    .add-loc-header {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
    }
    .add-loc-back {
      padding-left: 0;
    }
    .add-loc-state {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 14px;
      text-align: center;
      padding: 36px 24px;
    }
    .add-loc-form {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .add-loc-copied-card {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 16px 18px;
      background: linear-gradient(135deg, rgba(128, 112, 192, 0.08), rgba(249, 60, 173, 0.05));
      border-color: rgba(128, 112, 192, 0.25);
    }
    .add-loc-copied-logo {
      width: 48px;
      height: 48px;
      border-radius: 12px;
      overflow: hidden;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #ffffff;
      border: 1px solid var(--vamo-border);
    }
    .add-loc-copied-logo img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .add-loc-copied-logo--text {
      background: var(--vamo-gradient-brand);
      color: #ffffff;
      font-weight: 800;
      font-size: 1rem;
      border: none;
    }
    .add-loc-copied-body strong {
      display: block;
      font-size: 0.94rem;
      color: var(--vamo-text);
      margin-bottom: 2px;
    }
    .add-loc-copied-body p {
      margin: 0;
      font-size: 0.84rem;
      line-height: 1.4;
    }
    .add-loc-section {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .add-loc-search-row {
      display: flex;
      gap: 8px;
      align-items: stretch;
    }
    .add-loc-search-btn {
      flex-shrink: 0;
    }
    .add-loc-map-wrap {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .add-loc-map {
      width: 100%;
      height: 240px;
      border-radius: var(--vamo-radius-sm);
      border: 1px solid var(--vamo-border);
      background: #e2e8f0;
      z-index: 1;
    }
    .add-loc-toggle-row {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 0.9rem;
      font-weight: 600;
      color: var(--vamo-text);
      cursor: pointer;
    }
    .add-loc-toggle-row input {
      width: 18px;
      height: 18px;
      accent-color: var(--vamo-primary);
    }
    .add-loc-hours-editor {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px;
      border-radius: var(--vamo-radius-sm);
      background: var(--vamo-surface-subtle);
      border: 1px solid var(--vamo-border);
    }
    .add-loc-hours-row {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .add-loc-hours-day {
      width: 96px;
      font-size: 0.84rem;
      font-weight: 600;
      color: var(--vamo-text);
    }
    .add-loc-hours-closed {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.82rem;
      color: var(--vamo-text-muted);
      cursor: pointer;
    }
    .add-loc-hours-times {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex: 1;
      min-width: 190px;
    }
    .add-loc-hours-times input {
      padding: 6px 8px;
    }
    .add-loc-sub-note {
      margin-bottom: 0;
    }
    .add-loc-actions {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      flex-wrap: wrap;
    }
    @media (max-width: 640px) {
      .add-loc-search-row {
        flex-direction: column;
      }
      .add-loc-actions {
        flex-direction: column-reverse;
      }
      .add-loc-actions .btn {
        width: 100%;
      }
    }
  `],
})
export class AddLocationComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('mapContainer') mapContainer?: ElementRef<HTMLDivElement>;

  private readonly authService = inject(AuthService);
  private readonly businessService = inject(BusinessService);
  readonly locationsService = inject(LocationsService);
  private readonly locationIntelligence = inject(LocationIntelligenceService);
  private readonly errorService = inject(CustomerErrorService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly loading = signal<boolean>(true);
  readonly saving = signal<boolean>(false);
  readonly submitError = signal<string | null>(null);
  readonly searchingAddress = signal<boolean>(false);
  readonly addressSearchError = signal<string | null>(null);
  readonly potentialDuplicates = signal<PotentialDuplicateBusiness[]>([]);
  readonly source = signal<Provider | null>(null);
  readonly areas = signal<Area[]>([]);

  get quickSetupAvailable(): boolean {
    return (
      !environment.production &&
      typeof window !== 'undefined' &&
      window.location.origin === 'https://staging-business.vamo-app.com' &&
      runtimeConfig.directusUrl === 'https://quepasa-api.c1oud7.de'
    );
  }

  readonly canAdd = computed<boolean>(() => this.locationsService.canAddLocation() && Boolean(this.source()));

  readonly sourceLogoUrl = computed<string | null>(() => {
    const logo = this.source()?.logo;
    if (!logo) return null;
    return this.businessService.getAssetUrl(logo, 'width=96&height=96&fit=cover');
  });

  name = '';
  address = '';
  selectedAreaId = '';
  phone = '';
  waSameAsPhone = true;
  whatsapp = '';
  copyOpeningTimes = true;
  customOpeningHours: OpeningHour[] = createDefaultOpeningHours();

  lat: number | null = null;
  lng: number | null = null;
  location: { type: 'Point'; coordinates: [number, number] } | null = null;
  googleMapsLink = '';

  touched = { name: false, address: false, area: false, phone: false };

  private map: any = null;
  private marker: any = null;
  private destroyed = false;

  async ngOnInit(): Promise<void> {
    this.loading.set(true);
    try {
      const [_, areas] = await Promise.all([
        this.locationsService.load(),
        typeof (this.businessService as any).getAreas === 'function'
          ? this.businessService.getAreas().catch(() => [])
          : Promise.resolve([]),
      ]);
      this.areas.set(Array.isArray(areas) ? areas : []);

      if (!this.locationsService.canAddLocation()) {
        this.source.set(null);
        return;
      }

      const activeId = this.authService.currentUser?.provider_link?.id;
      if (!activeId) {
        this.source.set(null);
        return;
      }

      const fullProvider = await this.businessService.getProviderById(activeId);
      this.source.set(fullProvider);

      this.name = brandPrefix(fullProvider.name || '', fullProvider.city);
      this.phone = fullProvider.phone || '';
      this.waSameAsPhone = !fullProvider.wa_number || fullProvider.wa_number === fullProvider.phone;
      this.whatsapp = this.waSameAsPhone ? '' : fullProvider.wa_number || '';
      const hasHours = Array.isArray(fullProvider.opening_times) && fullProvider.opening_times.length > 0;
      this.copyOpeningTimes = hasHours;
      if (hasHours) {
        this.customOpeningHours = fullProvider.opening_times!.map((ot) => ({
          day: ot.day,
          opens_at: ot.opens_at || '09:00',
          closes_at: ot.closes_at || '21:00',
          closed: Boolean(ot.closed),
        }));
      }

      const coords = fullProvider.location?.coordinates;
      if (Array.isArray(coords) && coords.length >= 2) {
        const initLng = Number(coords[0]);
        const initLat = Number(coords[1]);
        if (Number.isFinite(initLat) && Number.isFinite(initLng)) {
          this.lat = initLat;
          this.lng = initLng;
        }
      }
    } catch {
      this.source.set(null);
    } finally {
      this.loading.set(false);
      this.cdr.markForCheck();
      if (!this.destroyed && this.canAdd()) {
        setTimeout(() => void this.initMap(), 80);
      }
    }
  }

  ngAfterViewInit(): void {
    if (!this.loading() && this.canAdd()) {
      setTimeout(() => void this.initMap(), 80);
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    try {
      this.marker?.off?.();
      this.marker?.remove?.();
      this.map?.off?.();
      this.map?.remove?.();
    } catch {}
    this.marker = null;
    this.map = null;
  }

  hasSourceOpeningTimes(): boolean {
    const hours = this.source()?.opening_times;
    return Array.isArray(hours) && hours.length > 0;
  }

  getInitials(name: string): string {
    return (name || 'VB').trim().slice(0, 2).toUpperCase();
  }

  nameTaken(): boolean {
    return this.locationsService.isDuplicateLocationName(this.name);
  }

  nameValid(): boolean {
    return Boolean(this.name.trim()) && !this.nameTaken();
  }

  phoneValid(): boolean {
    return isValidLocationPhone(this.phone);
  }

  whatsappValid(): boolean {
    return !this.whatsapp.trim() || isValidLocationPhone(this.whatsapp);
  }

  isValid(): boolean {
    return (
      this.nameValid() &&
      Boolean(this.address.trim()) &&
      Boolean(this.location) &&
      Boolean(this.selectedAreaId) &&
      this.phoneValid() &&
      (this.waSameAsPhone || this.whatsappValid())
    );
  }

  setPin(lat: number, lng: number): void {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    this.lat = lat;
    this.lng = lng;
    this.location = { type: 'Point', coordinates: [lng, lat] };
    const closest = nearestArea(this.areas(), lat, lng);
    if (closest) {
      this.selectedAreaId = closest.id;
    }
    if (this.map && this.marker) {
      this.marker.setLatLng([lat, lng]);
      this.map.setView([lat, lng], Math.max(this.map.getZoom?.() ?? 14, 14));
    }
    this.cdr.markForCheck();
  }

  async applyQuickSetup(result: QuickSetupResult): Promise<void> {
    const d = result.details;
    if (d.name) {
      this.name = d.name;
      this.touched.name = true;
    }
    if (d.address) {
      this.address = d.address;
      this.touched.address = true;
    }
    if (d.phone) {
      this.phone = d.phone;
      this.touched.phone = true;
    }
    if (d.whatsapp) {
      const sameDigits =
        this.phone &&
        d.whatsapp.replace(/[^\d]/g, '') === this.phone.replace(/[^\d]/g, '');
      this.waSameAsPhone = Boolean(sameDigits);
      this.whatsapp = sameDigits ? '' : d.whatsapp;
    }
    if (d.googleBusinessLink) {
      this.googleMapsLink = d.googleBusinessLink;
    }
    if (d.openingHours && d.openingHours.length > 0) {
      this.copyOpeningTimes = false;
      this.customOpeningHours = d.openingHours.map((h: OpeningHour) => ({ ...h }));
    }
    const matchedArea = this.locationIntelligence.matchDestinationArea(
      d.destination,
      this.areas(),
      d.verifiedPin ? { lat: d.verifiedPin.lat, lng: d.verifiedPin.lng } : null,
    );
    if (matchedArea) {
      this.selectedAreaId = matchedArea.id;
    }

    const pinTask = d.verifiedPin
      ? Promise.resolve().then(() => this.setPin(d.verifiedPin!.lat, d.verifiedPin!.lng))
      : d.address
        ? this.searchAddress(d.destination)
        : Promise.resolve();

    await Promise.all([pinTask, this.checkDuplicateBusinesses()]);
    this.cdr.markForCheck();
  }

  async checkDuplicateBusinesses(): Promise<void> {
    const trimmed = this.name.trim();
    if (trimmed.length < 3) {
      this.potentialDuplicates.set([]);
      return;
    }
    const matches = await this.locationIntelligence.findPotentialDuplicateBusinesses(trimmed, {
      city: this.areas().find((a) => a.id === this.selectedAreaId)?.name ?? null,
      excludeProviderId: this.source()?.id ?? null,
    });
    this.potentialDuplicates.set(matches);
  }

  async searchAddress(destinationHint?: string | null): Promise<void> {
    const query = this.address.trim();
    if (!query || this.searchingAddress()) return;
    this.searchingAddress.set(true);
    this.addressSearchError.set(null);
    try {
      const dest = destinationHint || this.areas().find((a) => a.id === this.selectedAreaId)?.name || null;
      const match = await this.locationIntelligence.geocodeAddress(query, dest);
      if (!match) {
        this.addressSearchError.set(this.i18n.t('PORTAL.LOCATIONS.ADDRESS_NOT_FOUND'));
        return;
      }
      this.setPin(match.lat, match.lng);
    } catch {
      this.addressSearchError.set(this.i18n.t('PORTAL.LOCATIONS.ADDRESS_NOT_FOUND'));
    } finally {
      this.searchingAddress.set(false);
      this.cdr.markForCheck();
    }
  }

  buildCreatePayload(): Record<string, any> | null {
    const src = this.source();
    const area = this.areas().find((a) => a.id === this.selectedAreaId);
    if (!src || !area || !this.location) return null;

    const copied: Record<string, any> = {};
    for (const field of COPIED_LOCATION_FIELDS) {
      const val = (src as any)[field];
      if (val !== undefined && val !== null && val !== '') {
        copied[field] = Array.isArray(val) ? [...val] : val;
      }
    }

    const logoId = typeof src.logo === 'object' && src.logo ? src.logo.id : src.logo;
    const openingTimes =
      this.copyOpeningTimes && this.hasSourceOpeningTimes()
        ? src.opening_times!.map((ot) => ({
            day: ot.day,
            opens_at: ot.opens_at || null,
            closes_at: ot.closes_at || null,
            break_from: ot.break_from || null,
            break_to: ot.break_to || null,
            closed: Boolean(ot.closed),
          }))
        : this.customOpeningHours.map((ot) => ({
            day: ot.day,
            opens_at: ot.closed ? null : ot.opens_at || '09:00',
            closes_at: ot.closed ? null : ot.closes_at || '21:00',
            break_from: null,
            break_to: null,
            closed: Boolean(ot.closed),
          }));

    return {
      ...copied,
      ...(logoId ? { logo: logoId } : {}),
      ...(this.googleMapsLink.trim() ? { google_business_link: this.googleMapsLink.trim() } : {}),
      opening_times: openingTimes,
      name: this.name.trim(),
      phone: this.phone.trim(),
      wa_number: (this.waSameAsPhone ? this.phone : this.whatsapp).trim() || null,
      address: this.address.trim(),
      city: area.name,
      area: area.id,
      location: this.location,
      status: 'published',
    };
  }

  async createLocation(): Promise<void> {
    this.touched = { name: true, address: true, area: true, phone: true };
    this.submitError.set(null);
    if (this.saving() || !this.canAdd() || !this.isValid()) return;

    const payload = this.buildCreatePayload();
    if (!payload) return;

    this.saving.set(true);
    try {
      await this.locationsService.createLocationAndVerifyActive(payload);
      // Do NOT trigger another subscription checkout — navigate straight to the newly active location's profile
      await this.router.navigate(['/app/business'], {
        replaceUrl: true,
        queryParams: { locationCreated: '1' },
      });
    } catch (err: any) {
      if (err?.message === 'NEW_LOCATION_NOT_ACTIVE') {
        this.submitError.set(this.i18n.t('PORTAL.LOCATIONS.CREATE_VERIFY_ERROR'));
      } else {
        this.submitError.set(this.errorService.toCustomerMessage(err, 'save'));
      }
    } finally {
      this.saving.set(false);
      this.cdr.markForCheck();
    }
  }

  private async initMap(): Promise<void> {
    if (this.destroyed || this.map || !this.mapContainer?.nativeElement || typeof window === 'undefined') {
      return;
    }
    try {
      const L = await this.loadLeaflet();
      if (this.destroyed || !this.mapContainer?.nativeElement) return;
      const startLat = this.lat ?? 19.3175;
      const startLng = this.lng ?? -69.5422;
      this.map = L.map(this.mapContainer.nativeElement, {
        center: [startLat, startLng],
        zoom: 13,
      });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(this.map);

      this.marker = L.marker([startLat, startLng], { draggable: true }).addTo(this.map);
      this.marker.on('dragend', () => {
        const pos = this.marker.getLatLng();
        this.setPin(pos.lat, pos.lng);
      });
      this.map.on('click', (e: any) => {
        if (e?.latlng) {
          this.setPin(e.latlng.lat, e.latlng.lng);
        }
      });
      setTimeout(() => this.map?.invalidateSize?.(), 150);
    } catch {
      // Allow manual coordinate/search fallback if map tiles fail to load
    }
  }

  private loadLeaflet(): Promise<any> {
    return new Promise((resolve, reject) => {
      if ((window as any).L) {
        resolve((window as any).L);
        return;
      }
      if (!document.getElementById('leaflet-css')) {
        const link = document.createElement('link');
        link.id = 'leaflet-css';
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(link);
      }
      const existing = document.getElementById('leaflet-js') as HTMLScriptElement | null;
      if (existing) {
        existing.addEventListener('load', () => resolve((window as any).L));
        existing.addEventListener('error', reject);
        return;
      }
      const script = document.createElement('script');
      script.id = 'leaflet-js';
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      script.onload = () => resolve((window as any).L);
      script.onerror = reject;
      document.body.appendChild(script);
    });
  }
}
