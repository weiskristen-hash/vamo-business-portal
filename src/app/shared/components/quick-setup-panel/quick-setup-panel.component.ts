import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, EventEmitter, Input, OnDestroy, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../core/services/auth.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import {
  BusinessSetupDetails,
  BusinessSetupMeta,
  MAX_SETUP_LOCATIONS,
  MultiSourceImagePayload,
  QuickSetupSourceSummary,
  cleanSocialHandleOrUrl,
  normalizeBusinessSetupDetails,
  validateGoogleMapsUrl,
  validateQuickSetupWebsiteUrl,
} from '../../../core/quick-setup/business-setup-contract';
import { FLYER_MIME_TYPES, MAX_FLYER_BYTES, flyerMimeMatches } from '../../../core/quick-post/flyer-contract';
import { optimizeFlyerImage } from '../../../core/quick-post/flyer-image-optimizer';

export interface QuickSetupResult {
  details: BusinessSetupDetails;
  meta: BusinessSetupMeta | null;
  /** Authorized original logo file when the user explicitly opted to use their uploaded logo asset. */
  logoFile: File | null;
  /** Optional authorized business photos uploaded alongside Quick Setup. */
  photoFiles?: File[];
}

interface QueuedSetupImage {
  id: string;
  file: File;
  previewUrl: string;
  kind: MultiSourceImagePayload['kind'];
}

type SetupErrorCode =
  | 'no_sources'
  | 'invalid_image'
  | 'oversize'
  | 'invalid_url'
  | 'invalid_maps_url'
  | 'restricted_platform'
  | 'robots_disallowed'
  | 'website_unreachable'
  | 'auth'
  | 'forbidden'
  | 'rate_limited'
  | 'unreadable'
  | 'unavailable';

const MAX_MAPS_LINKS = MAX_SETUP_LOCATIONS;
const MAX_SCREENSHOTS = 3;
const MAX_PHOTOS = 3;

