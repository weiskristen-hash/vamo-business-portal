import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { DOCUMENT } from '@angular/common';
import { SupportedLang } from '../i18n/i18n.service';

export type PortalPublicSurface = 'landing' | 'login' | 'register' | 'app';

interface LocalizedSeoCopy {
  title: string;
  description: string;
}

const LANDING_SEO_BY_LANG: Record<SupportedLang, LocalizedSeoCopy> = {
  en: {
    title: 'VAMO for Business | Get Discovered by Locals & Travelers in the Dominican Republic',
    description:
      'Connect your business with locals and travelers looking for things to do in the Dominican Republic. Promote events, experiences, and offers with 0% commission — start your first month free.',
  },
  es: {
    title: 'VAMO para Negocios | Haz que descubran tu negocio en República Dominicana',
    description:
      'Conecta tu negocio con residentes y viajeros que buscan qué hacer en la República Dominicana. Publica eventos, experiencias y ofertas con 0% de comisión — comienza tu primer mes gratis.',
  },
  fr: {
    title: 'VAMO Entreprises | Faites découvrir votre activité en République dominicaine',
    description:
      'Connectez votre établissement aux résidents et voyageurs qui cherchent quoi faire en République dominicaine. Publiez événements, activités et offres sans commission — premier mois gratuit.',
  },
};

const LOGIN_SEO_BY_LANG: Record<SupportedLang, LocalizedSeoCopy> = {
  en: {
    title: 'Partner Login | VAMO Business Portal',
    description: 'Sign in to your VAMO Business Portal account to manage your business profile, listings, and subscription.',
  },
  es: {
    title: 'Iniciar sesión | Portal de Negocios VAMO',
    description: 'Inicia sesión en el Portal de Negocios VAMO para gestionar el perfil de tu negocio, publicaciones y suscripción.',
  },
  fr: {
    title: 'Connexion Partenaire | Portail Entreprise VAMO',
    description: 'Connectez-vous à votre Portail Entreprise VAMO pour gérer votre profil, vos annonces et votre abonnement.',
  },
};

const REGISTER_SEO_BY_LANG: Record<SupportedLang, LocalizedSeoCopy> = {
  en: {
    title: 'Create Business Account | VAMO Business Portal',
    description: 'Create your VAMO Business Portal account and start reaching locals and travelers in the Dominican Republic.',
  },
  es: {
    title: 'Crear cuenta de negocio | Portal de Negocios VAMO',
    description: 'Crea tu cuenta en el Portal de Negocios VAMO y conecta con residentes y viajeros en la República Dominicana.',
  },
  fr: {
    title: 'Créer un compte entreprise | Portail Entreprise VAMO',
    description: 'Créez votre compte Portail Entreprise VAMO et touchez résidents et voyageurs en République dominicaine.',
  },
};

const CANONICAL_ORIGIN = 'https://business.vamo-app.com';

@Injectable({ providedIn: 'root' })
export class PortalSeoService {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly doc = inject(DOCUMENT);

  applySurfaceSeo(surface: PortalPublicSurface, lang: SupportedLang): void {
    const safeLang: SupportedLang = lang === 'es' || lang === 'fr' ? lang : 'en';

    if (surface === 'landing') {
      const copy = LANDING_SEO_BY_LANG[safeLang];
      const canonicalHref =
        safeLang === 'en' ? `${CANONICAL_ORIGIN}/` : `${CANONICAL_ORIGIN}/?lang=${safeLang}`;

      this.title.setTitle(copy.title);
      this.meta.updateTag({ name: 'description', content: copy.description });
      this.meta.updateTag({ name: 'robots', content: 'index, follow' });
      this.meta.updateTag({ property: 'og:title', content: copy.title });
      this.meta.updateTag({ property: 'og:description', content: copy.description });
      this.meta.updateTag({ property: 'og:url', content: canonicalHref });
      this.setCanonical(canonicalHref);
      return;
    }

    const copy =
      surface === 'register'
        ? REGISTER_SEO_BY_LANG[safeLang]
        : LOGIN_SEO_BY_LANG[safeLang];
    const pathSuffix = surface === 'register' ? '/register' : '/login';

    this.title.setTitle(copy.title);
    this.meta.updateTag({ name: 'description', content: copy.description });
    this.meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
    this.setCanonical(`${CANONICAL_ORIGIN}${pathSuffix}`);
  }

  private setCanonical(href: string): void {
    if (!this.doc?.head) return;
    let link = this.doc.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!link) {
      link = this.doc.createElement('link');
      link.setAttribute('rel', 'canonical');
      this.doc.head.appendChild(link);
    }
    link.setAttribute('href', href);
  }
}
