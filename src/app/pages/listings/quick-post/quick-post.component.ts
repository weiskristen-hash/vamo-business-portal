import { CommonModule } from '@angular/common';
import {
  Component,
  ChangeDetectorRef,
  EventEmitter,
  Input,
  Output,
  OnDestroy,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BusinessService } from '../../../core/services/business.service';
import { AuthService } from '../../../core/services/auth.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { PublishingAccessService } from '../../../core/services/publishing-access.service';
import {
  FLYER_MIME_TYPES,
  MAX_FLYER_BYTES,
  FlyerAnalysisMeta,
  FlyerDetails,
  normalizeFlyerDetails,
  flyerMimeMatches,
} from '../../../core/quick-post/flyer-contract';
import {
  OptimizedFlyerBundle,
  QuickPostImageMode,
  optimizeFlyerImage,
} from '../../../core/quick-post/flyer-image-optimizer';
import { FitImageComponent } from '../../../shared/components/fit-image/fit-image.component';
import {
  ImageEditorComponent,
  ImageEditorResult,
} from '../../../shared/components/image-editor/image-editor.component';

export type QuickPostImageUpdate = {
  /** Publish-ready optimized (or manually cropped) file for the listing gallery. */
  file: File;
  /** Untouched original uploaded flyer preserved for future re-cropping or full-image fallback. */
  originalFile: File;
  imageMode: QuickPostImageMode;
};

export type QuickPostSelection = QuickPostImageUpdate & {
  details: FlyerDetails;
  meta?: FlyerAnalysisMeta | null;
  /** Non-null when an active/draft listing for this provider already shares the same title & date. */
  duplicateWarning?: string | null;
  /** True when social screenshot chrome was automatically removed. */
  screenshotCropped?: boolean;
};

type QuickPostErrorCode =
  | 'invalid'
  | 'oversize'
  | 'auth'
  | 'forbidden'
  | 'rateLimited'
  | 'unreadable'
  | 'unavailable'
  | 'duplicate';