const COPY = {
  en: {
    badge: 'Quick Setup · Multi-Source AI',
    titleOnboarding: 'Build your business profile automatically',
    titleAddLocation: 'Prefill this location from any source (optional)',
    intro:
      'Add one or more sources below — a Google Maps link, your website, social profile links, screenshots, or your logo. Combine as many as you like before building your profile.',
    mapsLabel: 'Google Maps business link(s)',
    mapsPlaceholder: 'https://maps.app.goo.gl/... or Google Maps URL',
    mapsHint: 'Paste your Google Maps share link. Have multiple branches? Add each Google Maps link below.',
    addAnotherMaps: '+ Add another Google Maps link',
    remove: 'Remove',
    websiteLabel: 'Business website',
    websitePlaceholder: 'https://yourbusiness.com',
    websiteHint: 'We check up to 5 key pages (Home, About, Contact, Locations, Services/Hours) automatically.',
    socialLabel: 'Instagram or Facebook profile link (optional)',
    instagramPlaceholder: '@yourbusiness or instagram.com/...',
    facebookPlaceholder: 'facebook.com/yourbusiness',
    socialScreenshotTip:
      'Social links are saved directly to your profile. Because Instagram & Facebook block automated reading, upload a profile screenshot below if you also want us to read your bio, hours, or WhatsApp.',
    screenshotsLabel: 'Profile screenshots (Instagram, Google Business, Facebook, card/brochure)',
    screenshotsBtn: 'Upload profile screenshots',
    screenshotsHint: 'Up to 3 images (JPG, PNG, WebP · auto-cropped for crisp reading)',
    mediaLabel: 'Business logo or photos (optional)',
    logoBtn: 'Upload business logo',
    photosBtn: 'Add business photos',
    logoConsent: 'I own or have permission to use this image as my business logo',
    aiConsent: 'I have permission to use these sources and allow VAMO AI to build my business profile.',
    buildBtnOnboarding: 'Build My Business Profile',
    buildBtnLocation: 'Build Location Profile',
    busyLabel: 'Combining sources & building profile…',
    appliedTitle: 'Profile built — review highlighted details below',
    appliedHint: 'Nothing is saved until you confirm and click Create below.',
    editSources: 'Add or edit sources',
    skipNote: 'Optional — you can skip Quick Setup and enter your details manually below anytime.',
    poweredByGoogle: 'Location details verified via Google Places · Powered by Google',
    pagesBadge: 'pages read',
    notBusiness:
      'We could not find clear business details across these sources. Try adding a website, Google Maps link, or screenshot — or fill in the form manually below.',
    errors: {
      no_sources: 'Add at least one source (Google Maps link, website, social link, screenshot, or logo) to build your profile.',
      invalid_image: 'Please choose valid JPG, PNG, or WebP images.',
      oversize: 'Selected images exceed the 8 MB limit. Please choose smaller files.',
      invalid_url: 'Please enter a valid public website URL (e.g. https://yourbusiness.com).',
      invalid_maps_url: 'Please enter a valid Google Maps share link (e.g. https://maps.app.goo.gl/... or google.com/maps/...).',
      restricted_platform:
        'Put Instagram/Facebook links in the social field, Google Maps links in the Google Maps field, and your own business website in the Website field.',
      robots_disallowed: 'This website does not allow automated reading. Add a Google Maps link or upload a screenshot instead.',
      website_unreachable: 'We could not load that website right now. Check the URL, add a screenshot/Google Maps link, or enter details manually.',
      auth: 'Please sign in again to use Quick Setup.',
      forbidden: 'Quick Setup is currently restricted to authorized active staging accounts.',
      rate_limited: 'Too many Quick Setup requests in a short time. Please wait a minute and try again.',
      unreadable: 'We could not read clear business details from those sources. Please fill in the form below.',
      unavailable: 'Quick Setup is temporarily unavailable. You can still enter your details manually below.',
    },
  },
  es: {
    badge: 'Configuración rápida · Multifue​​nte IA',
    titleOnboarding: 'Crea el perfil de tu negocio automáticamente',
    titleAddLocation: 'Completa esta ubicación desde cualquier fuente (opcional)',
    intro:
      'Agrega una o más fuentes abajo: enlace de Google Maps, tu sitio web, enlaces de redes sociales, capturas de pantalla o tu logo. Combina las que quieras antes de crear tu perfil.',
    mapsLabel: 'Enlace(s) de Google Maps del negocio',
    mapsPlaceholder: 'https://maps.app.goo.gl/... o enlace de Google Maps',
    mapsHint: 'Pega tu enlace de Google Maps. ¿Tienes varias sucursales? Agrega otro enlace abajo.',
    addAnotherMaps: '+ Agregar otro enlace de Google Maps',
    remove: 'Quitar',
    websiteLabel: 'Sitio web del negocio',
    websitePlaceholder: 'https://tunegocio.com',
    websiteHint: 'Analizamos hasta 5 páginas clave (Inicio, Nosotros, Contacto, Ubicaciones, Servicios/Horarios).',
    socialLabel: 'Perfil de Instagram o Facebook (opcional)',
    instagramPlaceholder: '@tunegocio o instagram.com/...',
    facebookPlaceholder: 'facebook.com/tunegocio',
    socialScreenshotTip:
      'Guardaremos tus enlaces sociales directamente. Como Instagram y Facebook no permiten lectura automática, sube una captura de tu perfil abajo si también quieres extraer tu bio, horarios o WhatsApp.',
    screenshotsLabel: 'Capturas de perfil (Instagram, Google Business, Facebook, tarjeta/flyer)',
    screenshotsBtn: 'Subir capturas de perfil',
    screenshotsHint: 'Hasta 3 imágenes (JPG, PNG, WebP · recorte automático)',
    mediaLabel: 'Logo o fotos del negocio (opcional)',
    logoBtn: 'Subir logo del negocio',
    photosBtn: 'Agregar fotos del negocio',
    logoConsent: 'Soy titular o tengo permiso para usar esta imagen como logo de mi negocio',
    aiConsent: 'Tengo permiso para usar estas fuentes y autorizo a la IA de VAMO a completar mi perfil.',
    buildBtnOnboarding: 'Crear perfil de mi negocio',
    buildBtnLocation: 'Completar perfil de ubicación',
    busyLabel: 'Combinando fuentes y creando perfil…',
    appliedTitle: 'Perfil completado — revisa los campos resaltados abajo',
    appliedHint: 'Nada se guarda hasta que confirmes y pulses Crear abajo.',
    editSources: 'Agregar o editar fuentes',
    skipNote: 'Opcional — puedes omitir Configuración rápida y llenar el formulario manualmente abajo.',
    poweredByGoogle: 'Datos de ubicación verificados con Google Places · Powered by Google',
    pagesBadge: 'páginas leídas',
    notBusiness:
      'No encontramos datos claros de negocio en estas fuentes. Agrega tu sitio web, Google Maps o una captura, o completa el formulario abajo.',
    errors: {
      no_sources: 'Agrega al menos una fuente (Google Maps, sitio web, redes, captura o logo) para crear tu perfil.',
      invalid_image: 'Elige imágenes JPG, PNG o WebP válidas.',
      oversize: 'Las imágenes superan el límite de 8 MB. Elige archivos más livianos.',
      invalid_url: 'Ingresa una URL pública válida (ej. https://tunegocio.com).',
      invalid_maps_url: 'Ingresa un enlace válido de Google Maps (ej. https://maps.app.goo.gl/... o google.com/maps/...).',
      restricted_platform:
        'Coloca Instagram/Facebook en el campo social, Google Maps en el campo de Google Maps y tu propio sitio web en Sitio web.',
      robots_disallowed: 'Este sitio web no permite lectura automática. Agrega un enlace de Google Maps o sube una captura.',
      website_unreachable: 'No pudimos abrir ese sitio web ahora. Verifica la URL, agrega una captura o completa el formulario abajo.',
      auth: 'Inicia sesión nuevamente para usar Configuración rápida.',
      forbidden: 'Configuración rápida está limitada a cuentas activas autorizadas en staging.',
      rate_limited: 'Demasiadas solicitudes en poco tiempo. Espera un minuto e inténtalo de nuevo.',
      unreadable: 'No pudimos leer datos claros del negocio. Completa el formulario manualmente abajo.',
      unavailable: 'Configuración rápida no está disponible por ahora. Puedes completar el formulario manualmente abajo.',
    },
  },
  fr: {
    badge: 'Configuration rapide · Multi-sources IA',
    titleOnboarding: 'Créez votre profil professionnel automatiquement',
    titleAddLocation: 'Préremplir cet établissement depuis vos sources (optionnel)',
    intro:
      'Ajoutez une ou plusieurs sources ci-dessous : lien Google Maps, site web, liens sociaux, captures d’écran ou logo. Combinez autant de sources que souhaité avant de créer votre profil.',
    mapsLabel: 'Lien(s) Google Maps de l’établissement',
    mapsPlaceholder: 'https://maps.app.goo.gl/... ou lien Google Maps',
    mapsHint: 'Collez votre lien Google Maps. Plusieurs établissements ? Ajoutez chaque lien ci-dessous.',
    addAnotherMaps: '+ Ajouter un autre lien Google Maps',
    remove: 'Retirer',
    websiteLabel: 'Site web de l’établissement',
    websitePlaceholder: 'https://votreentreprise.com',
    websiteHint: 'Nous analysons jusqu’à 5 pages clés (Accueil, À propos, Contact, Établissements, Services/Horaires).',
    socialLabel: 'Profil Instagram ou Facebook (optionnel)',
    instagramPlaceholder: '@votreentreprise ou instagram.com/...',
    facebookPlaceholder: 'facebook.com/votreentreprise',
    socialScreenshotTip:
      'Vos liens sociaux sont enregistrés directement. Instagram et Facebook bloquant la lecture automatique, importez une capture ci-dessous si vous souhaitez aussi lire votre bio, horaires ou WhatsApp.',
    screenshotsLabel: 'Captures de profil (Instagram, Google Business, Facebook, carte/brochure)',
    screenshotsBtn: 'Importer des captures de profil',
    screenshotsHint: 'Jusqu’à 3 images (JPG, PNG, WebP · recadrage automatique)',
    mediaLabel: 'Logo ou photos de l’établissement (optionnel)',
    logoBtn: 'Importer le logo',
    photosBtn: 'Ajouter des photos',
    logoConsent: 'Je possède les droits ou l’autorisation d’utiliser cette image comme logo',
    aiConsent: 'J’ai l’autorisation d’utiliser ces sources et j’accepte que l’IA VAMO prépare mon profil.',
    buildBtnOnboarding: 'Créer mon profil entreprise',
    buildBtnLocation: 'Préremplir cet établissement',
    busyLabel: 'Analyse des sources et création du profil…',
    appliedTitle: 'Profil prérempli — vérifiez les champs surlignés ci-dessous',
    appliedHint: 'Rien n’est enregistré avant de confirmer et cliquer sur Créer ci-dessous.',
    editSources: 'Modifier les sources',
    skipNote: 'Optionnel — vous pouvez ignorer Configuration rapide et remplir le formulaire manuellement ci-dessous.',
    poweredByGoogle: 'Coordonnées vérifiées via Google Places · Powered by Google',
    pagesBadge: 'pages analysées',
    notBusiness:
      'Impossible de trouver des informations claires d’établissement. Ajoutez un lien Google Maps, un site web ou une capture, ou remplissez le formulaire ci-dessous.',
    errors: {
      no_sources: 'Ajoutez au moins une source (Google Maps, site web, lien social, capture ou logo) pour créer votre profil.',
      invalid_image: 'Choisissez des images JPG, PNG ou WebP valides.',
      oversize: 'Les images sélectionnées dépassent la limite de 8 Mo. Choisissez des fichiers plus légers.',
      invalid_url: 'Saisissez une URL publique valide (ex. https://votreentreprise.com).',
      invalid_maps_url: 'Saisissez un lien Google Maps valide (ex. https://maps.app.goo.gl/... ou google.com/maps/...).',
      restricted_platform:
        'Placez Instagram/Facebook dans le champ social, Google Maps dans le champ Google Maps et votre propre site dans Site web.',
      robots_disallowed: 'Ce site n’autorise pas la lecture automatique. Ajoutez un lien Google Maps ou une capture d’écran.',
      website_unreachable: 'Impossible de charger ce site web. Vérifiez l’URL, ajoutez une capture/lien Google Maps ou saisissez vos infos manuellement.',
      auth: 'Reconnectez-vous pour utiliser Configuration rapide.',
      forbidden: 'Configuration rapide est réservée aux comptes actifs autorisés en staging.',
      rate_limited: 'Trop de demandes en peu de temps. Patientez une minute avant de réessayer.',
      unreadable: 'Impossible de lire clairement ces informations. Remplissez le formulaire ci-dessous.',
      unavailable: 'Configuration rapide est temporairement indisponible. Vous pouvez remplir le formulaire manuellement.',
    },
  },
};

