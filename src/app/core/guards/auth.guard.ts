import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { capturePromoCode, extractPromoFromUrl } from '../utils/promo-code.util';
import { captureBusinessAcquisition } from '../utils/business-acquisition.util';

export const authGuard: CanActivateFn = async (route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  const promo = capturePromoCode(route?.queryParamMap?.get('promo') ?? extractPromoFromUrl(state?.url));
  const acq = captureBusinessAcquisition(route?.queryParamMap, state?.url);
  const user = await authService.waitForInitialAuth();

  if (user) {
    return true;
  }

  // Not logged in -> redirect to login with returnUrl (and preserve promo/plan/lang if present)
  const queryParams: Record<string, string> = { returnUrl: state.url };
  if (promo) {
    queryParams['promo'] = promo;
  }
  if (acq.plan) {
    queryParams['plan'] = acq.plan;
  }
  const urlLang = route?.queryParamMap?.get('lang') ?? (state?.url?.includes('lang=') ? acq.context.lang : null);
  if (urlLang && ['en', 'es', 'fr'].includes(urlLang)) {
    queryParams['lang'] = urlLang;
  }
  return router.createUrlTree(['/login'], { queryParams });
};
