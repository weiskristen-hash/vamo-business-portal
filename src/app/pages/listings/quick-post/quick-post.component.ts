import { CommonModule } from '@angular/common';
import { Component, ChangeDetectorRef, EventEmitter, Input, Output, OnDestroy, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BusinessService } from '../../../core/services/business.service';
import { AuthService } from '../../../core/services/auth.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { EVENT_CATEGORIES, PRICE_UNITS } from '../../../core/models/event.model';
import { FLYER_MIME_TYPES, MAX_FLYER_BYTES, FlyerDetails, normalizeFlyerDetails, missingFlyerFields, flyerMimeMatches } from '../../../core/quick-post/flyer-contract';

export type QuickPostSelection = { file: File; details: FlyerDetails };
const COPY = {
  en:{title:'Create from a flyer',intro:'Upload an existing flyer and review the suggested details before adding them to your post.',choose:'Choose flyer',consent:'I have permission to use this flyer and allow it to be sent to our AI service for analysis.',analyze:'Read flyer',busy:'Reading flyer…',review:'Review extracted details',name:'Event name',description:'Description',category:'Category',date:'Date',start:'Start time',end:'End time (optional)',priceType:'Admission',free:'Free',paid:'Paid',contact:'Contact for price',price:'Price',currency:'Currency',select:'Select or confirm',priceUnit:'Price covers',per_person:'Per person',per_group:'Per group',per_week:'Per week',per_month:'Per month',duplicate:'A post with the same name and date already exists. Check Your Posts before creating another.',checkFailed:'Could not check for duplicate posts. Please use the normal editor.',venue:'Venue on flyer',confirm:'I checked the event details, venue, date, time and admission.',use:'Fill post form',missing:'Complete all required fields. Past events cannot be imported.',notEvent:'This flyer may not describe one upcoming event. Create the post manually instead.',unavailable:'Flyer analysis is unavailable. You can still create your post manually.',invalid:'Choose a valid JPG, PNG or WebP image up to 8 MB.',manual:'Continue with the normal editor below if you prefer.',reviewVenue:'Confirm the venue matches your business and check the location in the post editor.'},
  es:{title:'Crear desde un flyer',intro:'Sube un flyer y revisa los datos sugeridos antes de añadirlos a tu publicación.',choose:'Elegir flyer',consent:'Tengo permiso para usar este flyer y enviarlo al servicio de IA para analizarlo.',analyze:'Leer flyer',busy:'Leyendo flyer…',review:'Revisar datos extraídos',name:'Nombre del evento',description:'Descripción',category:'Categoría',date:'Fecha',start:'Hora de inicio',end:'Hora de fin (opcional)',priceType:'Entrada',free:'Gratis',paid:'De pago',contact:'Consultar precio',price:'Precio',currency:'Moneda',select:'Seleccionar o confirmar',priceUnit:'Precio por',per_person:'Persona',per_group:'Grupo',per_week:'Semana',per_month:'Mes',duplicate:'Ya existe una publicación con el mismo nombre y fecha. Revisa tus publicaciones.',checkFailed:'No se pudo comprobar duplicados. Usa el editor normal.',venue:'Lugar en el flyer',confirm:'Verifiqué los datos, el lugar, la fecha, la hora y la entrada.',use:'Completar formulario',missing:'Completa los campos obligatorios. No se pueden importar eventos pasados.',notEvent:'El flyer puede no describir un solo evento futuro. Crea la publicación manualmente.',unavailable:'El análisis no está disponible. Puedes crear la publicación manualmente.',invalid:'Elige una imagen JPG, PNG o WebP válida de hasta 8 MB.',manual:'Puedes continuar con el editor normal de abajo.',reviewVenue:'Confirma que el lugar corresponde a tu negocio y verifica la ubicación en el editor.'},
  fr:{title:'Créer depuis un flyer',intro:'Importez un flyer existant et vérifiez les informations proposées avant de compléter votre publication.',choose:'Choisir un flyer',consent:'Je suis autorisé à utiliser ce flyer et à le transmettre à notre service IA pour analyse.',analyze:'Lire le flyer',busy:'Analyse du flyer…',review:'Vérifier les informations',name:'Nom de l’événement',description:'Description',category:'Catégorie',date:'Date',start:'Heure de début',end:'Heure de fin (facultative)',priceType:'Entrée',free:'Gratuite',paid:'Payante',contact:'Contacter pour le prix',price:'Prix',currency:'Devise',select:'Sélectionner ou confirmer',priceUnit:'Prix par',per_person:'Personne',per_group:'Groupe',per_week:'Semaine',per_month:'Mois',duplicate:'Une publication avec le même nom et la même date existe déjà. Vérifiez vos publications.',checkFailed:'Impossible de vérifier les doublons. Utilisez l’éditeur normal.',venue:'Lieu sur le flyer',confirm:'J’ai vérifié les détails, le lieu, la date, les horaires et le prix.',use:'Remplir le formulaire',missing:'Complétez les champs obligatoires. Les événements passés ne peuvent pas être importés.',notEvent:'Ce flyer ne décrit peut-être pas un seul événement à venir. Créez la publication manuellement.',unavailable:'Analyse indisponible. Vous pouvez créer votre publication manuellement.',invalid:'Choisissez une image JPG, PNG ou WebP valide de 8 Mo maximum.',manual:'Vous pouvez continuer avec l’éditeur ci-dessous.',reviewVenue:'Confirmez que le lieu correspond à votre établissement et vérifiez-le dans l’éditeur.'}
};
@Component({
  selector:'app-quick-post',standalone:true,imports:[CommonModule,FormsModule],
  template:`
    <section class="flyer-panel card" aria-label="Quick Post">
      <div class="flyer-heading"><span class="flyer-icon" aria-hidden="true">+</span><div><h2>{{c.title}}</h2><p>{{c.intro}}</p></div></div>
      <label class="upload-target">
        <input type="file" accept="image/jpeg,image/png,image/webp" (change)="choose($event)" [disabled]="busy">
        <span>{{c.choose}}</span><small>JPG · PNG · WebP · 8 MB</small>
      </label>
      <div class="flyer-source" *ngIf="file"><img [src]="preview" alt=""><span>{{file.name}}</span></div>
      <label *ngIf="file && !details" class="confirmation"><input type="checkbox" [(ngModel)]="consent" [disabled]="busy">{{c.consent}}</label>
      <button *ngIf="file && !details" type="button" class="btn btn-primary" [disabled]="busy || !consent" (click)="analyze()">{{busy ? c.busy : c.analyze}}</button>
      <p *ngIf="error" class="error" role="alert">{{error}}</p>
      <div *ngIf="details as d">
        <ng-container *ngIf="d.isEvent; else notEvent">
          <h3>{{c.review}}</h3>
          <div class="review-grid" (input)="confirmed=false" (change)="confirmed=false">
            <label>{{c.name}} <input class="form-control" [(ngModel)]="d.name" maxlength="100" required></label>
            <label>{{c.category}} <select class="form-control" [(ngModel)]="d.category"><option [ngValue]="null">{{c.select}}</option><option *ngFor="let cat of categories" [value]="cat.value">{{categoryLabel(cat.value,cat.label)}}</option></select></label>
            <label class="wide">{{c.description}} <textarea class="form-control" rows="3" [(ngModel)]="d.description" maxlength="2000"></textarea></label>
            <label>{{c.date}} <input class="form-control" type="date" [min]="today" [(ngModel)]="d.startDate"></label>
            <label>{{c.start}} <input class="form-control" type="time" [(ngModel)]="d.startTime"></label>
            <label>{{c.end}} <input class="form-control" type="time" [(ngModel)]="d.endTime"></label>
            <label>{{c.priceType}} <select class="form-control" [(ngModel)]="d.priceType"><option [ngValue]="null">{{c.select}}</option><option value="free">{{c.free}}</option><option value="paid">{{c.paid}}</option><option value="contact">{{c.contact}}</option></select></label>
            <label *ngIf="d.priceType==='paid'">{{c.price}} <input class="form-control" type="number" min="0.01" step="0.01" [(ngModel)]="d.price"></label>
            <label *ngIf="d.priceType==='paid'">{{c.priceUnit}} <select class="form-control" [(ngModel)]="d.priceUnit"><option [ngValue]="null">{{c.select}}</option><option *ngFor="let unit of priceUnits" [value]="unit">{{c[unit]}}</option></select></label>
            <label *ngIf="d.priceType==='paid'">{{c.currency}} <select class="form-control" [(ngModel)]="d.currency"><option [ngValue]="null">{{c.select}}</option><option value="DOP">DOP</option><option value="USD">USD</option></select></label>
          </div>
          <p><strong>{{c.venue}}:</strong> {{d.venueText || '—'}} · {{providerName}}</p>
          <small>{{c.reviewVenue}}</small>
          <p class="error" *ngIf="missing.length">{{c.missing}} ({{missingLabels}})</p>
          <label class="confirmation"><input type="checkbox" [(ngModel)]="confirmed">{{c.confirm}}</label>
          <button type="button" class="btn btn-primary" [disabled]="busy || !confirmed || missing.length > 0" (click)="apply()">{{c.use}}</button>
        </ng-container>
        <ng-template #notEvent><p class="error" role="status">{{c.notEvent}}</p></ng-template>
      </div>
      <small>{{c.manual}}</small>
    </section>
  `,
  styles:[`
    :host{display:block;margin-bottom:20px}.flyer-panel{padding:20px;display:grid;gap:14px}.flyer-heading{display:flex;align-items:center;gap:12px}.flyer-heading h2{margin:0 0 4px;font-size:1.25rem}.flyer-heading p{margin:0;color:var(--text-muted,#a5a5b8);line-height:1.5}.flyer-icon{display:grid;place-items:center;width:44px;height:44px;flex-shrink:0;border-radius:12px;background:#fe397f;color:white;font-size:28px}.upload-target{position:relative;display:grid;text-align:center;gap:6px;padding:20px;border:1px dashed #fe397f;border-radius:10px;cursor:pointer;color:inherit}.upload-target input{position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer}.upload-target:focus-within{outline:2px solid #fe397f;outline-offset:3px}.upload-target small,.flyer-panel small{font-size:.85rem;color:var(--text-muted,#b5b5c5)}.flyer-source{display:flex;align-items:center;gap:12px;overflow-wrap:anywhere}.flyer-source img{width:110px;height:110px;object-fit:contain;border-radius:8px;background:#111}.confirmation{display:flex;align-items:flex-start;gap:9px;line-height:1.45;margin:12px 0}.confirmation input{margin-top:4px;flex-shrink:0}.review-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:12px 0}label{display:grid;gap:6px;min-width:0}.wide{grid-column:1/-1}.review-grid input,.review-grid textarea,.review-grid select{width:100%;box-sizing:border-box}.error{color:#ff9f9f;font-size:.9rem;line-height:1.4}.btn{width:100%;min-height:44px}.flyer-panel h3{margin:6px 0}@media(max-width:560px){.review-grid{grid-template-columns:1fr}.flyer-panel{padding:15px}}
  `]
})
export class QuickPostComponent implements OnDestroy {
  @Input() today = '';
  @Input() providerName = '';
  @Output() selected = new EventEmitter<QuickPostSelection>();
  private readonly auth = inject(AuthService);
  private readonly business = inject(BusinessService);
  private readonly i18n = inject(I18nService);
  private readonly cdr = inject(ChangeDetectorRef);
  readonly categories = EVENT_CATEGORIES;
  readonly priceUnits = PRICE_UNITS;
  file:File|null=null;
  preview='';
  details:FlyerDetails|null=null;
  consent=false;
  confirmed=false;
  busy=false;
  error='';
  private controller:AbortController|null=null;
  private version=0;
  get c(){return COPY[this.i18n.lang()];}
  get missing(){return this.details ? missingFlyerFields(this.details,this.today) : [];}
  get missingLabels(){return this.missing.map(key=>key==='startDate'?this.c.date:key==='startTime'?this.c.start:key==='priceType'?this.c.priceType:this.c[key as keyof typeof this.c]||key).join(', ');}
  categoryLabel(value:string,fallback:string){const k='CATEGORIES.'+value.toUpperCase();const s=this.i18n.t(k);return s===k?fallback:s;}
  async choose(event:Event){
    const file=(event.target as HTMLInputElement).files?.[0];
    (event.target as HTMLInputElement).value='';
    if(!file || this.busy) return;
    const version=++this.version;
    this.reset();
    if(file.size>MAX_FLYER_BYTES || !FLYER_MIME_TYPES.includes(file.type as typeof FLYER_MIME_TYPES[number])){this.error=this.c.invalid;return;}
    try{
      const head=new Uint8Array(await file.slice(0,12).arrayBuffer());
      if(version!==this.version)return;
      if(!flyerMimeMatches(head,file.type)){this.error=this.c.invalid;return;}
      this.file=file;this.preview=URL.createObjectURL(file);
    }catch{this.error=this.c.invalid;}
    finally{this.cdr.markForCheck();}
  }
  async analyze(){
    if(!this.file || !this.consent || this.busy)return;
    const version=this.version, file=this.file;
    const controller=new AbortController();this.controller=controller;
    this.busy=true;this.error='';this.details=null;
    try{
      const token=await this.auth.getToken();
      if(!token || controller.signal.aborted)throw Error();
      const r=await fetch('/api/quick-post/analyze',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':file.type,'X-VAMO-Language':this.i18n.lang()},body:file,signal:controller.signal});
      if(!r.ok)throw Error();
      const body=await r.json();
      if(version===this.version)this.details=normalizeFlyerDetails(body.details);
    }catch{if(version===this.version)this.error=this.c.unavailable;}
    finally{if(version===this.version){this.busy=false;this.controller=null;this.cdr.markForCheck();}}
  }
  async apply(){
    if(!this.file||!this.details?.isEvent||!this.confirmed||this.missing.length||this.busy)return;
    const version=this.version, file=this.file, details=normalizeFlyerDetails(this.details);
    const provider=this.auth.currentUser?.provider_link?.id;
    if(!provider)return;
    this.error='';this.busy=true;
    try{
      const events=await this.business.getEventsForProvider(provider);
      if(version!==this.version)return;
      const norm=(v:string)=>v.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toLowerCase();
      if(!this.confirmed || this.missing.length || JSON.stringify(normalizeFlyerDetails(this.details))!==JSON.stringify(details) || this.auth.currentUser?.provider_link?.id!==provider)return;
      if(events.some(event=>norm(event.name||'')===norm(details.name!)&&String(event.startDate||'').slice(0,10)===details.startDate)){
        this.error=this.c.duplicate;return;
      }
      this.selected.emit({file,details});
    }catch{if(version===this.version)this.error=this.c.checkFailed;}
    finally{if(version===this.version){this.busy=false;this.cdr.markForCheck();}}
  }
  private reset(){if(this.preview)URL.revokeObjectURL(this.preview);this.preview='';this.file=null;this.details=null;this.consent=false;this.confirmed=false;this.error='';}
  ngOnDestroy(){++this.version;this.controller?.abort();this.reset();}
}
