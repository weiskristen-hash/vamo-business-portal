import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, EventEmitter, Input, OnDestroy, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../core/services/auth.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import {
  BusinessSetupDetails,
  BusinessSetupMeta,
  QuickSetupSourceKind,
  normalizeBusinessSetupDetails,
  validateQuickSetupWebsiteUrl,
} from '../../../core/quick-setup/business-setup-contract';
import { FLYER_MIME_TYPES, MAX_FLYER_BYTES, flyerMimeMatches } from '../../../core/quick-post/flyer-contract';
import { optimizeFlyerImage } from '../../../core/quick-post/flyer-image-optimizer';

export interface QuickSetupResult {
  details: BusinessSetupDetails;
  meta: BusinessSetupMeta | null;
  /** Authorized original logo file when the user explicitly opted to use their uploaded image as logo. */
  logoFile: File | null;
}

type SetupErrorCode =
  | 'invalid_image'
  | 'oversize'
  | 'invalid_url'
  | 'restricted_platform'
  | 'robots_disallowed'
  | 'website_unreachable'
  | 'auth'
  | 'forbidden'
  | 'rate_limited'
  | 'unreadable'
  | 'unavailable';

const COPY = {
  en: {
    badge: 'Quick Setup · AI Assisted',
    titleOnboarding: 'Prefill your business profile in seconds',
    titleAddLocation: 'Prefill this location with Quick Setup (optional)',
    intro:
      'Upload a screenshot of your own Instagram or Google Business profile, a business card/flyer, or enter your own website URL. You can edit everything or skip and enter details manually below.',
    tabScreenshot: 'Profile Screenshot',
    tabCard: 'Card / Flyer / Logo',
    tabWebsite: 'Website URL',
    chooseScreenshot: 'Upload Instagram or Google Business screenshot',
    chooseCard: 'Upload business card, brochure, or logo',
    chooseHint: 'JPG, PNG, or WebP up to 8 MB · Screenshots auto-cropped',
    urlLabel: 'Your business website URL',
    urlPlaceholder: 'https://yourbusiness.com',
    urlHint: 'Enter your own public website. For Instagram or Google Business, use the Profile Screenshot tab.',
    logoConsent: 'Use this image as my business logo (I own or have permission to use this original asset)',
    aiConsent: 'I have permission to use this content and allow VAMO AI to prefill my business profile.',
    extractBtn: 'Extract & prefill profile',
    busyImage: 'Reading image & prefilling profile…',
    busyWebsite: 'Reading website & prefilling profile…',
    appliedTitle: 'Profile prefilled — review any highlighted fields below',
    appliedHint: 'Nothing is saved until you click Create below.',
    tryAnother: 'Scan another source',
    skipNote: 'Optional — you can skip Quick Setup and fill in the form manually below anytime.',
    notBusiness:
      'We could not find clear business details in this source. You can try another screenshot/URL or enter your details manually below.',
    errors: {
      invalid_image: 'Please choose a valid JPG, PNG, or WebP image up to 8 MB.',
      oversize: 'This image exceeds the 8 MB limit. Please choose a smaller file.',
      invalid_url: 'Please enter a valid public website URL (e.g. https://yourbusiness.com).',
      restricted_platform:
        'Instagram, Facebook, Google Maps, and directory links cannot be fetched automatically. Switch to the Profile Screenshot tab and upload a screenshot of your own profile instead.',
      robots_disallowed: 'This website does not allow automated reading. Please upload a screenshot or enter details manually.',
      website_unreachable: 'We could not load that website right now. Please check the URL, upload a screenshot, or enter details manually.',
      auth: 'Please sign in again to use Quick Setup.',
      forbidden: 'Quick Setup is currently restricted to authorized active staging accounts.',
      rate_limited: 'Too many Quick Setup requests in a short time. Please wait a minute and try again.',
      unreadable: 'We could not read clear business details from that source. Please fill in the form below.',
      unavailable: 'Quick Setup is temporarily unavailable. You can still enter your details manually below.',
    },
  },
  es: {
    badge: 'Configuración rápida · Con IA',
    titleOnboarding: 'Completa el perfil de tu negocio en segundos',
    titleAddLocation: 'Completa esta ubicación con Configuración rápida (opcional)',
    intro:
      'Sube una captura de tu propio perfil de Instagram o Google Business, una tarjeta/flyer o ingresa el sitio web de tu negocio. Puedes editar todo o llenar el formulario manualmente abajo.',
    tabScreenshot: 'Captura de perfil',
    tabCard: 'Tarjeta / Flyer / Logo',
    tabWebsite: 'Sitio web',
    chooseScreenshot: 'Subir captura de Instagram o Google Business',
    chooseCard: 'Subir tarjeta, folleto o logo',
    chooseHint: 'JPG, PNG o WebP hasta 8 MB · Recorte automático de capturas',
    urlLabel: 'URL del sitio web de tu negocio',
    urlPlaceholder: 'https://tunegocio.com',
    urlHint: 'Ingresa tu propio sitio web público. Para Instagram o Google Business, usa la pestaña Captura de perfil.',
    logoConsent: 'Usar esta imagen como logo de mi negocio (soy titular o tengo permiso para usar este archivo original)',
    aiConsent: 'Tengo permiso para usar este contenido y autorizo a la IA de VAMO a completar mi perfil.',
    extractBtn: 'Extraer y completar perfil',
    busyImage: 'Leyendo imagen y completando perfil…',
    busyWebsite: 'Leyendo sitio web y completando perfil…',
    appliedTitle: 'Perfil completado — revisa los campos resaltados abajo',
    appliedHint: 'Nada se guarda hasta que pulses Crear abajo.',
    tryAnother: 'Usar otra fuente',
    skipNote: 'Opcional — puedes omitir Configuración rápida y llenar el formulario manualmente abajo.',
    notBusiness:
      'No encontramos datos claros de negocio en esta fuente. Prueba con otra imagen/URL o completa el formulario manualmente abajo.',
    errors: {
      invalid_image: 'Elige una imagen JPG, PNG o WebP válida de hasta 8 MB.',
      oversize: 'La imagen supera el límite de 8 MB. Elige un archivo más liviano.',
      invalid_url: 'Ingresa una URL pública válida (ej. https://tunegocio.com).',
      restricted_platform:
        'Los enlaces de Instagram, Facebook, Google Maps o directorios no se pueden leer automáticamente. Usa la pestaña Captura de perfil y sube una captura de tu propio perfil.',
      robots_disallowed: 'Este sitio web no permite lectura automática. Sube una captura o ingresa los datos manualmente.',
      website_unreachable: 'No pudimos abrir ese sitio web ahora. Verifica la URL, sube una captura o llena el formulario abajo.',
      auth: 'Inicia sesión nuevamente para usar Configuración rápida.',
      forbidden: 'Configuración rápida está limitada a cuentas activas autorizadas en staging.',
      rate_limited: 'Demasiadas solicitudes en poco tiempo. Espera un minuto e inténtalo de nuevo.',
      unreadable: 'No pudimos leer datos claros del negocio. Completa el formulario manualmente abajo.',
      unavailable: 'Configuración rápida no está disponible por ahora. Puedes completar el formulario manualmente abajo.',
    },
  },
  fr: {
    badge: 'Configuration rapide · Assistée par IA',
    titleOnboarding: 'Préremplissez votre profil en quelques secondes',
    titleAddLocation: 'Préremplir cet établissement avec Configuration rapide (optionnel)',
    intro:
      'Importez une capture de votre propre profil Instagram ou Google Business, une carte de visite/brochure, ou saisissez l’URL de votre site web. Vous pouvez tout modifier ou remplir manuellement ci-dessous.',
    tabScreenshot: 'Capture de profil',
    tabCard: 'Carte / Flyer / Logo',
    tabWebsite: 'Site web',
    chooseScreenshot: 'Importer une capture Instagram ou Google Business',
    chooseCard: 'Importer une carte, brochure ou logo',
    chooseHint: 'JPG, PNG ou WebP jusqu’à 8 Mo · Recadrage auto des captures',
    urlLabel: 'URL du site web de votre établissement',
    urlPlaceholder: 'https://votreentreprise.com',
    urlHint: 'Saisissez votre propre site web public. Pour Instagram ou Google Business, utilisez l’onglet Capture de profil.',
    logoConsent: 'Utiliser cette image comme logo de mon établissement (je possède les droits sur cet original)',
    aiConsent: 'J’ai l’autorisation d’utiliser ce contenu et j’accepte que l’IA VAMO préremplisse mon profil.',
    extractBtn: 'Extraire et préremplir',
    busyImage: 'Analyse de l’image et préremplissage…',
    busyWebsite: 'Lecture du site web et préremplissage…',
    appliedTitle: 'Profil prérempli — vérifiez les champs surlignés ci-dessous',
    appliedHint: 'Rien n’est enregistré avant de cliquer sur Créer ci-dessous.',
    tryAnother: 'Essayer une autre source',
    skipNote: 'Optionnel — vous pouvez ignorer Configuration rapide et remplir le formulaire manuellement ci-dessous.',
    notBusiness:
      'Nous n’avons pas trouvé d’informations claires d’établissement. Essayez une autre image/URL ou remplissez le formulaire manuellement.',
    errors: {
      invalid_image: 'Choisissez une image JPG, PNG ou WebP valide de 8 Mo maximum.',
      oversize: 'Cette image dépasse 8 Mo. Choisissez un fichier plus léger.',
      invalid_url: 'Saisissez une URL publique valide (ex. https://votreentreprise.com).',
      restricted_platform:
        'Instagram, Facebook, Google Maps et les annuaires ne peuvent pas être lus automatiquement. Utilisez l’onglet Capture de profil avec une capture de votre propre profil.',
      robots_disallowed: 'Ce site n’autorise pas la lecture automatique. Importez une capture ou saisissez vos infos manuellement.',
      website_unreachable: 'Impossible de charger ce site web. Vérifiez l’URL, importez une capture ou remplissez le formulaire.',
      auth: 'Reconnectez-vous pour utiliser Configuration rapide.',
      forbidden: 'Configuration rapide est réservée aux comptes actifs autorisés en staging.',
      rate_limited: 'Trop de demandes en peu de temps. Patientez une minute avant de réessayer.',
      unreadable: 'Impossible de lire clairement ces informations. Remplissez le formulaire ci-dessous.',
      unavailable: 'Configuration rapide est temporairement indisponible. Vous pouvez remplir le formulaire manuellement.',
    },
  },
};