function uint8ToBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(s);
}

@Component({
  selector: 'app-quick-setup-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section class="qs-panel" [attr.aria-label]="c.badge" data-testid="quick-setup-panel">
      <ng-container *ngIf="applied && !expanded; else expandedView">
        <div class="qs-applied-bar" data-testid="quick-setup-applied-bar">
          <div class="qs-applied-icon" aria-hidden="true">✨</div>
          <div class="qs-applied-copy">
            <strong>{{ c.appliedTitle }}</strong>
            <span>{{ c.appliedHint }}</span>
            <div *ngIf="lastSummaries.length > 0" class="qs-summary-chips">
              <span
                *ngFor="let s of lastSummaries"
                class="qs-summary-chip"
                [class.qs-summary-chip--warn]="s.status === 'partial' || s.status === 'fallback_screenshot'"
                [class.qs-summary-chip--fail]="s.status === 'failed'"
              >
                {{ s.label }}<ng-container *ngIf="s.kind === 'website' && lastPagesAnalyzed > 0"> ({{ lastPagesAnalyzed }} {{ c.pagesBadge }})</ng-container>
              </span>
            </div>
            <span *ngIf="lastGoogleAttribution" class="qs-google-attr" data-testid="qs-google-attribution">
              {{ c.poweredByGoogle }}
            </span>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" (click)="resetForAnother()">
            {{ c.editSources }}
          </button>
        </div>
      </ng-container>

      <ng-template #expandedView>
        <div class="qs-header">
          <span class="qs-badge">{{ c.badge }}</span>
          <h2 class="qs-title">{{ mode === 'add-location' ? c.titleAddLocation : c.titleOnboarding }}</h2>
          <p class="qs-intro">{{ c.intro }}</p>
        </div>

        <!-- 1. Google Maps Link(s) -->
        <div class="qs-source-block">
          <label class="qs-field-label" for="qs-maps-input-0">📍 {{ c.mapsLabel }}</label>
          <div *ngFor="let link of googleMapsLinks; let i = index; trackBy: trackByIndex" class="qs-link-row">
            <input
              [id]="'qs-maps-input-' + i"
              type="url"
              [name]="'qsMapsLink_' + i"
              class="form-control qs-url-input"
              [(ngModel)]="googleMapsLinks[i]"
              (paste)="onMapsPaste($event, i)"
              [placeholder]="c.mapsPlaceholder"
              [disabled]="busy"
              inputmode="url"
              [attr.data-testid]="'qs-maps-input-' + i"
            />
            <button
              *ngIf="googleMapsLinks.length > 1"
              type="button"
              class="btn btn-ghost btn-sm qs-remove-btn"
              [disabled]="busy"
              (click)="removeMapsLink(i)"
              [attr.aria-label]="c.remove"
            >
              ✕
            </button>
          </div>
          <div class="qs-inline-meta">
            <p class="qs-field-hint">{{ c.mapsHint }}</p>
            <button
              *ngIf="mode === 'onboarding' && googleMapsLinks.length < maxMapsLinks"
              type="button"
              class="qs-text-btn"
              [disabled]="busy"
              (click)="addMapsLink()"
              data-testid="qs-add-maps-link-btn"
            >
              {{ c.addAnotherMaps }}
            </button>
          </div>
        </div>

        <!-- 2. Business Website -->
        <div class="qs-source-block">
          <label for="qs-website-input" class="qs-field-label">🌐 {{ c.websiteLabel }}</label>
          <input
            id="qs-website-input"
            type="url"
            name="quickSetupUrl"
            class="form-control qs-url-input"
            [(ngModel)]="websiteUrl"
            [placeholder]="c.websitePlaceholder"
            [disabled]="busy"
            autocomplete="url"
            inputmode="url"
            data-testid="qs-website-input"
          />
          <p class="qs-field-hint">{{ c.websiteHint }}</p>
        </div>

        <!-- 3. Instagram or Facebook Profile Links -->
        <div class="qs-source-block">
          <span class="qs-field-label">📱 {{ c.socialLabel }}</span>
          <div class="qs-social-grid">
            <input
              type="text"
              name="qsInstagram"
              class="form-control qs-url-input"
              [(ngModel)]="instagramUrl"
              [placeholder]="c.instagramPlaceholder"
              [disabled]="busy"
              data-testid="qs-instagram-input"
            />
            <input
              type="text"
              name="qsFacebook"
              class="form-control qs-url-input"
              [(ngModel)]="facebookUrl"
              [placeholder]="c.facebookPlaceholder"
              [disabled]="busy"
              data-testid="qs-facebook-input"
            />
          </div>
          <p
            *ngIf="(instagramUrl.trim() || facebookUrl.trim()) && screenshots.length === 0"
            class="qs-social-tip"
            data-testid="qs-social-screenshot-tip"
          >
            💡 {{ c.socialScreenshotTip }}
          </p>
        </div>

        <!-- 4. Profile Screenshots -->
        <div class="qs-source-block">
          <span class="qs-field-label">📷 {{ c.screenshotsLabel }}</span>
          <label class="qs-upload-box qs-upload-box--compact" [class.has-file]="screenshots.length > 0">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              hidden
              [disabled]="busy || screenshots.length >= 3"
              (change)="onScreenshotsSelected($event)"
              data-testid="qs-screenshot-file-input"
            />
            <strong>{{ c.screenshotsBtn }}</strong>
            <span class="qs-upload-hint">{{ c.screenshotsHint }}</span>
          </label>
          <div *ngIf="screenshots.length > 0" class="qs-thumb-list" data-testid="qs-screenshot-list">
            <div *ngFor="let item of screenshots" class="qs-thumb-chip">
              <img [src]="item.previewUrl" alt="" class="qs-chip-img" />
              <span class="qs-chip-name">{{ item.file.name }}</span>
              <button
                type="button"
                class="qs-chip-remove"
                [disabled]="busy"
                (click)="removeScreenshot(item.id)"
                [attr.aria-label]="c.remove"
              >✕</button>
            </div>
          </div>
        </div>

        <!-- 5. Business Logo & Photos -->
        <div class="qs-source-block">
          <span class="qs-field-label">🎨 {{ c.mediaLabel }}</span>
          <div class="qs-media-row">
            <label class="qs-media-btn">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                [disabled]="busy"
                (change)="onLogoSelected($event)"
                data-testid="qs-logo-file-input"
              />
              <span>{{ logoFile ? '✓ ' + logoFile.name : '+ ' + c.logoBtn }}</span>
            </label>
            <label class="qs-media-btn">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                hidden
                [disabled]="busy || businessPhotos.length >= 3"
                (change)="onPhotosSelected($event)"
                data-testid="qs-photos-file-input"
              />
              <span>+ {{ c.photosBtn }}<ng-container *ngIf="businessPhotos.length > 0"> ({{ businessPhotos.length }})</ng-container></span>
            </label>
          </div>
          <label *ngIf="logoFile" class="qs-check-row">
            <input type="checkbox" name="useAsLogo" [(ngModel)]="useUploadedImageAsLogo" [disabled]="busy" />
            <span>{{ c.logoConsent }}</span>
          </label>
          <div *ngIf="businessPhotos.length > 0" class="qs-thumb-list">
            <div *ngFor="let p of businessPhotos" class="qs-thumb-chip">
              <img [src]="p.previewUrl" alt="" class="qs-chip-img" />
              <span class="qs-chip-name">{{ p.file.name }}</span>
              <button
                type="button"
                class="qs-chip-remove"
                [disabled]="busy"
                (click)="removePhoto(p.id)"
                [attr.aria-label]="c.remove"
              >✕</button>
            </div>
          </div>
        </div>

        <!-- Active Source Summary -->
        <div *ngIf="activeSourceLabels().length > 0" class="qs-active-sources" data-testid="qs-active-sources">
          <span *ngFor="let label of activeSourceLabels()" class="qs-source-pill">{{ label }}</span>
        </div>

        <!-- Permission Consent -->
        <label class="qs-check-row qs-consent-row">
          <input type="checkbox" name="qsConsent" [(ngModel)]="consent" [disabled]="busy" data-testid="qs-consent-checkbox" />
          <span>{{ c.aiConsent }}</span>
        </label>

        <!-- Error / Warning -->
        <div *ngIf="errorCode" class="qs-alert qs-alert--error" role="alert" data-testid="qs-error-alert">
          {{ c.errors[errorCode] }}
        </div>
        <div *ngIf="notBusinessWarning" class="qs-alert qs-alert--warn" role="status">
          {{ c.notBusiness }}
        </div>

        <div class="qs-actions">
          <button
            type="button"
            class="btn btn-primary qs-extract-btn"
            [disabled]="!canExtract()"
            (click)="extract()"
            data-testid="quick-setup-extract-btn"
          >
            <span *ngIf="busy" class="spinner" aria-hidden="true"></span>
            <span>{{ busy ? c.busyLabel : (mode === 'add-location' ? c.buildBtnLocation : c.buildBtnOnboarding) }}</span>
          </button>
        </div>

        <p class="qs-skip-note">{{ c.skipNote }}</p>
      </ng-template>
    </section>
  `,
  styles: [`
    .qs-panel {
      background: linear-gradient(135deg, rgba(128, 112, 192, 0.08), rgba(249, 60, 173, 0.05));
      border: 1.5px solid rgba(128, 112, 192, 0.28);
      border-radius: 14px;
      padding: 16px;
      margin-bottom: 18px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .qs-header { display: flex; flex-direction: column; gap: 4px; }
    .qs-badge {
      align-self: flex-start;
      padding: 2px 9px;
      border-radius: 999px;
      background: var(--vamo-gradient-brand, linear-gradient(135deg, #F93CAD, #8070C0));
      color: #ffffff;
      font-size: 0.7rem;
      font-weight: 800;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .qs-title { margin: 2px 0 0; font-size: 1.02rem; font-weight: 800; color: #0f172a; }
    .qs-intro { margin: 0; font-size: 0.84rem; color: #475569; line-height: 1.45; }
    .qs-source-block { display: flex; flex-direction: column; gap: 6px; }
    .qs-field-label { font-size: 0.82rem; font-weight: 700; color: #1e293b; }
    .qs-link-row { display: flex; gap: 6px; align-items: center; }
    .qs-remove-btn { flex-shrink: 0; padding: 4px 8px; }
    .qs-inline-meta { display: flex; flex-direction: column; gap: 4px; align-items: flex-start; }
    .qs-text-btn {
      background: none;
      border: none;
      padding: 0;
      color: #6d28d9;
      font-size: 0.78rem;
      font-weight: 700;
      cursor: pointer;
      font-family: inherit;
    }
    .qs-text-btn:hover { text-decoration: underline; }
    .qs-url-input {
      width: 100%;
      height: 40px;
      padding: 8px 12px;
      border-radius: 8px;
      border: 1.5px solid #cbd5e1;
      background: #ffffff;
      font-size: 0.88rem;
      box-sizing: border-box;
    }
    .qs-social-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .qs-social-tip {
      margin: 2px 0 0;
      padding: 8px 10px;
      border-radius: 8px;
      background: rgba(14, 165, 233, 0.08);
      border: 1px solid rgba(14, 165, 233, 0.28);
      font-size: 0.76rem;
      color: #0c4a6e;
      line-height: 1.4;
    }
    .qs-field-hint { margin: 0; font-size: 0.75rem; color: #64748b; line-height: 1.38; }
    .qs-upload-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 12px;
      background: #ffffff;
      border: 1.5px dashed #cbd5e1;
      border-radius: 10px;
      cursor: pointer;
      text-align: center;
      font-size: 0.82rem;
    }
    .qs-upload-box:hover { border-color: var(--vamo-pink, #F93CAD); background: #fffbfd; }
    .qs-upload-hint { font-size: 0.74rem; color: #64748b; }
    .qs-media-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .qs-media-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 9px 10px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      font-size: 0.8rem;
      font-weight: 600;
      color: #334155;
      cursor: pointer;
      text-align: center;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .qs-media-btn:hover { border-color: var(--vamo-primary, #8070c0); color: #4c3b8f; }
    .qs-thumb-list { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
    .qs-thumb-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 8px 4px 4px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 999px;
      max-width: 100%;
    }
    .qs-chip-img { width: 24px; height: 24px; border-radius: 50%; object-fit: cover; flex-shrink: 0; }
    .qs-chip-name { font-size: 0.74rem; color: #1e293b; max-width: 130px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .qs-chip-remove { background: none; border: none; color: #64748b; cursor: pointer; font-size: 0.75rem; padding: 0 2px; }
    .qs-active-sources { display: flex; flex-wrap: wrap; gap: 6px; }
    .qs-source-pill {
      padding: 3px 9px;
      border-radius: 999px;
      background: rgba(128, 112, 192, 0.14);
      color: #4c3b8f;
      font-size: 0.74rem;
      font-weight: 700;
    }
    .qs-check-row {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      font-size: 0.8rem;
      color: #334155;
      line-height: 1.4;
      cursor: pointer;
    }
    .qs-check-row input { width: 16px; height: 16px; margin-top: 2px; accent-color: var(--vamo-pink, #F93CAD); flex-shrink: 0; }
    .qs-alert { padding: 10px 12px; border-radius: 8px; font-size: 0.82rem; line-height: 1.4; }
    .qs-alert--error { background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.3); color: #b91c1c; }
    .qs-alert--warn { background: rgba(245, 158, 11, 0.12); border: 1px solid rgba(245, 158, 11, 0.32); color: #92400e; }
    .qs-actions { display: flex; justify-content: flex-end; }
    .qs-extract-btn { width: 100%; min-height: 44px; justify-content: center; gap: 8px; }
    .qs-skip-note { margin: 0; font-size: 0.75rem; color: #64748b; text-align: center; }
    .qs-applied-bar { display: flex; align-items: flex-start; gap: 10px; flex-wrap: wrap; }
    .qs-applied-icon { font-size: 1.25rem; }
    .qs-applied-copy { flex: 1; min-width: 180px; display: flex; flex-direction: column; gap: 4px; }
    .qs-applied-copy strong { font-size: 0.88rem; color: #0f172a; }
    .qs-applied-copy span { font-size: 0.76rem; color: #475569; }
    .qs-summary-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px; }
    .qs-summary-chip {
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(16, 185, 129, 0.12);
      color: #065f46;
      font-size: 0.71rem;
      font-weight: 600;
    }
    .qs-summary-chip--warn { background: rgba(245, 158, 11, 0.15); color: #92400e; }
    .qs-summary-chip--fail { background: rgba(239, 68, 68, 0.12); color: #b91c1c; }
    .qs-google-attr { font-size: 0.72rem; color: #475569; font-style: italic; }
    @media (max-width: 520px) {
      .qs-social-grid, .qs-media-row { grid-template-columns: 1fr; }
    }
  `],
})
export class QuickSetupPanelComponent implements OnDestroy {
  @Input() mode: 'onboarding' | 'add-location' = 'onboarding';
  @Output() extracted = new EventEmitter<QuickSetupResult>();

  private readonly authService = inject(AuthService);
  private readonly i18n = inject(I18nService);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly maxMapsLinks = MAX_MAPS_LINKS;
  googleMapsLinks: string[] = [''];
  websiteUrl = '';
  instagramUrl = '';
  facebookUrl = '';
  screenshots: QueuedSetupImage[] = [];
  logoFile: File | null = null;
  logoPreviewUrl: string | null = null;
  useUploadedImageAsLogo = true;
  businessPhotos: QueuedSetupImage[] = [];

  consent = false;
  busy = false;
  applied = false;
  expanded = true;
  errorCode: SetupErrorCode | null = null;
  notBusinessWarning = false;
  lastSummaries: QuickSetupSourceSummary[] = [];
  lastPagesAnalyzed = 0;
  lastGoogleAttribution = false;

  get c() {
    return COPY[this.i18n.lang()] || COPY.en;
  }

  trackByIndex(index: number): number {
    return index;
  }

  ngOnDestroy(): void {
    this.revokeAllPreviews();
  }

  private revokeUrl(url: string | null): void {
    if (url && url.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }
  }

  private revokeAllPreviews(): void {
    for (const s of this.screenshots) this.revokeUrl(s.previewUrl);
    for (const p of this.businessPhotos) this.revokeUrl(p.previewUrl);
    this.revokeUrl(this.logoPreviewUrl);
    this.logoPreviewUrl = null;
  }

  addMapsLink(): void {
    if (this.googleMapsLinks.length < MAX_MAPS_LINKS) {
      this.googleMapsLinks = [...this.googleMapsLinks, ''];
    }
  }

  onMapsPaste(event: ClipboardEvent, index: number): void {
    if (this.mode !== 'onboarding') return;
    const pasted = event.clipboardData?.getData('text') || '';
    const lines = pasted
      .split(/[\r\n]+/)
      .map((l) => l.trim())
      .filter((l) => /^https?:\/\//i.test(l));
    if (lines.length <= 1) return;
    event.preventDefault();
    const next = [...this.googleMapsLinks];
    next[index] = lines[0];
    for (const extra of lines.slice(1)) {
      if (next.length >= MAX_MAPS_LINKS) break;
      next.push(extra);
    }
    this.googleMapsLinks = next;
    this.cdr.markForCheck();
  }

  removeMapsLink(index: number): void {
    if (this.googleMapsLinks.length <= 1) {
      this.googleMapsLinks = [''];
      return;
    }
    this.googleMapsLinks = this.googleMapsLinks.filter((_, idx) => idx !== index);
  }

  resetForAnother(): void {
    this.expanded = true;
    this.errorCode = null;
    this.notBusinessWarning = false;
  }

  private async validateImageFile(file: File): Promise<'ok' | 'oversize' | 'invalid_image'> {
    if (file.size > MAX_FLYER_BYTES) return 'oversize';
    const mime = (file.type || '').toLowerCase();
    if (!FLYER_MIME_TYPES.includes(mime as (typeof FLYER_MIME_TYPES)[number])) return 'invalid_image';
    try {
      const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      if (!flyerMimeMatches(head, mime)) return 'invalid_image';
    } catch {
      return 'invalid_image';
    }
    return 'ok';
  }

  async onScreenshotsSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement | null;
    const files = Array.from(input?.files ?? []);
    if (input) input.value = '';
    if (files.length === 0) return;

    this.errorCode = null;
    this.notBusinessWarning = false;

    for (const file of files) {
      if (this.screenshots.length >= MAX_SCREENSHOTS) break;
      const check = await this.validateImageFile(file);
      if (check !== 'ok') {
        this.errorCode = check;
        this.cdr.markForCheck();
        return;
      }
      this.screenshots = [
        ...this.screenshots,
        {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          file,
          previewUrl: URL.createObjectURL(file),
          kind: 'instagram_screenshot',
        },
      ];
    }
    this.cdr.markForCheck();
  }

  removeScreenshot(id: string): void {
    const hit = this.screenshots.find((s) => s.id === id);
    if (hit) this.revokeUrl(hit.previewUrl);
    this.screenshots = this.screenshots.filter((s) => s.id !== id);
  }

  async onLogoSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0] ?? null;
    if (input) input.value = '';
    if (!file) return;

    this.errorCode = null;
    const check = await this.validateImageFile(file);
    if (check !== 'ok') {
      this.errorCode = check;
      this.cdr.markForCheck();
      return;
    }
    this.revokeUrl(this.logoPreviewUrl);
    this.logoFile = file;
    this.logoPreviewUrl = URL.createObjectURL(file);
    this.useUploadedImageAsLogo = true;
    this.cdr.markForCheck();
  }

  async onPhotosSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement | null;
    const files = Array.from(input?.files ?? []);
    if (input) input.value = '';
    if (files.length === 0) return;

    this.errorCode = null;
    for (const file of files) {
      if (this.businessPhotos.length >= MAX_PHOTOS) break;
      const check = await this.validateImageFile(file);
      if (check !== 'ok') {
        this.errorCode = check;
        this.cdr.markForCheck();
        return;
      }
      this.businessPhotos = [
        ...this.businessPhotos,
        {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          file,
          previewUrl: URL.createObjectURL(file),
          kind: 'photo',
        },
      ];
    }
    this.cdr.markForCheck();
  }

  removePhoto(id: string): void {
    const hit = this.businessPhotos.find((p) => p.id === id);
    if (hit) this.revokeUrl(hit.previewUrl);
    this.businessPhotos = this.businessPhotos.filter((p) => p.id !== id);
  }

  private getCleanMapsLinks(): string[] {
    return this.googleMapsLinks.map((l) => l.trim()).filter(Boolean);
  }

  activeSourceLabels(): string[] {
    const labels: string[] = [];
    const mapsCount = this.getCleanMapsLinks().length;
    if (mapsCount > 0) labels.push(`📍 ${mapsCount} Google Maps`);
    if (this.websiteUrl.trim().length > 3) labels.push('🌐 Website');
    if (this.instagramUrl.trim()) labels.push('Instagram');
    if (this.facebookUrl.trim()) labels.push('Facebook');
    if (this.screenshots.length > 0) labels.push(`📷 ${this.screenshots.length} screenshot(s)`);
    if (this.logoFile) labels.push('🎨 Logo');
    if (this.businessPhotos.length > 0) labels.push(`🖼️ ${this.businessPhotos.length} photo(s)`);
    return labels;
  }

  hasAnySource(): boolean {
    return (
      this.getCleanMapsLinks().length > 0 ||
      this.websiteUrl.trim().length > 3 ||
      this.instagramUrl.trim().length > 1 ||
      this.facebookUrl.trim().length > 1 ||
      this.screenshots.length > 0 ||
      Boolean(this.logoFile) ||
      this.businessPhotos.length > 0
    );
  }

  canExtract(): boolean {
    return !this.busy && this.consent && this.hasAnySource();
  }

  private async prepareImagePayload(file: File, kind: MultiSourceImagePayload['kind']): Promise<MultiSourceImagePayload> {
    let uploadBlob: Blob = file;
    let uploadMime = (file.type || 'image/jpeg').toLowerCase();
    try {
      const optimized = await optimizeFlyerImage(file);
      if (optimized?.ocrFile && optimized.ocrFile.size <= MAX_FLYER_BYTES) {
        uploadBlob = optimized.ocrFile;
        uploadMime = (optimized.ocrFile.type || 'image/jpeg').toLowerCase();
      }
    } catch {
      // Safe fallback to original verified file
    }
    const bytes = new Uint8Array(await uploadBlob.arrayBuffer());
    const safeMime: MultiSourceImagePayload['mimeType'] =
      uploadMime === 'image/png' || uploadMime === 'image/webp' ? uploadMime : 'image/jpeg';
    return {
      kind,
      mimeType: safeMime,
      dataBase64: uint8ToBase64(bytes),
      fileName: file.name,
    };
  }

  async extract(): Promise<void> {
    if (this.busy || !this.consent) return;
    this.errorCode = null;
    this.notBusinessWarning = false;

    const mapsLinks = this.getCleanMapsLinks();
    const rawWebsite = this.websiteUrl.trim();
    const rawInstagram = this.instagramUrl.trim();
    const rawFacebook = this.facebookUrl.trim();

    if (!this.hasAnySource()) {
      this.errorCode = 'no_sources';
      this.cdr.markForCheck();
      return;
    }

    for (const link of mapsLinks) {
      if (!validateGoogleMapsUrl(link).ok) {
        this.errorCode = 'invalid_maps_url';
        this.cdr.markForCheck();
        return;
      }
    }

    if (rawWebsite) {
      const wCheck = validateQuickSetupWebsiteUrl(rawWebsite);
      if (!wCheck.ok) {
        this.errorCode = wCheck.code === 'restricted_platform' ? 'restricted_platform' : 'invalid_url';
        this.cdr.markForCheck();
        return;
      }
    }

    const token = await this.authService.getToken();
    if (!token) {
      this.errorCode = 'auth';
      this.cdr.markForCheck();
      return;
    }

    this.busy = true;
    this.cdr.markForCheck();

    try {
      const imagePayloads: MultiSourceImagePayload[] = [];
      for (const shot of this.screenshots) {
        imagePayloads.push(await this.prepareImagePayload(shot.file, shot.kind));
      }
      if (this.logoFile && imagePayloads.length < 4) {
        imagePayloads.push(await this.prepareImagePayload(this.logoFile, 'logo'));
      } else if (this.businessPhotos.length > 0 && imagePayloads.length < 4) {
        imagePayloads.push(await this.prepareImagePayload(this.businessPhotos[0].file, 'photo'));
      }

      const response = await fetch('/api/quick-setup/extract', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'X-VAMO-Language': this.i18n.lang(),
        },
        body: JSON.stringify({
          mode: 'multi_source',
          language: this.i18n.lang(),
          googleMapsLinks: mapsLinks,
          websiteUrl: rawWebsite || null,
          instagramUrl: rawInstagram ? (cleanSocialHandleOrUrl(rawInstagram, 'instagram') || rawInstagram) : null,
          facebookUrl: rawFacebook ? (cleanSocialHandleOrUrl(rawFacebook, 'facebook') || rawFacebook) : null,
          images: imagePayloads,
        }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        this.errorCode = this.mapServerError(response.status, body.error);
        return;
      }

      const data = (await response.json()) as { details?: unknown; meta?: BusinessSetupMeta | null };
      const details = normalizeBusinessSetupDetails(data?.details);
      if (!details.isBusinessInfo) {
        this.notBusinessWarning = true;
        return;
      }

      this.lastSummaries = Array.isArray(data?.meta?.sourceSummaries) ? data.meta!.sourceSummaries! : [];
      this.lastPagesAnalyzed = Number(data?.meta?.pagesAnalyzed || 0);
      this.lastGoogleAttribution = Boolean(data?.meta?.googlePlacesAttribution);

      const authorizedLogo = this.logoFile && this.useUploadedImageAsLogo ? this.logoFile : null;
      const authorizedPhotos = this.businessPhotos.map((p) => p.file);

      this.applied = true;
      this.expanded = false;
      this.extracted.emit({
        details,
        meta: data?.meta ?? null,
        logoFile: authorizedLogo,
        photoFiles: authorizedPhotos,
      });
    } catch {
      this.errorCode = 'unavailable';
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  private mapServerError(status: number, code?: string): SetupErrorCode {
    if (status === 401) return 'auth';
    if (status === 403) return 'forbidden';
    if (status === 429) return 'rate_limited';
    if (status === 413) return 'oversize';
    if (status === 415) return 'invalid_image';
    if (code === 'no_sources_provided') return 'no_sources';
    if (code === 'invalid_maps_url') return 'invalid_maps_url';
    if (code === 'restricted_platform') return 'restricted_platform';
    if (code === 'robots_disallowed') return 'robots_disallowed';
    if (code === 'website_unreachable') return 'website_unreachable';
    if (code === 'invalid_website_url') return 'invalid_url';
    if (status === 422 || code === 'unreadable_source' || code === 'website_unreadable') return 'unreadable';
    return 'unavailable';
  }
}