const COPY = {
  en: {
    title: 'Quick Post from a flyer',
    intro:
      'Upload a flyer or Instagram/Facebook screenshot. We crop, format it for VAMO, and fill the form below automatically.',
    choose: 'Upload flyer or screenshot',
    chooseHint: 'JPG, PNG, or WebP · Screenshots auto-cropped',
    replace: 'Change flyer',
    adjustImage: 'Adjust image',
    hideImage: 'Done',
    filledStatus: 'Flyer applied to the form below',
    filledHint: 'Review any highlighted fields, then publish.',
    consent:
      'I have permission to use this flyer and allow AI to read its event details.',
    analyze: 'Extract & fill post',
    busy: 'Reading flyer & filling form…',
    optimizing: 'Preparing your flyer…',
    previewHeading: 'Publish-ready preview',
    previewCard: 'Feed Card',
    previewDetail: 'Event Detail',
    modeAutoSquare: 'Auto-Fit 1:1',
    modeFull: 'Full Flyer',
    modeManual: 'Manual Crop',
    adjustCrop: 'Adjust crop',
    croppedBadge: 'Screenshot cropped',
    suggestedCropBadge: 'Suggested crop — adjust if needed',
    useFullScreenshot: 'Use full screenshot',
    useAutoCrop: 'Auto-crop screenshot',
    notEvent:
      'This image does not look like a single event flyer. You can still fill out the form manually below.',
    quotaNoticeSub:
      'No active subscription on this account — you can still fill the form and save a draft.',
    quotaNoticeLimit:
      'Monthly posting limit reached — you can still fill the form and save a draft.',
    quotaNoticeManager:
      'Managers can fill the form and save drafts, but only an owner can publish posts.',
    manual: 'Or skip Quick Post and fill in the form manually below.',
    errors: {
      invalid: 'Please choose a valid JPG, PNG, or WebP image up to 8 MB.',
      oversize: 'This image exceeds the 8 MB limit. Please choose a smaller file.',
      auth: 'Your session expired. Sign in again to use Quick Post.',
      forbidden: 'An active, authorized staging business profile is required to use Quick Post.',
      rateLimited: 'Too many flyer scans in a short time. Please wait a minute and try again.',
      unreadable: 'We could not read clear event text from this image. Please fill in the form below.',
      unavailable: 'Flyer analysis is temporarily unavailable. You can still fill the form manually below.',
      duplicate: 'A post with the same title and date already exists for your business',
    },
  },
  es: {
    title: 'Publicación rápida desde un flyer',
    intro:
      'Sube un flyer o captura de Instagram/Facebook. La recortamos, adaptamos para VAMO y completamos el formulario abajo.',
    choose: 'Subir flyer o captura',
    chooseHint: 'JPG, PNG o WebP · Recorte automático de capturas',
    replace: 'Cambiar flyer',
    adjustImage: 'Ajustar imagen',
    hideImage: 'Listo',
    filledStatus: 'Datos del flyer cargados en el formulario',
    filledHint: 'Revisa los campos resaltados y publica.',
    consent:
      'Tengo permiso para usar este flyer y autorizo a la IA a leer los datos del evento.',
    analyze: 'Leer y completar formulario',
    busy: 'Leyendo flyer y completando formulario…',
    optimizing: 'Preparando tu flyer…',
    previewHeading: 'Vista previa lista para publicar',
    previewCard: 'Tarjeta',
    previewDetail: 'Detalle',
    modeAutoSquare: 'Autoajuste 1:1',
    modeFull: 'Flyer completo',
    modeManual: 'Recorte manual',
    adjustCrop: 'Ajustar recorte',
    croppedBadge: 'Captura recortada',
    suggestedCropBadge: 'Recorte sugerido — ajústalo si es necesario',
    useFullScreenshot: 'Usar captura completa',
    useAutoCrop: 'Recortar captura',
    notEvent:
      'Esta imagen no parece ser un flyer de un solo evento. Puedes completar el formulario manualmente abajo.',
    quotaNoticeSub:
      'No hay suscripción activa en esta cuenta — aún puedes completar el formulario y guardar un borrador.',
    quotaNoticeLimit:
      'Alcanzaste el límite mensual — aún puedes completar el formulario y guardar un borrador.',
    quotaNoticeManager:
      'Los administradores pueden llenar el formulario y guardar borradores, pero solo un propietario puede publicar.',
    manual: 'O completa el formulario manualmente abajo.',
    errors: {
      invalid: 'Elige una imagen JPG, PNG o WebP válida de hasta 8 MB.',
      oversize: 'La imagen supera el límite de 8 MB. Elige un archivo más liviano.',
      auth: 'Tu sesión expiró. Inicia sesión de nuevo para usar Quick Post.',
      forbidden: 'Se requiere un perfil de negocio activo y autorizado en staging para usar Quick Post.',
      rateLimited: 'Demasiados análisis en poco tiempo. Espera un minuto e inténtalo de nuevo.',
      unreadable: 'No pudimos leer texto claro del evento. Completa el formulario abajo.',
      unavailable: 'El análisis no está disponible por ahora. Puedes completar el formulario manualmente abajo.',
      duplicate: 'Ya existe una publicación con el mismo título y fecha para tu negocio',
    },
  },
  fr: {
    title: 'Publication rapide depuis un flyer',
    intro:
      'Importez un flyer ou une capture Instagram/Facebook. Nous la recadrons pour VAMO et remplissons le formulaire ci-dessous.',
    choose: 'Importer un flyer ou une capture',
    chooseHint: 'JPG, PNG ou WebP · Recadrage auto des captures',
    replace: 'Changer de flyer',
    adjustImage: 'Ajuster l’image',
    hideImage: 'Terminé',
    filledStatus: 'Flyer appliqué au formulaire ci-dessous',
    filledHint: 'Vérifiez les champs surlignés puis publiez.',
    consent:
      'J’ai l’autorisation d’utiliser ce flyer et j’accepte la lecture automatique par IA.',
    analyze: 'Extraire et remplir',
    busy: 'Lecture du flyer et remplissage…',
    optimizing: 'Préparation de votre flyer…',
    previewHeading: 'Aperçu prêt à publier',
    previewCard: 'Carte fil',
    previewDetail: 'Détail',
    modeAutoSquare: 'Auto-cadre 1:1',
    modeFull: 'Flyer complet',
    modeManual: 'Recadrage manuel',
    adjustCrop: 'Recadrer',
    croppedBadge: 'Capture recadrée',
    suggestedCropBadge: 'Recadrage suggéré — ajustez si besoin',
    useFullScreenshot: 'Capture entière',
    useAutoCrop: 'Recadrer la capture',
    notEvent:
      'Cette image ne semble pas présenter un seul événement. Vous pouvez remplir le formulaire manuellement ci-dessous.',
    quotaNoticeSub:
      'Aucun abonnement actif — vous pouvez remplir le formulaire et enregistrer un brouillon.',
    quotaNoticeLimit:
      'Quota mensuel atteint — vous pouvez remplir le formulaire et enregistrer un brouillon.',
    quotaNoticeManager:
      'Les gestionnaires peuvent remplir le formulaire et enregistrer des brouillons, mais seul le propriétaire peut publier.',
    manual: 'Ou remplissez le formulaire manuellement ci-dessous.',
    errors: {
      invalid: 'Choisissez une image JPG, PNG ou WebP valide de 8 Mo maximum.',
      oversize: 'Cette image dépasse la limite de 8 Mo. Choisissez un fichier plus léger.',
      auth: 'Votre session a expiré. Reconnectez-vous pour utiliser Quick Post.',
      forbidden: 'Un profil établissement actif et autorisé en staging est requis pour utiliser Quick Post.',
      rateLimited: 'Trop d’analyses en peu de temps. Patientez une minute avant de réessayer.',
      unreadable: 'Impossible de lire clairement cet événement. Remplissez le formulaire ci-dessous.',
      unavailable: 'Analyse indisponible pour le moment. Vous pouvez remplir le formulaire manuellement.',
      duplicate: 'Une publication avec le même titre et la même date existe déjà pour votre établissement',
    },
  },
};