@Component({
  selector: 'app-quick-setup-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section class="qs-panel" [attr.aria-label]="c.badge" data-testid="quick-setup-panel">
      <ng-container *ngIf="applied && !expanded; else expandedView">
        <div class="qs-applied-bar">
          <div class="qs-applied-icon" aria-hidden="true">✨</div>
          <div class="qs-applied-copy">
            <strong>{{ c.appliedTitle }}</strong>
            <span>{{ c.appliedHint }}</span>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" (click)="resetForAnother()">
            {{ c.tryAnother }}
          </button>
        </div>
      </ng-container>

      <ng-template #expandedView>
        <div class="qs-header">
          <span class="qs-badge">{{ c.badge }}</span>
          <h2 class="qs-title">{{ mode === 'add-location' ? c.titleAddLocation : c.titleOnboarding }}</h2>
          <p class="qs-intro">{{ c.intro }}</p>
        </div>

        <div class="qs-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            class="qs-tab"
            [class.active]="activeTab === 'screenshot'"
            [attr.aria-selected]="activeTab === 'screenshot'"
            (click)="switchTab('screenshot')"
          >
            {{ c.tabScreenshot }}
          </button>
          <button
            type="button"
            role="tab"
            class="qs-tab"
            [class.active]="activeTab === 'card'"
            [attr.aria-selected]="activeTab === 'card'"
            (click)="switchTab('card')"
          >
            {{ c.tabCard }}
          </button>
          <button
            type="button"
            role="tab"
            class="qs-tab"
            [class.active]="activeTab === 'website'"
            [attr.aria-selected]="activeTab === 'website'"
            (click)="switchTab('website')"
          >
            {{ c.tabWebsite }}
          </button>
        </div>

        <!-- Image Upload Tabs (Screenshot or Card/Brochure/Logo) -->
        <div *ngIf="activeTab !== 'website'" class="qs-source-body">
          <label class="qs-upload-box" [class.has-file]="!!selectedFile">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              [disabled]="busy"
              (change)="onFileSelected($event)"
            />
            <ng-container *ngIf="previewUrl; else uploadPrompt">
              <img [src]="previewUrl" alt="" class="qs-preview-thumb" />
              <div class="qs-file-meta">
                <strong>{{ selectedFile?.name }}</strong>
                <span>{{ c.chooseHint }}</span>
              </div>
            </ng-container>
            <ng-template #uploadPrompt>
              <div class="qs-upload-icon" aria-hidden="true">📷</div>
              <strong>{{ activeTab === 'screenshot' ? c.chooseScreenshot : c.chooseCard }}</strong>
              <span class="qs-upload-hint">{{ c.chooseHint }}</span>
            </ng-template>
          </label>

          <label *ngIf="activeTab === 'card' && selectedFile" class="qs-check-row">
            <input type="checkbox" name="useAsLogo" [(ngModel)]="useUploadedImageAsLogo" [disabled]="busy" />
            <span>{{ c.logoConsent }}</span>
          </label>
        </div>

        <!-- Website URL Tab -->
        <div *ngIf="activeTab === 'website'" class="qs-source-body">
          <label for="qs-website-input" class="qs-field-label">{{ c.urlLabel }}</label>
          <input
            id="qs-website-input"
            type="url"
            name="quickSetupUrl"
            class="form-control qs-url-input"
            [(ngModel)]="websiteUrl"
            [placeholder]="c.urlPlaceholder"
            [disabled]="busy"
            autocomplete="url"
            inputmode="url"
          />
          <p class="qs-field-hint">{{ c.urlHint }}</p>
        </div>

        <!-- Permission Consent -->
        <label class="qs-check-row qs-consent-row">
          <input type="checkbox" name="qsConsent" [(ngModel)]="consent" [disabled]="busy" />
          <span>{{ c.aiConsent }}</span>
        </label>

        <!-- Error / Warning -->
        <div *ngIf="errorCode" class="qs-alert qs-alert--error" role="alert">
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
            <span>{{ busy ? (activeTab === 'website' ? c.busyWebsite : c.busyImage) : c.extractBtn }}</span>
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
    .qs-tabs {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px;
      background: rgba(255, 255, 255, 0.75);
      padding: 4px;
      border-radius: 10px;
      border: 1px solid #e2e8f0;
    }
    .qs-tab {
      border: none;
      background: transparent;
      color: #475569;
      font-size: 0.78rem;
      font-weight: 700;
      padding: 8px 6px;
      border-radius: 8px;
      cursor: pointer;
      font-family: inherit;
      transition: all 0.15s ease;
    }
    .qs-tab.active {
      background: #ffffff;
      color: #6d28d9;
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08);
    }
    .qs-source-body { display: flex; flex-direction: column; gap: 8px; }
    .qs-upload-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 16px 12px;
      background: #ffffff;
      border: 1.5px dashed #cbd5e1;
      border-radius: 10px;
      cursor: pointer;
      text-align: center;
      transition: border-color 0.15s ease, background 0.15s ease;
    }
    .qs-upload-box:hover { border-color: var(--vamo-pink, #F93CAD); background: #fffbfd; }
    .qs-upload-box.has-file { flex-direction: row; text-align: left; justify-content: flex-start; gap: 12px; }
    .qs-upload-icon { font-size: 1.4rem; line-height: 1; }
    .qs-upload-hint { font-size: 0.76rem; color: #64748b; }
    .qs-preview-thumb { width: 52px; height: 52px; border-radius: 8px; object-fit: cover; flex-shrink: 0; border: 1px solid #e2e8f0; }
    .qs-file-meta { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .qs-file-meta strong { font-size: 0.84rem; color: #0f172a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .qs-file-meta span { font-size: 0.74rem; color: #64748b; }
    .qs-field-label { font-size: 0.82rem; font-weight: 700; color: #1e293b; }
    .qs-url-input {
      width: 100%;
      height: 42px;
      padding: 8px 12px;
      border-radius: 8px;
      border: 1.5px solid #cbd5e1;
      background: #ffffff;
      font-size: 0.9rem;
      box-sizing: border-box;
    }
    .qs-field-hint { margin: 0; font-size: 0.76rem; color: #64748b; line-height: 1.4; }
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
    .qs-applied-bar {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .qs-applied-icon { font-size: 1.25rem; }
    .qs-applied-copy { flex: 1; min-width: 180px; display: flex; flex-direction: column; gap: 2px; }
    .qs-applied-copy strong { font-size: 0.88rem; color: #0f172a; }
    .qs-applied-copy span { font-size: 0.76rem; color: #475569; }
    @media (max-width: 480px) {
      .qs-tabs { grid-template-columns: 1fr; }
    }
  `],
})
export class QuickSetupPanelComponent implements OnDestroy {
  @Input() mode: 'onboarding' | 'add-location' = 'onboarding';
  @Output() extracted = new EventEmitter<QuickSetupResult>();

  private readonly authService = inject(AuthService);
  private readonly i18n = inject(I18nService);
  private readonly cdr = inject(ChangeDetectorRef);

  activeTab: 'screenshot' | 'card' | 'website' = 'screenshot';
  selectedFile: File | null = null;
  previewUrl: string | null = null;
  websiteUrl = '';
  useUploadedImageAsLogo = false;
  consent = false;
  busy = false;
  applied = false;
  expanded = true;
  errorCode: SetupErrorCode | null = null;
  notBusinessWarning = false;

  get c() {
    return COPY[this.i18n.lang()] || COPY.en;
  }

  ngOnDestroy(): void {
    this.revokePreview();
  }

  private revokePreview(): void {
    if (this.previewUrl && this.previewUrl.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(this.previewUrl);
      } catch {}
    }
    this.previewUrl = null;
  }

  switchTab(tab: 'screenshot' | 'card' | 'website'): void {
    if (this.busy) return;
    this.activeTab = tab;
    this.errorCode = null;
    this.notBusinessWarning = false;
    if (tab !== 'card') {
      this.useUploadedImageAsLogo = false;
    }
  }

  resetForAnother(): void {
    this.expanded = true;
    this.errorCode = null;
    this.notBusinessWarning = false;
  }

  async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0] ?? null;
    if (input) input.value = '';
    if (!file) return;

    this.errorCode = null;
    this.notBusinessWarning = false;

    if (file.size > MAX_FLYER_BYTES) {
      this.errorCode = 'oversize';
      this.cdr.markForCheck();
      return;
    }
    const mime = (file.type || '').toLowerCase();
    if (!FLYER_MIME_TYPES.includes(mime as (typeof FLYER_MIME_TYPES)[number])) {
      this.errorCode = 'invalid_image';
      this.cdr.markForCheck();
      return;
    }
    try {
      const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      if (!flyerMimeMatches(head, mime)) {
        this.errorCode = 'invalid_image';
        this.cdr.markForCheck();
        return;
      }
    } catch {
      this.errorCode = 'invalid_image';
      this.cdr.markForCheck();
      return;
    }

    this.revokePreview();
    this.selectedFile = file;
    this.previewUrl = URL.createObjectURL(file);
    this.cdr.markForCheck();
  }

  canExtract(): boolean {
    if (this.busy || !this.consent) return false;
    if (this.activeTab === 'website') {
      return this.websiteUrl.trim().length > 3;
    }
    return Boolean(this.selectedFile);
  }

  async extract(): Promise<void> {
    if (!this.canExtract()) return;
    this.errorCode = null;
    this.notBusinessWarning = false;

    if (this.activeTab === 'website') {
      const check = validateQuickSetupWebsiteUrl(this.websiteUrl);
      if (!check.ok) {
        this.errorCode = check.code === 'restricted_platform' ? 'restricted_platform' : 'invalid_url';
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
      let response: Response;
      if (this.activeTab === 'website') {
        response = await fetch('/api/quick-setup/extract', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'X-VAMO-Language': this.i18n.lang(),
          },
          body: JSON.stringify({
            mode: 'website',
            url: this.websiteUrl.trim(),
            language: this.i18n.lang(),
          }),
        });
      } else {
        const sourceFile = this.selectedFile!;
        let uploadBlob: Blob = sourceFile;
        let uploadMime = sourceFile.type || 'image/jpeg';

        // Reuse existing deterministic screenshot auto-crop / resize pipeline for crisp AI text reading
        try {
          const optimized = await optimizeFlyerImage(sourceFile);
          if (optimized?.ocrFile && optimized.ocrFile.size <= MAX_FLYER_BYTES) {
            uploadBlob = optimized.ocrFile;
            uploadMime = optimized.ocrFile.type || 'image/jpeg';
          }
        } catch {
          // Safe fallback to original verified file
        }

        const sourceKind: QuickSetupSourceKind =
          this.activeTab === 'screenshot' ? 'instagram_screenshot' : 'promotional_image';
        const payloadBuffer = await uploadBlob.arrayBuffer();
        response = await fetch('/api/quick-setup/extract', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': uploadMime,
            'X-VAMO-Language': this.i18n.lang(),
            'X-VAMO-Setup-Source': sourceKind,
          },
          body: payloadBuffer,
        });
      }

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

      const logoFile =
        this.activeTab === 'card' && this.useUploadedImageAsLogo && this.selectedFile
          ? this.selectedFile
          : null;

      this.applied = true;
      this.expanded = false;
      this.extracted.emit({
        details,
        meta: data?.meta ?? null,
        logoFile,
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
    if (code === 'restricted_platform') return 'restricted_platform';
    if (code === 'robots_disallowed') return 'robots_disallowed';
    if (code === 'website_unreachable') return 'website_unreachable';
    if (code === 'invalid_website_url') return 'invalid_url';
    if (status === 422 || code === 'unreadable_source' || code === 'website_unreadable') return 'unreadable';
    return 'unavailable';
  }
}
