import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { I18nService } from '../i18n/i18n.service';
import {
  FIRST_MONTH_FREE_PROMO_CODE,
  capturePromoCode,
  capturePromoOffer,
  extractPromoFromUrl,
  hasFirstMonthFreeOfferInUrl,
} from '../utils/promo-code.util';
import { captureBusinessAcquisition } from '../utils/business-acquisition.util';

export const noAuthGuard: CanActivateFn = async (route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const i18n = inject(I18nService);

  const rawPromo = route?.queryParamMap?.get('promo') ?? extractPromoFromUrl(state?.url);
  if (hasFirstMonthFreeOfferInUrl(route?.queryParamMap?.get('offer'), state?.url)) {
    capturePromoOffer(rawPromo ?? FIRST_MONTH_FREE_PROMO_CODE);
  } else {
    capturePromoCode(rawPromo);
  }

  const acq = captureBusinessAcquisition(route?.queryParamMap, state?.url);
  if (acq.context.lang === 'en' || acq.context.lang === 'es' || acq.context.lang === 'fr') {
    i18n.setLang(acq.context.lang);
  }

  const user = await authService.waitForInitialAuth();

  if (!user) {
    return true;
  }

  // Logged-in user visiting public landing or /login continues directly to dashboard
  if (user.provider_link) {
    return router.createUrlTree(['/app/overview']);
  } else {
    return router.createUrlTree(['/no-business']);
  }
};
