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
import { EVENT_CATEGORIES, PRICE_UNITS } from '../../../core/models/event.model';
import {
  FLYER_MIME_TYPES,
  MAX_FLYER_BYTES,
  FlyerAnalysisMeta,
  FlyerDetails,
  FlyerFieldKey,
  normalizeFlyerDetails,
  missingFlyerFields,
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

export type QuickPostSelection = {
  /** Publish-ready optimized (or manually cropped) file for the listing gallery. */
  file: File;
  /** Untouched original uploaded flyer preserved for future re-cropping or full-image fallback. */
  originalFile: File;
  imageMode: QuickPostImageMode;
  useVenueAsAddress: boolean;
  details: FlyerDetails;
  meta?: FlyerAnalysisMeta | null;
};

type QuickPostErrorCode =
  | 'invalid'
  | 'oversize'
  | 'auth'
  | 'pilot'
  | 'rateLimited'
  | 'unreadable'
  | 'unavailable'
  | 'duplicate'
  | 'checkFailed';

const COPY = {
  en: {
    badge: 'Staging Pilot',
    title: 'Quick Post from a flyer',
    intro:
      'Upload your event flyer. We optimize the image for VAMO web & mobile and extract key event details for your review.',
    choose: 'Choose or drop event flyer',
    replace: 'Replace flyer',
    consent:
      'I have permission to use this flyer and allow it to be sent to our AI service to read event details.',
    analyze: 'Read flyer details',
    busy: 'Reading flyer…',
    optimizing: 'Optimizing flyer formats…',
    previewHeading: 'Publish-ready image preview',
    previewCard: 'Feed Card (1:1)',
    previewDetail: 'Event Detail',
    modeAutoSquare: 'Auto-Fit 1:1',
    modeFull: 'Full Flyer',
    modeManual: 'Manual Crop',
    adjustCrop: 'Adjust crop',
    originalPreserved: 'Original preserved',
    orientationPortrait: 'Portrait',
    orientationLandscape: 'Landscape',
    orientationSquare: 'Square',
    review: 'Review extracted details',
    uncertainBanner: 'Please verify highlighted fields — some details were missing or unclear on the flyer.',
    uncertainTag: 'Check flyer',
    requiredTag: 'Required',
    name: 'Event title',
    description: 'Description',
    category: 'Category',
    date: 'Date',
    start: 'Start time',
    end: 'End time (optional)',
    priceType: 'Admission',
    free: 'Free',
    paid: 'Paid',
    contact: 'Contact for price',
    price: 'Price',
    currency: 'Currency',
    select: 'Select or confirm',
    priceUnit: 'Price covers',
    per_person: 'Per person',
    per_group: 'Per group',
    per_week: 'Per week',
    per_month: 'Per month',
    venue: 'Venue / location on flyer',
    venuePlaceholder: 'Venue name or address from flyer',
    useVenueAsAddress: 'Use flyer venue as event address in the post editor',
    providerContext: 'Business profile',
    reviewVenue: 'Confirm the location matches your event and verify the map pin in the editor.',
    confirm: 'I verified the event title, date, time, location, admission, and image preview.',
    use: 'Fill post form',
    missing: 'Complete all required fields before continuing. Past dates cannot be imported.',
    notEvent:
      'This image does not appear to describe a single upcoming event. Create your post manually below.',
    quotaNoticeSub:
      'No active subscription detected on this staging account. You can still fill the editor and save a draft; publishing will prompt for a plan.',
    quotaNoticeLimit:
      'Your active monthly posting limit is reached. You can still fill the editor and save a draft; publishing will require an add-on post or plan upgrade.',
    manual: 'You can skip Quick Post and use the standard post editor below anytime.',
    errors: {
      invalid: 'Choose a valid JPG, PNG, or WebP flyer image up to 8 MB.',
      oversize: 'This flyer exceeds the 8 MB upload limit. Please choose a smaller file.',
      auth: 'Your staging session expired. Sign in again to analyze flyers.',
      pilot: 'Quick Post is currently limited to approved staging pilot accounts.',
      rateLimited: 'Too many flyer scans in a short period. Please wait a minute and try again.',
      unreadable: 'We could not read clear event text from this flyer. Please fill in the form manually.',
      unavailable: 'Flyer analysis is temporarily unavailable. You can still create your post manually below.',
      duplicate: 'A post with the same title and date already exists for your business',
      checkFailed: 'Could not verify existing posts for duplicates. Please use the standard editor below.',
    },
  },
  es: {
    badge: 'Piloto Staging',
    title: 'Publicación rápida desde un flyer',
    intro:
      'Sube el flyer de tu evento. Optimizamos la imagen para VAMO web y móvil y extraemos los datos para tu revisión.',
    choose: 'Elegir o arrastrar flyer',
    replace: 'Cambiar flyer',
    consent:
      'Tengo permiso para usar este flyer y autorizo enviarlo a nuestro servicio de IA para leer los detalles.',
    analyze: 'Leer datos del flyer',
    busy: 'Leyendo flyer…',
    optimizing: 'Optimizando formatos de imagen…',
    previewHeading: 'Vista previa lista para publicar',
    previewCard: 'Tarjeta (1:1)',
    previewDetail: 'Detalle del evento',
    modeAutoSquare: 'Autoajuste 1:1',
    modeFull: 'Flyer completo',
    modeManual: 'Recorte manual',
    adjustCrop: 'Ajustar recorte',
    originalPreserved: 'Original conservado',
    orientationPortrait: 'Vertical',
    orientationLandscape: 'Horizontal',
    orientationSquare: 'Cuadrado',
    review: 'Revisar datos extraídos',
    uncertainBanner: 'Verifica los campos resaltados: algunos datos faltaban o no estaban claros en el flyer.',
    uncertainTag: 'Verificar',
    requiredTag: 'Obligatorio',
    name: 'Título del evento',
    description: 'Descripción',
    category: 'Categoría',
    date: 'Fecha',
    start: 'Hora de inicio',
    end: 'Hora de fin (opcional)',
    priceType: 'Entrada',
    free: 'Gratis',
    paid: 'De pago',
    contact: 'Consultar precio',
    price: 'Precio',
    currency: 'Moneda',
    select: 'Seleccionar o confirmar',
    priceUnit: 'Precio por',
    per_person: 'Persona',
    per_group: 'Grupo',
    per_week: 'Semana',
    per_month: 'Mes',
    venue: 'Lugar / ubicación en el flyer',
    venuePlaceholder: 'Nombre del lugar o dirección del flyer',
    useVenueAsAddress: 'Usar el lugar del flyer como dirección del evento en el editor',
    providerContext: 'Perfil del negocio',
    reviewVenue: 'Confirma que el lugar corresponde a tu evento y revisa el pin del mapa en el editor.',
    confirm: 'Verifiqué el título, fecha, hora, ubicación, entrada y la vista previa de la imagen.',
    use: 'Completar formulario',
    missing: 'Completa todos los campos obligatorios. No se pueden importar fechas pasadas.',
    notEvent:
      'Esta imagen no parece describir un solo evento futuro. Crea tu publicación manualmente abajo.',
    quotaNoticeSub:
      'No hay una suscripción activa en esta cuenta. Puedes completar el editor y guardar un borrador; publicar requerirá un plan.',
    quotaNoticeLimit:
      'Alcanzaste el límite mensual de publicaciones. Puedes guardar un borrador; publicar requerirá un paquete adicional o cambio de plan.',
    manual: 'Puedes omitir Quick Post y usar el editor normal abajo en cualquier momento.',
    errors: {
      invalid: 'Elige una imagen JPG, PNG o WebP válida de hasta 8 MB.',
      oversize: 'El archivo supera el límite de 8 MB. Elige una imagen más liviana.',
      auth: 'Tu sesión de staging expiró. Inicia sesión de nuevo para analizar flyers.',
      pilot: 'Quick Post está habilitado solo para cuentas piloto aprobadas en staging.',
      rateLimited: 'Demasiados análisis en poco tiempo. Espera un minuto e inténtalo de nuevo.',
      unreadable: 'No pudimos leer texto claro del evento en este flyer. Completa el formulario manualmente.',
      unavailable: 'El análisis no está disponible por ahora. Puedes crear la publicación manualmente abajo.',
      duplicate: 'Ya existe una publicación con el mismo título y fecha para tu negocio',
      checkFailed: 'No se pudo comprobar duplicados. Usa el editor normal de abajo.',
    },
  },
  fr: {
    badge: 'Pilote Staging',
    title: 'Publication rapide depuis un flyer',
    intro:
      'Importez votre flyer. Nous optimisons l’image pour VAMO web et mobile et extrayons les informations pour vérification.',
    choose: 'Choisir ou déposer un flyer',
    replace: 'Changer de flyer',
    consent:
      'Je dispose des droits sur ce flyer et j’autorise son envoi à notre service IA pour lire les détails.',
    analyze: 'Lire les infos du flyer',
    busy: 'Analyse du flyer…',
    optimizing: 'Optimisation des formats d’image…',
    previewHeading: 'Aperçu prêt à publier',
    previewCard: 'Carte fil (1:1)',
    previewDetail: 'Détail événement',
    modeAutoSquare: 'Auto-cadre 1:1',
    modeFull: 'Flyer complet',
    modeManual: 'Recadrage manuel',
    adjustCrop: 'Recadrer',
    originalPreserved: 'Original conservé',
    orientationPortrait: 'Portrait',
    orientationLandscape: 'Paysage',
    orientationSquare: 'Carré',
    review: 'Vérifier les informations extraites',
    uncertainBanner: 'Vérifiez les champs surlignés : certaines informations étaient absentes ou incertaines sur le flyer.',
    uncertainTag: 'À vérifier',
    requiredTag: 'Requis',
    name: 'Titre de l’événement',
    description: 'Description',
    category: 'Catégorie',
    date: 'Date',
    start: 'Heure de début',
    end: 'Heure de fin (facultative)',
    priceType: 'Entrée',
    free: 'Gratuite',
    paid: 'Payante',
    contact: 'Contacter pour le prix',
    price: 'Prix',
    currency: 'Devise',
    select: 'Sélectionner ou confirmer',
    priceUnit: 'Prix par',
    per_person: 'Personne',
    per_group: 'Groupe',
    per_week: 'Semaine',
    per_month: 'Mois',
    venue: 'Lieu sur le flyer',
    venuePlaceholder: 'Nom du lieu ou adresse figurant sur le flyer',
    useVenueAsAddress: 'Utiliser le lieu du flyer comme adresse dans l’éditeur',
    providerContext: 'Profil établissement',
    reviewVenue: 'Confirmez le lieu et vérifiez le repère sur la carte dans l’éditeur.',
    confirm: 'J’ai vérifié le titre, la date, les horaires, le lieu, le tarif et l’aperçu image.',
    use: 'Remplir le formulaire',
    missing: 'Complétez tous les champs obligatoires. Les dates passées ne peuvent pas être importées.',
    notEvent:
      'Ce flyer ne semble pas décrire un seul événement à venir. Créez la publication manuellement ci-dessous.',
    quotaNoticeSub:
      'Aucun abonnement actif sur ce compte staging. Vous pouvez enregistrer un brouillon ; la publication nécessitera un forfait.',
    quotaNoticeLimit:
      'Votre quota mensuel de publications est atteint. Vous pouvez enregistrer un brouillon ; la publication nécessitera une option supplémentaire.',
    manual: 'Vous pouvez ignorer Quick Post et utiliser l’éditeur standard ci-dessous.',
    errors: {
      invalid: 'Choisissez une image JPG, PNG ou WebP valide de 8 Mo maximum.',
      oversize: 'Ce fichier dépasse la limite de 8 Mo. Choisissez un fichier plus léger.',
      auth: 'Votre session staging a expiré. Reconnectez-vous pour analyser un flyer.',
      pilot: 'Quick Post est limité aux comptes pilotes autorisés en staging.',
      rateLimited: 'Trop d’analyses en peu de temps. Patientez une minute avant de réessayer.',
      unreadable: 'Impossible de lire clairement le texte de cet événement. Saisissez les champs manuellement.',
      unavailable: 'Analyse indisponible pour le moment. Vous pouvez créer votre publication manuellement.',
      duplicate: 'Une publication avec le même titre et la même date existe déjà pour votre établissement',
      checkFailed: 'Impossible de vérifier les doublons. Utilisez l’éditeur standard ci-dessous.',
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
      <div class="qp-header">
        <div class="qp-icon" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="3"></rect>
            <circle cx="8.5" cy="8.5" r="1.5"></circle>
            <polyline points="21 15 16 10 5 21"></polyline>
          </svg>
        </div>
        <div class="qp-heading-text">
          <div class="qp-title-row">
            <h2>{{ c.title }}</h2>
            <span class="qp-badge">{{ c.badge }}</span>
          </div>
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
        <small>JPG · PNG · WebP · Max 8 MB</small>
      </label>

      <!-- Step 1B: Uploaded Flyer & Deterministic Publish-Ready Preview -->
      <div *ngIf="file" class="qp-media-card">
        <div class="qp-media-topbar">
          <div class="qp-media-meta">
            <strong class="qp-filename">{{ file.name }}</strong>
            <span class="qp-dim-pill" *ngIf="bundle">
              {{ orientationLabel }} {{ bundle.originalWidth }}×{{ bundle.originalHeight }}
              → {{ activeVariantDims }} ({{ activeVariantKb }} KB)
            </span>
            <span class="qp-preserved-pill">{{ c.originalPreserved }}</span>
          </div>
          <button
            type="button"
            class="btn btn-ghost btn-sm qp-replace-btn"
            [disabled]="busy || optimizing"
            (click)="clearFlyer()"
          >
            {{ c.replace }}
          </button>
        </div>

        <p *ngIf="optimizing" class="qp-status-note">{{ c.optimizing }}</p>

        <!-- Publish-Ready Preview (1:1 Feed Card + Event Detail) & Mode Switcher -->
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
                <app-fit-image [src]="activePreviewUrl" [alt]="file.name" class="qp-fit-img"></app-fit-image>
              </div>
              <div class="qp-card-mock-body">
                <span class="qp-card-mock-title">{{ details?.name || file.name }}</span>
                <span class="qp-card-mock-sub">{{ providerName || 'VAMO' }}</span>
              </div>
            </div>

            <div *ngIf="previewSlot === 'detail'" class="qp-detail-mock">
              <img [src]="detailPreviewUrl" [alt]="file.name" class="qp-detail-img" />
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

      <!-- Consent & Analyze Trigger -->
      <label *ngIf="file && !details" class="qp-confirmation">
        <input type="checkbox" [(ngModel)]="consent" [disabled]="busy || optimizing" />
        <span>{{ c.consent }}</span>
      </label>

      <button
        *ngIf="file && !details"
        type="button"
        class="btn btn-primary qp-action-btn"
        [disabled]="busy || optimizing || !consent"
        (click)="analyze()"
      >
        <span *ngIf="busy" class="spinner-inline" aria-hidden="true"></span>
        <span>{{ busy ? c.busy : c.analyze }}</span>
      </button>

      <!-- Quota / Subscription Advisory Banner -->
      <div *ngIf="quotaWarning" class="qp-notice qp-notice--warn" role="status">
        {{ quotaWarning === 'subscription' ? c.quotaNoticeSub : c.quotaNoticeLimit }}
      </div>

      <!-- Error Alert -->
      <div *ngIf="error" class="qp-notice qp-notice--error" role="alert">{{ error }}</div>

      <!-- Step 2: Review Extracted Fields -->
      <div *ngIf="details as d" class="qp-review-section">
        <ng-container *ngIf="d.isEvent; else notEvent">
          <div class="qp-review-header">
            <h3>{{ c.review }}</h3>
            <span *ngIf="meta" class="qp-meta-chip">
              {{ meta.model }} · {{ (meta.processingMs / 1000) | number:'1.1-1' }}s<ng-container *ngIf="meta.estimatedCostUsd !== null"> · ~\${{ meta.estimatedCostUsd | number:'1.4-4' }}</ng-container>
            </span>
          </div>

          <div *ngIf="hasUncertainOrMissing" class="qp-notice qp-notice--warn" role="status">
            <strong>{{ c.uncertainBanner }}</strong>
            <span *ngIf="d.notes" class="qp-notes-detail">{{ d.notes }}</span>
          </div>

          <div class="qp-review-grid" (input)="confirmed = false" (change)="confirmed = false">
            <label class="qp-field qp-field--wide" [class.qp-field--missing]="isMissing('name')" [class.qp-field--uncertain]="isUncertain('name')">
              <span class="qp-label-row">
                <span>{{ c.name }}</span>
                <span *ngIf="isMissing('name')" class="qp-tag qp-tag--req">{{ c.requiredTag }}</span>
                <span *ngIf="!isMissing('name') && isUncertain('name')" class="qp-tag qp-tag--warn">{{ c.uncertainTag }}</span>
              </span>
              <input class="form-control" [(ngModel)]="d.name" maxlength="100" required />
            </label>

            <label class="qp-field" [class.qp-field--missing]="isMissing('category')" [class.qp-field--uncertain]="isUncertain('category')">
              <span class="qp-label-row">
                <span>{{ c.category }}</span>
                <span *ngIf="isMissing('category')" class="qp-tag qp-tag--req">{{ c.requiredTag }}</span>
                <span *ngIf="!isMissing('category') && isUncertain('category')" class="qp-tag qp-tag--warn">{{ c.uncertainTag }}</span>
              </span>
              <select class="form-control" [(ngModel)]="d.category">
                <option [ngValue]="null">{{ c.select }}</option>
                <option *ngFor="let cat of categories" [value]="cat.value">
                  {{ categoryLabel(cat.value, cat.label) }}
                </option>
              </select>
            </label>

            <label class="qp-field" [class.qp-field--missing]="isMissing('startDate')" [class.qp-field--uncertain]="isUncertain('startDate')">
              <span class="qp-label-row">
                <span>{{ c.date }}</span>
                <span *ngIf="isMissing('startDate')" class="qp-tag qp-tag--req">{{ c.requiredTag }}</span>
                <span *ngIf="!isMissing('startDate') && isUncertain('startDate')" class="qp-tag qp-tag--warn">{{ c.uncertainTag }}</span>
              </span>
              <input class="form-control" type="date" [min]="today" [(ngModel)]="d.startDate" />
            </label>

            <label class="qp-field" [class.qp-field--missing]="isMissing('startTime')" [class.qp-field--uncertain]="isUncertain('startTime')">
              <span class="qp-label-row">
                <span>{{ c.start }}</span>
                <span *ngIf="isMissing('startTime')" class="qp-tag qp-tag--req">{{ c.requiredTag }}</span>
                <span *ngIf="!isMissing('startTime') && isUncertain('startTime')" class="qp-tag qp-tag--warn">{{ c.uncertainTag }}</span>
              </span>
              <input class="form-control" type="time" [(ngModel)]="d.startTime" />
            </label>

            <label class="qp-field" [class.qp-field--uncertain]="isUncertain('endTime')">
              <span class="qp-label-row">
                <span>{{ c.end }}</span>
                <span *ngIf="isUncertain('endTime')" class="qp-tag qp-tag--warn">{{ c.uncertainTag }}</span>
              </span>
              <input class="form-control" type="time" [(ngModel)]="d.endTime" />
            </label>

            <label class="qp-field qp-field--wide" [class.qp-field--missing]="isMissing('description')" [class.qp-field--uncertain]="isUncertain('description')">
              <span class="qp-label-row">
                <span>{{ c.description }}</span>
                <span *ngIf="isMissing('description')" class="qp-tag qp-tag--req">{{ c.requiredTag }}</span>
                <span *ngIf="!isMissing('description') && isUncertain('description')" class="qp-tag qp-tag--warn">{{ c.uncertainTag }}</span>
              </span>
              <textarea class="form-control" rows="3" [(ngModel)]="d.description" maxlength="2000"></textarea>
            </label>

            <label class="qp-field" [class.qp-field--missing]="isMissing('priceType')" [class.qp-field--uncertain]="isUncertain('priceType')">
              <span class="qp-label-row">
                <span>{{ c.priceType }}</span>
                <span *ngIf="isMissing('priceType')" class="qp-tag qp-tag--req">{{ c.requiredTag }}</span>
                <span *ngIf="!isMissing('priceType') && isUncertain('priceType')" class="qp-tag qp-tag--warn">{{ c.uncertainTag }}</span>
              </span>
              <select class="form-control" [(ngModel)]="d.priceType">
                <option [ngValue]="null">{{ c.select }}</option>
                <option value="free">{{ c.free }}</option>
                <option value="paid">{{ c.paid }}</option>
                <option value="contact">{{ c.contact }}</option>
              </select>
            </label>

            <label *ngIf="d.priceType === 'paid'" class="qp-field" [class.qp-field--missing]="isMissing('price')" [class.qp-field--uncertain]="isUncertain('price')">
              <span class="qp-label-row">
                <span>{{ c.price }}</span>
                <span *ngIf="isMissing('price')" class="qp-tag qp-tag--req">{{ c.requiredTag }}</span>
              </span>
              <input class="form-control" type="number" min="0.01" step="0.01" [(ngModel)]="d.price" />
            </label>

            <label *ngIf="d.priceType === 'paid'" class="qp-field" [class.qp-field--missing]="isMissing('currency')" [class.qp-field--uncertain]="isUncertain('currency')">
              <span class="qp-label-row">
                <span>{{ c.currency }}</span>
                <span *ngIf="isMissing('currency')" class="qp-tag qp-tag--req">{{ c.requiredTag }}</span>
              </span>
              <select class="form-control" [(ngModel)]="d.currency">
                <option [ngValue]="null">{{ c.select }}</option>
                <option value="DOP">DOP</option>
                <option value="USD">USD</option>
              </select>
            </label>

            <label *ngIf="d.priceType === 'paid'" class="qp-field" [class.qp-field--missing]="isMissing('priceUnit')" [class.qp-field--uncertain]="isUncertain('priceUnit')">
              <span class="qp-label-row">
                <span>{{ c.priceUnit }}</span>
                <span *ngIf="isMissing('priceUnit')" class="qp-tag qp-tag--req">{{ c.requiredTag }}</span>
              </span>
              <select class="form-control" [(ngModel)]="d.priceUnit">
                <option [ngValue]="null">{{ c.select }}</option>
                <option *ngFor="let unit of priceUnits" [value]="unit">{{ c[unit] }}</option>
              </select>
            </label>

            <label class="qp-field qp-field--wide" [class.qp-field--uncertain]="isUncertain('venueText')">
              <span class="qp-label-row">
                <span>{{ c.venue }}</span>
                <span *ngIf="isUncertain('venueText')" class="qp-tag qp-tag--warn">{{ c.uncertainTag }}</span>
              </span>
              <input
                class="form-control"
                [(ngModel)]="d.venueText"
                [placeholder]="c.venuePlaceholder"
                maxlength="200"
              />
            </label>
          </div>

          <label *ngIf="d.venueText" class="qp-confirmation qp-confirmation--compact">
            <input type="checkbox" [(ngModel)]="useVenueAsAddress" />
            <span>{{ c.useVenueAsAddress }}</span>
          </label>

          <p class="qp-venue-note">
            <strong>{{ c.providerContext }}:</strong> {{ providerName }} — {{ c.reviewVenue }}
          </p>

          <div *ngIf="missing.length" class="qp-notice qp-notice--error" role="status">
            {{ c.missing }} ({{ missingLabels }})
          </div>

          <label class="qp-confirmation">
            <input type="checkbox" [(ngModel)]="confirmed" />
            <span>{{ c.confirm }}</span>
          </label>

          <button
            type="button"
            class="btn btn-primary qp-action-btn"
            [disabled]="busy || !confirmed || missing.length > 0"
            (click)="apply()"
          >
            {{ c.use }}
          </button>
        </ng-container>

        <ng-template #notEvent>
          <div class="qp-notice qp-notice--error" role="status">
            {{ c.notEvent }}
            <span *ngIf="d.notes" class="qp-notes-detail">{{ d.notes }}</span>
          </div>
        </ng-template>
      </div>

      <small class="qp-footer-hint">{{ c.manual }}</small>
    </section>

    <!-- Reused VAMO Image Editor Modal for Optional Manual Crop Adjustments (always uses preserved original) -->
    <app-image-editor
      *ngIf="showCropModal && file"
      [file]="file"
      [initialMode]="imageMode === 'manual_crop' ? 'crop' : 'crop'"
      (applied)="onCropApplied($event)"
      (cancelled)="showCropModal = false"
    ></app-image-editor>
  `,
  styles: [`
    :host {
      display: block;
      margin-bottom: 20px;
    }

    .qp-panel {
      padding: 20px;
      display: grid;
      gap: 14px;
      background: var(--vamo-surface, #ffffff);
      border: 1px solid var(--vamo-border, #e2e8f0);
      border-radius: var(--vamo-radius-lg, 22px);
      box-shadow: var(--vamo-shadow-sm, 0 4px 12px rgba(15, 23, 42, 0.05));
    }

    .qp-header {
      display: flex;
      align-items: flex-start;
      gap: 12px;
    }

    .qp-icon {
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      flex-shrink: 0;
      border-radius: 12px;
      background: linear-gradient(135deg, var(--vamo-pink, #F93CAD), var(--vamo-purple, #8070C0));
      color: #ffffff;
    }

    .qp-heading-text {
      min-width: 0;
      flex: 1;
    }

    .qp-title-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 4px;
    }

    .qp-title-row h2 {
      margin: 0;
      font-size: 1.15rem;
      color: var(--vamo-text, #0f172a);
    }

    .qp-badge {
      font-size: 0.72rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      padding: 2px 9px;
      border-radius: 999px;
      background: var(--vamo-purple-light, rgba(128, 112, 192, 0.14));
      color: var(--vamo-purple, #8070C0);
    }

    .qp-heading-text p {
      margin: 0;
      font-size: 0.9rem;
      color: var(--vamo-text-muted, #475569);
      line-height: 1.45;
    }

    .qp-upload-target {
      position: relative;
      display: grid;
      place-items: center;
      text-align: center;
      gap: 6px;
      min-height: 108px;
      padding: 20px 16px;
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
      font-size: 0.82rem;
      color: var(--vamo-text-muted, #475569);
    }

    .qp-media-card {
      display: grid;
      gap: 12px;
      padding: 14px;
      border-radius: var(--vamo-radius-md, 14px);
      background: var(--vamo-surface-subtle, #f8fafc);
      border: 1px solid var(--vamo-border, #e2e8f0);
    }

    .qp-media-topbar {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    .qp-media-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }

    .qp-filename {
      font-size: 0.86rem;
      color: var(--vamo-text, #0f172a);
      overflow-wrap: anywhere;
    }

    .qp-dim-pill,
    .qp-preserved-pill {
      font-size: 0.74rem;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
    }

    .qp-dim-pill {
      background: rgba(10, 178, 220, 0.12);
      color: #0369a1;
    }

    .qp-preserved-pill {
      background: rgba(16, 185, 129, 0.12);
      color: #047857;
    }

    .qp-replace-btn {
      min-height: 36px;
      padding: 4px 12px;
      font-size: 0.82rem;
    }

    .qp-status-note {
      margin: 0;
      font-size: 0.86rem;
      color: var(--vamo-text-muted, #475569);
    }

    .qp-preview-block {
      display: grid;
      gap: 12px;
    }

    .qp-preview-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }

    .qp-preview-heading {
      font-size: 0.78rem;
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
      padding: 6px 12px;
      min-height: 32px;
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
      padding: 10px 12px;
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
      color: rgba(255, 255, 255, 0.7);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .qp-detail-mock {
      width: 100%;
      max-width: 280px;
      max-height: 300px;
      display: flex;
      justify-content: center;
      align-items: center;
      overflow: hidden;
      border-radius: 12px;
    }

    .qp-detail-img {
      display: block;
      max-width: 100%;
      max-height: 300px;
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
      min-height: 40px;
      padding: 8px 12px;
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
      line-height: 1.45;
      font-size: 0.88rem;
      color: var(--vamo-text, #0f172a);
      cursor: pointer;
    }

    .qp-confirmation--compact {
      margin-top: 4px;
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
      padding: 12px 14px;
      border-radius: 10px;
      font-size: 0.88rem;
      line-height: 1.45;
      display: grid;
      gap: 4px;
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

    .qp-notes-detail {
      font-size: 0.83rem;
      font-weight: 400;
    }

    .qp-review-section {
      display: grid;
      gap: 12px;
      padding-top: 4px;
      border-top: 1px solid var(--vamo-border, #e2e8f0);
    }

    .qp-review-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }

    .qp-review-header h3 {
      margin: 0;
      font-size: 1.02rem;
      color: var(--vamo-text, #0f172a);
    }

    .qp-meta-chip {
      font-size: 0.74rem;
      font-weight: 600;
      color: var(--vamo-text-muted, #475569);
      background: var(--vamo-surface-subtle, #f1f5f9);
      padding: 3px 9px;
      border-radius: 999px;
    }

    .qp-review-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
    }

    .qp-field {
      display: grid;
      gap: 6px;
      min-width: 0;
      font-size: 0.85rem;
      font-weight: 600;
      color: var(--vamo-text, #0f172a);
    }

    .qp-field--wide {
      grid-column: 1 / -1;
    }

    .qp-label-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .qp-tag {
      font-size: 0.7rem;
      font-weight: 700;
      padding: 1px 7px;
      border-radius: 999px;
      white-space: nowrap;
    }

    .qp-tag--req {
      background: rgba(239, 68, 68, 0.12);
      color: #b91c1c;
    }

    .qp-tag--warn {
      background: rgba(245, 158, 11, 0.16);
      color: #92400e;
    }

    .qp-review-grid .form-control {
      width: 100%;
      box-sizing: border-box;
      min-height: 44px;
    }

    .qp-field--missing .form-control {
      border-color: #ef4444;
      background: rgba(239, 68, 68, 0.03);
    }

    .qp-field--uncertain .form-control {
      border-color: #f59e0b;
      background: rgba(245, 158, 11, 0.04);
    }

    .qp-venue-note {
      margin: 0;
      font-size: 0.84rem;
      color: var(--vamo-text-muted, #475569);
      line-height: 1.45;
    }

    @media (max-width: 640px) {
      .qp-panel {
        padding: 15px;
      }

      .qp-review-grid {
        grid-template-columns: 1fr;
      }

      .qp-review-grid .form-control {
        font-size: 16px;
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

  private readonly auth = inject(AuthService);
  private readonly business = inject(BusinessService);
  private readonly publishingAccess = inject(PublishingAccessService);
  private readonly i18n = inject(I18nService);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly categories = EVENT_CATEGORIES;
  readonly priceUnits = PRICE_UNITS;

  /** Untouched original uploaded file. */
  file: File | null = null;
  bundle: OptimizedFlyerBundle | null = null;
  manualCropFile: File | null = null;
  imageMode: QuickPostImageMode = 'auto_fit_square';
  previewSlot: 'card' | 'detail' = 'card';
  showCropModal = false;

  preview = '';
  squarePreviewUrl = '';
  detailVariantUrl = '';
  manualCropUrl = '';

  details: FlyerDetails | null = null;
  meta: FlyerAnalysisMeta | null = null;
  useVenueAsAddress = false;
  consent = false;
  confirmed = false;
  busy = false;
  optimizing = false;
  dragOver = false;
  error = '';
  quotaWarning: 'subscription' | 'quota' | null = null;

  private controller: AbortController | null = null;
  private version = 0;

  get c() {
    return COPY[this.i18n.lang()];
  }

  get missing(): string[] {
    return this.details ? missingFlyerFields(this.details, this.today) : [];
  }

  get hasUncertainOrMissing(): boolean {
    if (!this.details) return false;
    return this.missing.length > 0 || (this.details.uncertainFields?.length ?? 0) > 0 || !!this.details.notes;
  }

  get missingLabels(): string {
    return this.missing
      .map((key) =>
        key === 'startDate'
          ? this.c.date
          : key === 'startTime'
            ? this.c.start
            : key === 'priceType'
              ? this.c.priceType
              : (this.c[key as keyof typeof this.c] as string) || key,
      )
      .join(', ');
  }

  get orientationLabel(): string {
    const o = this.bundle?.orientation;
    if (o === 'portrait') return this.c.orientationPortrait;
    if (o === 'landscape') return this.c.orientationLandscape;
    return this.c.orientationSquare;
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

  get activeVariantDims(): string {
    if (!this.bundle) return '';
    if (this.imageMode === 'manual_crop') return '1:1';
    const v =
      this.imageMode === 'auto_fit_square'
        ? this.bundle.variants.squareCard
        : this.bundle.variants.detailHero;
    return v.width && v.height ? `${v.width}×${v.height}` : `${this.bundle.originalWidth}×${this.bundle.originalHeight}`;
  }

  get activeVariantKb(): number {
    const f = this.activeOutputFile;
    return f ? Math.max(1, Math.round(f.size / 1024)) : 0;
  }

  isMissing(field: FlyerFieldKey): boolean {
    return this.missing.includes(field);
  }

  isUncertain(field: FlyerFieldKey): boolean {
    return this.details?.uncertainFields?.includes(field) ?? false;
  }

  categoryLabel(value: string, fallback: string): string {
    const k = 'CATEGORIES.' + value.toUpperCase();
    const s = this.i18n.t(k);
    return s === k ? fallback : s;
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
      this.optimizing = true;
      this.cdr.markForCheck();

      // Run deterministic image optimization (zero AI / zero paid calls)
      try {
        const optimized = await optimizeFlyerImage(file);
        if (version !== this.version) return;
        this.bundle = optimized;
        this.imageMode = optimized.recommendedMode;
        this.squarePreviewUrl = URL.createObjectURL(optimized.variants.squareCard.file);
        this.detailVariantUrl = URL.createObjectURL(optimized.variants.detailHero.file);
      } catch {
        // Keep untouched original file if browser canvas decoding fails
        if (version !== this.version) return;
        this.bundle = null;
        this.imageMode = 'full_optimized';
      } finally {
        if (version === this.version) {
          this.optimizing = false;
        }
      }

      // Non-blocking read-only quota/subscription advisory check
      void this.checkAdvisoryQuota(version);
    } catch {
      if (version === this.version) this.setError('invalid');
    } finally {
      this.cdr.markForCheck();
    }
  }

  setImageMode(mode: 'auto_fit_square' | 'full_optimized'): void {
    this.imageMode = mode;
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
      this.cdr.markForCheck();
      return;
    }
    this.revokeUrl(this.manualCropUrl);
    this.manualCropFile = result.file;
    this.manualCropUrl = URL.createObjectURL(result.file);
    this.imageMode = 'manual_crop';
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
    const uploadFile = this.bundle?.variants.detailHero.file ?? this.file;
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
      // Read bytes into memory first so mobile Android content:// File handles never fail with ERR_UPLOAD_FILE_CHANGED
      const payloadBytes = await uploadFile.arrayBuffer();
      if (version !== this.version || controller.signal.aborted) return;
      const r = await fetch('/api/quick-post/analyze', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': uploadFile.type || 'image/jpeg',
          'X-VAMO-Language': this.i18n.lang(),
        },
        body: payloadBytes,
        signal: controller.signal,
      });
      if (!r.ok) {
        if (version !== this.version) return;
        const errBody = await r.json().catch(() => null) as { error?: string } | null;
        const errCode = errBody?.error;
        if (r.status === 401) this.setError('auth');
        else if (r.status === 403 && errCode !== 'invalid_origin') this.setError('pilot');
        else if (r.status === 413) this.setError('oversize');
        else if (r.status === 415) this.setError('invalid');
        else if (r.status === 422) this.setError('unreadable');
        else if (r.status === 429) this.setError('rateLimited');
        else this.error = `${this.c.errors.unavailable} (${errCode || r.status})`;
        return;
      }
      const body = await r.json();
      if (version === this.version) {
        this.details = normalizeFlyerDetails(body.details);
        this.meta = body.meta ?? null;
        this.useVenueAsAddress = Boolean(this.details.venueText);
      }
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

  async apply(): Promise<void> {
    if (!this.file || !this.details?.isEvent || !this.confirmed || this.missing.length || this.busy) return;
    const version = this.version;
    const originalFile = this.file;
    const outputFile = this.activeOutputFile || originalFile;
    const imageMode = this.imageMode;
    const details = normalizeFlyerDetails(this.details);
    const provider = this.auth.currentUser?.provider_link?.id;
    if (!provider) return;

    this.error = '';
    this.busy = true;
    this.cdr.markForCheck();
    try {
      const events = await this.business.getEventsForProvider(provider);
      if (version !== this.version) return;
      if (
        !this.confirmed ||
        this.missing.length ||
        JSON.stringify(normalizeFlyerDetails(this.details)) !== JSON.stringify(details) ||
        this.auth.currentUser?.provider_link?.id !== provider
      ) {
        return;
      }
      const targetName = normalizeDuplicateTitle(details.name!);
      const match = events.find(
        (event) =>
          event.status !== 'archived' &&
          normalizeDuplicateTitle(event.name || '') === targetName &&
          String(event.startDate || '').slice(0, 10) === details.startDate,
      );
      if (match) {
        this.error = `${this.c.errors.duplicate} ("${match.name}", ${details.startDate}).`;
        return;
      }
      this.selected.emit({
        file: outputFile,
        originalFile,
        imageMode,
        useVenueAsAddress: this.useVenueAsAddress,
        details,
        meta: this.meta,
      });
    } catch {
      if (version === this.version) this.setError('checkFailed');
    } finally {
      if (version === this.version) {
        this.busy = false;
        this.cdr.markForCheck();
      }
    }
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
    this.showCropModal = false;
    this.details = null;
    this.meta = null;
    this.useVenueAsAddress = false;
    this.consent = false;
    this.confirmed = false;
    this.error = '';
    this.quotaWarning = null;
  }

  ngOnDestroy(): void {
    ++this.version;
    this.controller?.abort();
    this.reset();
  }
}