export function normalizeDuplicateTitle(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

@Component({
  selector: 'app-quick-post',
  standalone: true,
  imports: [CommonModule, FormsModule, FitImageComponent, ImageEditorComponent],
  template: `
    <section class="qp-panel card" aria-label="VAMO Quick Post">
      <!-- Compact Collapsed Bar once flyer has populated the form -->
      <ng-container *ngIf="applied && !showImageTools; else expandedFlow">
        <div class="qp-applied-bar">
          <img
            *ngIf="activePreviewUrl"
            [src]="activePreviewUrl"
            alt=""
            class="qp-applied-thumb"
          />
          <div class="qp-applied-copy">
            <strong>{{ c.filledStatus }}</strong>
            <span>{{ c.filledHint }}</span>
          </div>
          <div class="qp-applied-actions">
            <button type="button" class="btn btn-secondary btn-sm" (click)="showImageTools = true">
              {{ c.adjustImage }}
            </button>
            <button type="button" class="btn btn-ghost btn-sm" (click)="clearFlyer()">
              {{ c.replace }}
            </button>
          </div>
        </div>
      </ng-container>

      <ng-template #expandedFlow>
        <div class="qp-header">
          <div class="qp-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="3"></rect>
              <circle cx="8.5" cy="8.5" r="1.5"></circle>
              <polyline points="21 15 16 10 5 21"></polyline>
            </svg>
          </div>
          <div class="qp-heading-text">
            <h2>{{ c.title }}</h2>
            <p>{{ c.intro }}</p>
          </div>
        </div>

        <!-- Step 1: Upload / Dropzone -->
        <label
          *ngIf="!file"
          class="qp-upload-target"
          [class.qp-upload-target--drag]="dragOver"
          (dragover)="onDragOver($event)"
          (dragleave)="onDragLeave()"
          (drop)="onDrop($event)"
        >
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            (change)="choose($event)"
            [disabled]="busy || optimizing"
          />
          <span class="qp-upload-cta">{{ c.choose }}</span>
          <small>{{ c.chooseHint }}</small>
        </label>

        <!-- Step 2: Auto-Cropped & Formatted Publish-Ready Preview -->
        <div *ngIf="file" class="qp-media-card">
          <div class="qp-media-topbar">
            <div class="qp-media-badges">
              <span
                *ngIf="bundle?.screenshotCrop?.cropped"
                class="qp-status-pill"
                [class.qp-status-pill--warn]="bundle?.screenshotCrop?.confidence === 'medium'"
              >
                {{ bundle?.screenshotCrop?.confidence === 'medium' ? c.suggestedCropBadge : c.croppedBadge }}
              </span>
              <button
                *ngIf="canToggleScreenshotCrop"
                type="button"
                class="qp-link-btn"
                [disabled]="busy || optimizing"
                (click)="toggleAutoCrop()"
              >
                {{ autoCropEnabled ? c.useFullScreenshot : c.useAutoCrop }}
              </button>
            </div>
            <div class="qp-topbar-right">
              <button
                *ngIf="applied"
                type="button"
                class="btn btn-secondary btn-sm"
                (click)="showImageTools = false"
              >
                {{ c.hideImage }}
              </button>
              <button
                type="button"
                class="btn btn-ghost btn-sm qp-replace-btn"
                [disabled]="busy || optimizing"
                (click)="clearFlyer()"
              >
                {{ c.replace }}
              </button>
            </div>
          </div>

          <p *ngIf="optimizing" class="qp-status-note">
            <span class="spinner-inline" aria-hidden="true"></span>
            <span>{{ c.optimizing }}</span>
          </p>

          <div *ngIf="!optimizing" class="qp-preview-block">
            <div class="qp-preview-toolbar">
              <span class="qp-preview-heading">{{ c.previewHeading }}</span>
              <div class="qp-segment" role="tablist" aria-label="Preview placement">
                <button
                  type="button"
                  role="tab"
                  class="qp-seg-btn"
                  [class.active]="previewSlot === 'card'"
                  [attr.aria-selected]="previewSlot === 'card'"
                  (click)="previewSlot = 'card'"
                >
                  {{ c.previewCard }}
                </button>
                <button
                  type="button"
                  role="tab"
                  class="qp-seg-btn"
                  [class.active]="previewSlot === 'detail'"
                  [attr.aria-selected]="previewSlot === 'detail'"
                  (click)="previewSlot = 'detail'"
                >
                  {{ c.previewDetail }}
                </button>
              </div>
            </div>

            <div class="qp-preview-stage">
              <div *ngIf="previewSlot === 'card'" class="qp-card-mock">
                <div class="qp-card-mock-media">
                  <app-fit-image [src]="activePreviewUrl" alt="Event preview" class="qp-fit-img"></app-fit-image>
                </div>
                <div class="qp-card-mock-body">
                  <span class="qp-card-mock-title">{{ extractedTitle || providerName || 'VAMO' }}</span>
                  <span class="qp-card-mock-sub">{{ providerName || 'VAMO' }}</span>
                </div>
              </div>

              <div *ngIf="previewSlot === 'detail'" class="qp-detail-mock">
                <img [src]="detailPreviewUrl" alt="Event detail preview" class="qp-detail-img" />
              </div>
            </div>

            <div class="qp-format-actions">
              <button
                type="button"
                class="qp-mode-chip"
                [class.active]="imageMode === 'auto_fit_square'"
                [disabled]="!bundle"
                (click)="setImageMode('auto_fit_square')"
              >
                {{ c.modeAutoSquare }}
              </button>
              <button
                type="button"
                class="qp-mode-chip"
                [class.active]="imageMode === 'full_optimized'"
                [disabled]="!bundle"
                (click)="setImageMode('full_optimized')"
              >
                {{ c.modeFull }}
              </button>
              <button
                type="button"
                class="qp-mode-chip qp-mode-chip--crop"
                [class.active]="imageMode === 'manual_crop'"
                (click)="openCropModal()"
              >
                {{ imageMode === 'manual_crop' ? c.modeManual : c.adjustCrop }}
              </button>
            </div>
          </div>
        </div>

        <!-- Step 3: Consent & One-Tap Direct Form Population -->
        <label *ngIf="file && !applied" class="qp-confirmation">
          <input type="checkbox" [(ngModel)]="consent" [disabled]="busy || optimizing" />
          <span>{{ c.consent }}</span>
        </label>

        <button
          *ngIf="file && !applied"
          type="button"
          class="btn btn-primary qp-action-btn"
          [disabled]="busy || optimizing || !consent"
          (click)="analyze()"
        >
          <span *ngIf="busy" class="spinner-inline" aria-hidden="true"></span>
          <span>{{ busy ? c.busy : c.analyze }}</span>
        </button>

        <!-- Advisory Quota / Subscription Notice -->
        <div *ngIf="quotaWarning" class="qp-notice qp-notice--warn" role="status">
          {{ quotaWarning === 'subscription' ? c.quotaNoticeSub : (quotaWarning === 'manager_restricted' ? c.quotaNoticeManager : c.quotaNoticeLimit) }}
        </div>

        <!-- Error / Not-an-event Alert -->
        <div *ngIf="error" class="qp-notice qp-notice--error" role="alert">{{ error }}</div>

        <small *ngIf="!applied" class="qp-footer-hint">{{ c.manual }}</small>
      </ng-template>
    </section>

    <!-- Reused VAMO Image Editor Modal for Manual Crop Adjustments (preserves untouched original) -->
    <app-image-editor
      *ngIf="showCropModal && cropModalSourceFile"
      [file]="cropModalSourceFile"
      [initialMode]="'crop'"
      (applied)="onCropApplied($event)"
      (cancelled)="showCropModal = false"
    ></app-image-editor>
  `,
  styles: [`
    :host {
      display: block;
      margin-bottom: 18px;
    }

    .qp-panel {
      padding: 18px;
      display: grid;
      gap: 12px;
      background: var(--vamo-surface, #ffffff);
      border: 1px solid var(--vamo-border, #e2e8f0);
      border-radius: var(--vamo-radius-lg, 22px);
      box-shadow: var(--vamo-shadow-sm, 0 4px 12px rgba(15, 23, 42, 0.05));
    }

    .qp-applied-bar {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }

    .qp-applied-thumb {
      width: 48px;
      height: 48px;
      border-radius: 10px;
      object-fit: cover;
      border: 1px solid var(--vamo-border, #e2e8f0);
      flex-shrink: 0;
    }

    .qp-applied-copy {
      display: grid;
      gap: 2px;
      flex: 1;
      min-width: 160px;
    }

    .qp-applied-copy strong {
      font-size: 0.92rem;
      color: var(--vamo-text, #0f172a);
    }

    .qp-applied-copy span {
      font-size: 0.82rem;
      color: var(--vamo-text-muted, #475569);
    }

    .qp-applied-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .qp-header {
      display: flex;
      align-items: flex-start;
      gap: 12px;
    }

    .qp-icon {
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      flex-shrink: 0;
      border-radius: 12px;
      background: linear-gradient(135deg, var(--vamo-pink, #F93CAD), var(--vamo-purple, #8070C0));
      color: #ffffff;
    }

    .qp-heading-text {
      min-width: 0;
      flex: 1;
    }

    .qp-heading-text h2 {
      margin: 0 0 3px;
      font-size: 1.1rem;
      color: var(--vamo-text, #0f172a);
    }

    .qp-heading-text p {
      margin: 0;
      font-size: 0.88rem;
      color: var(--vamo-text-muted, #475569);
      line-height: 1.42;
    }

    .qp-upload-target {
      position: relative;
      display: grid;
      place-items: center;
      text-align: center;
      gap: 5px;
      min-height: 98px;
      padding: 18px 14px;
      border: 2px dashed var(--vamo-pink-border, rgba(249, 60, 173, 0.45));
      border-radius: var(--vamo-radius-md, 14px);
      background: var(--vamo-surface-subtle, #f8fafc);
      cursor: pointer;
      color: var(--vamo-text, #0f172a);
      transition: border-color 0.15s ease, background 0.15s ease;
    }

    .qp-upload-target:hover,
    .qp-upload-target--drag {
      border-color: var(--vamo-pink, #F93CAD);
      background: var(--vamo-pink-light, rgba(249, 60, 173, 0.06));
    }

    .qp-upload-target input {
      position: absolute;
      inset: 0;
      opacity: 0;
      width: 100%;
      height: 100%;
      cursor: pointer;
    }

    .qp-upload-cta {
      font-weight: 700;
      font-size: 0.95rem;
      color: var(--vamo-pink, #F93CAD);
    }

    .qp-upload-target small,
    .qp-footer-hint {
      font-size: 0.8rem;
      color: var(--vamo-text-muted, #475569);
    }

    .qp-media-card {
      display: grid;
      gap: 10px;
      padding: 12px;
      border-radius: var(--vamo-radius-md, 14px);
      background: var(--vamo-surface-subtle, #f8fafc);
      border: 1px solid var(--vamo-border, #e2e8f0);
    }

    .qp-media-topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .qp-media-badges,
    .qp-topbar-right {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }

    .qp-status-pill {
      font-size: 0.75rem;
      font-weight: 600;
      padding: 3px 9px;
      border-radius: 999px;
      background: rgba(16, 185, 129, 0.12);
      color: #047857;
    }

    .qp-status-pill--warn {
      background: rgba(245, 158, 11, 0.16);
      color: #92400e;
    }

    .qp-link-btn {
      background: none;
      border: none;
      padding: 2px 4px;
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--vamo-purple, #8070C0);
      text-decoration: underline;
      cursor: pointer;
    }

    .qp-replace-btn {
      min-height: 34px;
      padding: 4px 10px;
      font-size: 0.8rem;
    }

    .qp-status-note {
      margin: 0;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 0.86rem;
      color: var(--vamo-text-muted, #475569);
    }

    .qp-preview-block {
      display: grid;
      gap: 10px;
    }

    .qp-preview-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }

    .qp-preview-heading {
      font-size: 0.76rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--vamo-text-muted, #475569);
    }

    .qp-segment {
      display: inline-flex;
      padding: 3px;
      border-radius: 999px;
      background: var(--vamo-border, #e2e8f0);
      gap: 2px;
    }

    .qp-seg-btn {
      border: none;
      background: transparent;
      color: var(--vamo-text-muted, #475569);
      font-size: 0.78rem;
      font-weight: 600;
      padding: 5px 12px;
      min-height: 30px;
      border-radius: 999px;
      cursor: pointer;
    }

    .qp-seg-btn.active {
      background: #ffffff;
      color: var(--vamo-text, #0f172a);
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12);
    }

    .qp-preview-stage {
      display: flex;
      justify-content: center;
      align-items: center;
      padding: 10px;
      border-radius: 12px;
      background: #0f172a;
    }

    .qp-card-mock {
      width: 100%;
      max-width: 220px;
      border-radius: 16px;
      overflow: hidden;
      background: linear-gradient(160deg, #12122a 0%, #1d0c1c 100%);
      border: 1px solid rgba(255, 255, 255, 0.1);
      box-shadow: 0 10px 24px rgba(0, 0, 0, 0.35);
    }

    .qp-card-mock-media {
      width: 100%;
      aspect-ratio: 1 / 1;
      overflow: hidden;
      background: #16162a;
    }

    .qp-fit-img {
      display: block;
      width: 100%;
      height: 100%;
    }

    .qp-card-mock-body {
      padding: 9px 11px;
      display: grid;
      gap: 2px;
    }

    .qp-card-mock-title {
      font-size: 0.82rem;
      font-weight: 700;
      color: #fe397f;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .qp-card-mock-sub {
      font-size: 0.72rem;
      color: rgba(255, 255, 255, 0.72);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .qp-detail-mock {
      width: 100%;
      max-width: 280px;
      max-height: 290px;
      display: flex;
      justify-content: center;
      align-items: center;
      overflow: hidden;
      border-radius: 12px;
    }

    .qp-detail-img {
      display: block;
      max-width: 100%;
      max-height: 290px;
      width: auto;
      height: auto;
      object-fit: contain;
      border-radius: 10px;
    }

    .qp-format-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .qp-mode-chip {
      flex: 1 1 auto;
      min-height: 38px;
      padding: 7px 12px;
      border-radius: 999px;
      border: 1px solid var(--vamo-border, #e2e8f0);
      background: #ffffff;
      color: var(--vamo-text, #0f172a);
      font-size: 0.82rem;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .qp-mode-chip.active {
      background: var(--vamo-pink, #F93CAD);
      border-color: var(--vamo-pink, #F93CAD);
      color: #ffffff;
    }

    .qp-mode-chip--crop:not(.active) {
      border-color: var(--vamo-purple, #8070C0);
      color: var(--vamo-purple, #8070C0);
    }

    .qp-confirmation {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      line-height: 1.42;
      font-size: 0.86rem;
      color: var(--vamo-text, #0f172a);
      cursor: pointer;
    }

    .qp-confirmation input {
      width: 18px;
      height: 18px;
      margin-top: 2px;
      flex-shrink: 0;
      accent-color: var(--vamo-pink, #F93CAD);
    }

    .qp-action-btn {
      width: 100%;
      min-height: 46px;
      font-size: 0.95rem;
    }

    .qp-notice {
      padding: 11px 13px;
      border-radius: 10px;
      font-size: 0.86rem;
      line-height: 1.45;
    }

    .qp-notice--error {
      background: rgba(239, 68, 68, 0.1);
      border: 1px solid rgba(239, 68, 68, 0.3);
      color: #b91c1c;
    }

    .qp-notice--warn {
      background: rgba(245, 158, 11, 0.12);
      border: 1px solid rgba(245, 158, 11, 0.35);
      color: #92400e;
    }

    @media (max-width: 640px) {
      .qp-panel {
        padding: 14px;
      }

      .qp-format-actions {
        display: grid;
        grid-template-columns: 1fr 1fr;
      }

      .qp-mode-chip--crop {
        grid-column: 1 / -1;
      }
    }
  `],
})
export class QuickPostComponent implements OnDestroy {
  @Input() today = '';
  @Input() providerName = '';
  @Output() selected = new EventEmitter<QuickPostSelection>();
  @Output() imageChanged = new EventEmitter<QuickPostImageUpdate>();

  private readonly auth = inject(AuthService);
  private readonly business = inject(BusinessService);
  private readonly publishingAccess = inject(PublishingAccessService);
  private readonly i18n = inject(I18nService);
  private readonly cdr = inject(ChangeDetectorRef);

  /** Untouched original uploaded file. */
  file: File | null = null;
  bundle: OptimizedFlyerBundle | null = null;
  manualCropFile: File | null = null;
  imageMode: QuickPostImageMode = 'auto_fit_square';
  previewSlot: 'card' | 'detail' = 'card';
  autoCropEnabled = true;
  detectedScreenshot = false;
  showCropModal = false;
  applied = false;
  showImageTools = false;
  extractedTitle = '';

  preview = '';
  squarePreviewUrl = '';
  detailVariantUrl = '';
  manualCropUrl = '';

  details: FlyerDetails | null = null;
  meta: FlyerAnalysisMeta | null = null;
  consent = false;
  busy = false;
  optimizing = false;
  dragOver = false;
  error = '';
  quotaWarning: 'subscription' | 'quota' | 'manager_restricted' | null = null;

  private controller: AbortController | null = null;
  private version = 0;

  get c() {
    return COPY[this.i18n.lang()];
  }

  get canToggleScreenshotCrop(): boolean {
    return this.detectedScreenshot;
  }

  get cropModalSourceFile(): File | null {
    if (!this.file) return null;
    return this.autoCropEnabled && this.bundle?.screenshotCrop.cropped
      ? this.bundle.isolatedFile
      : this.file;
  }

  get activeOutputFile(): File | null {
    if (!this.file) return null;
    if (this.imageMode === 'manual_crop' && this.manualCropFile) return this.manualCropFile;
    if (this.imageMode === 'auto_fit_square' && this.bundle) return this.bundle.variants.squareCard.file;
    if (this.imageMode === 'full_optimized' && this.bundle) return this.bundle.variants.detailHero.file;
    return this.file;
  }

  get activePreviewUrl(): string {
    if (this.imageMode === 'manual_crop' && this.manualCropUrl) return this.manualCropUrl;
    if (this.imageMode === 'auto_fit_square' && this.squarePreviewUrl) return this.squarePreviewUrl;
    if (this.imageMode === 'full_optimized' && this.detailVariantUrl) return this.detailVariantUrl;
    return this.preview;
  }

  get detailPreviewUrl(): string {
    if (this.imageMode === 'manual_crop' && this.manualCropUrl) return this.manualCropUrl;
    return this.detailVariantUrl || this.preview;
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (!this.busy && !this.optimizing) this.dragOver = true;
  }

  onDragLeave(): void {
    this.dragOver = false;
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver = false;
    const dropped = event.dataTransfer?.files?.[0];
    if (dropped) {
      void this.selectFile(dropped);
    }
  }

  async choose(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) {
      await this.selectFile(file);
    }
  }

  async selectFile(file: File): Promise<void> {
    if (!file || this.busy) return;
    const version = ++this.version;
    this.reset();
    if (file.size > MAX_FLYER_BYTES) {
      this.setError('oversize');
      this.cdr.markForCheck();
      return;
    }
    if (!FLYER_MIME_TYPES.includes(file.type as typeof FLYER_MIME_TYPES[number])) {
      this.setError('invalid');
      this.cdr.markForCheck();
      return;
    }
    try {
      const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
      if (version !== this.version) return;
      if (!flyerMimeMatches(head, file.type)) {
        this.setError('invalid');
        return;
      }
      this.file = file;
      this.preview = URL.createObjectURL(file);
      this.autoCropEnabled = true;
      await this.runOptimization(file, version, true);
      void this.checkAdvisoryQuota(version);
    } catch {
      if (version === this.version) this.setError('invalid');
    } finally {
      this.cdr.markForCheck();
    }
  }

  async toggleAutoCrop(): Promise<void> {
    if (!this.file || this.busy || this.optimizing) return;
    this.autoCropEnabled = !this.autoCropEnabled;
    const version = this.version;
    await this.runOptimization(this.file, version, this.autoCropEnabled);
    if (this.applied) {
      this.emitImageUpdate();
    }
  }

  private async runOptimization(file: File, version: number, autoCrop: boolean): Promise<void> {
    this.optimizing = true;
    this.cdr.markForCheck();
    try {
      const optimized = await optimizeFlyerImage(file, { autoCrop });
      if (version !== this.version) return;
      this.revokeUrl(this.squarePreviewUrl);
      this.revokeUrl(this.detailVariantUrl);
      this.bundle = optimized;
      if (autoCrop && optimized.screenshotCrop.cropped) {
        this.detectedScreenshot = true;
      }
      this.imageMode = optimized.recommendedMode;
      this.squarePreviewUrl = URL.createObjectURL(optimized.variants.squareCard.file);
      this.detailVariantUrl = URL.createObjectURL(optimized.variants.detailHero.file);
    } catch {
      if (version !== this.version) return;
      this.bundle = null;
      this.imageMode = 'full_optimized';
    } finally {
      if (version === this.version) {
        this.optimizing = false;
        this.cdr.markForCheck();
      }
    }
  }

  setImageMode(mode: 'auto_fit_square' | 'full_optimized'): void {
    this.imageMode = mode;
    if (this.applied) {
      this.emitImageUpdate();
    }
    this.cdr.markForCheck();
  }

  openCropModal(): void {
    if (!this.file) return;
    this.showCropModal = true;
    this.cdr.markForCheck();
  }

  onCropApplied(result: ImageEditorResult): void {
    this.showCropModal = false;
    if (result.mode === 'full') {
      this.imageMode = 'full_optimized';
      if (this.applied) this.emitImageUpdate();
      this.cdr.markForCheck();
      return;
    }
    this.revokeUrl(this.manualCropUrl);
    this.manualCropFile = result.file;
    this.manualCropUrl = URL.createObjectURL(result.file);
    this.imageMode = 'manual_crop';
    if (this.applied) this.emitImageUpdate();
    this.cdr.markForCheck();
  }

  clearFlyer(): void {
    ++this.version;
    this.controller?.abort();
    this.controller = null;
    this.busy = false;
    this.optimizing = false;
    this.reset();
    this.cdr.markForCheck();
  }

  async analyze(): Promise<void> {
    if (!this.file || !this.consent || this.busy || this.optimizing) return;
    const version = this.version;
    const originalFile = this.file;
    // Send isolated high-resolution flyer for accurate OCR (strips IG/FB UI chrome!)
    const ocrUploadFile = this.bundle?.ocrFile ?? this.bundle?.variants.detailHero.file ?? originalFile;
    const controller = new AbortController();
    this.controller = controller;
    this.busy = true;
    this.error = '';
    this.details = null;
    this.meta = null;
    this.cdr.markForCheck();
    try {
      let token: string | null = null;
      try {
        token = await this.auth.getToken();
      } catch {
        if (version === this.version) this.setError('auth');
        return;
      }
      if (!token || controller.signal.aborted) {
        if (version === this.version) this.setError('auth');
        return;
      }
      // Read bytes into memory first so mobile Android content:// File handles never fail
      const payloadBytes = await ocrUploadFile.arrayBuffer();
      if (version !== this.version || controller.signal.aborted) return;
      const r = await fetch('/api/quick-post/analyze', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': ocrUploadFile.type || 'image/jpeg',
          'X-VAMO-Language': this.i18n.lang(),
        },
        body: payloadBytes,
        signal: controller.signal,
      });
      if (!r.ok) {
        if (version !== this.version) return;
        const errBody = (await r.json().catch(() => null)) as { error?: string } | null;
        const errCode = errBody?.error;
        if (r.status === 401) this.setError('auth');
        else if (r.status === 403 && errCode !== 'invalid_origin') this.setError('forbidden');
        else if (r.status === 413) this.setError('oversize');
        else if (r.status === 415) this.setError('invalid');
        else if (r.status === 422) this.setError('unreadable');
        else if (r.status === 429) this.setError('rateLimited');
        else this.setError('unavailable');
        return;
      }
      const body = await r.json();
      if (version !== this.version) return;
      const details = normalizeFlyerDetails(body.details);
      this.details = details;
      this.meta = body.meta ?? null;

      if (!details.isEvent) {
        this.error = this.c.notEvent;
        return;
      }

      // Check for potential duplicate (non-blocking warning passed directly to the editor)
      const duplicateWarning = await this.findDuplicateWarning(details, version);
      if (version !== this.version) return;

      this.extractedTitle = details.name || '';
      this.applied = true;
      this.showImageTools = false;
      this.selected.emit({
        file: this.activeOutputFile || originalFile,
        originalFile,
        imageMode: this.imageMode,
        details,
        meta: this.meta,
        duplicateWarning,
        screenshotCropped: Boolean(this.bundle?.screenshotCrop?.cropped),
      });
    } catch {
      if (version === this.version) this.setError('unavailable');
    } finally {
      if (version === this.version) {
        this.busy = false;
        this.controller = null;
        this.cdr.markForCheck();
      }
    }
  }

  private emitImageUpdate(): void {
    if (!this.file) return;
    this.imageChanged.emit({
      file: this.activeOutputFile || this.file,
      originalFile: this.file,
      imageMode: this.imageMode,
    });
  }

  private async findDuplicateWarning(details: FlyerDetails, version: number): Promise<string | null> {
    const provider = this.auth.currentUser?.provider_link?.id;
    if (!provider || !details.name || !details.startDate) return null;
    try {
      const events = await this.business.getEventsForProvider(provider);
      if (version !== this.version) return null;
      const targetName = normalizeDuplicateTitle(details.name);
      const match = events.find(
        (event) =>
          event.status !== 'archived' &&
          normalizeDuplicateTitle(event.name || '') === targetName &&
          String(event.startDate || '').slice(0, 10) === details.startDate,
      );
      if (match) {
        return `${this.c.errors.duplicate} ("${match.name}", ${details.startDate}).`;
      }
    } catch {
      // Non-blocking: editor validation and user review still protect publishing
    }
    return null;
  }

  private async checkAdvisoryQuota(version: number): Promise<void> {
    const email = this.auth.currentUser?.email;
    const providerId = this.auth.currentUser?.provider_link?.id;
    if (!email || !providerId) return;
    try {
      const access = await this.publishingAccess.check(email, providerId);
      if (version !== this.version) return;
      this.quotaWarning = access.allowed ? null : access.reason;
      this.cdr.markForCheck();
    } catch {
      // Advisory only; authoritative check remains enforced in ListingEditorComponent.executeSave
    }
  }

  private setError(code: QuickPostErrorCode): void {
    this.error = this.c.errors[code];
  }

  private revokeUrl(url: string): void {
    if (url) {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }
  }

  private reset(): void {
    this.revokeUrl(this.preview);
    this.revokeUrl(this.squarePreviewUrl);
    this.revokeUrl(this.detailVariantUrl);
    this.revokeUrl(this.manualCropUrl);
    this.preview = '';
    this.squarePreviewUrl = '';
    this.detailVariantUrl = '';
    this.manualCropUrl = '';
    this.file = null;
    this.bundle = null;
    this.manualCropFile = null;
    this.imageMode = 'auto_fit_square';
    this.previewSlot = 'card';
    this.autoCropEnabled = true;
    this.detectedScreenshot = false;
    this.showCropModal = false;
    this.applied = false;
    this.showImageTools = false;
    this.extractedTitle = '';
    this.details = null;
    this.meta = null;
    this.consent = false;
    this.error = '';
    this.quotaWarning = null;
  }

  ngOnDestroy(): void {
    ++this.version;
    this.controller?.abort();
    this.reset();
  }
}
