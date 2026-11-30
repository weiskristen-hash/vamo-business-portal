import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ProfileCompletenessCardComponent } from './profile-completeness-card.component';
import { evaluateProfileCompleteness } from '../../../core/services/profile-completeness.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { Provider } from '../../../core/models/provider.model';

describe('ProfileCompletenessCardComponent', () => {
  let fixture: ComponentFixture<ProfileCompletenessCardComponent>;
  let component: ProfileCompletenessCardComponent;
  let i18n: I18nService;
  let routerSpy: { navigate: ReturnType<typeof vi.fn> };

  const baseComplete: Provider = {
    id: 'prov-1',
    name: 'Sunset Cafe',
    business_type: 'bakery',
    description: 'Fresh coffee and pastries by the beach.',
    address: 'Calle Principal 10',
    phone: '+18095550000',
    instagram: '@sunsetcafe',
    logo: { id: 'logo-1' },
    images: [{ directus_files_id: { id: 'img-1' } }],
    opening_times: [{ day: 'monday', opens_at: '08:00', closes_at: '17:00', closed: false }],
  };

  beforeEach(async () => {
    routerSpy = { navigate: vi.fn().mockResolvedValue(true) };

    await TestBed.configureTestingModule({
      imports: [ProfileCompletenessCardComponent],
      providers: [
        I18nService,
        { provide: Router, useValue: routerSpy },
      ],
    }).compileComponents();

    i18n = TestBed.inject(I18nService);
    i18n.setLang('en');

    fixture = TestBed.createComponent(ProfileCompletenessCardComponent);
    component = fixture.componentInstance;
  });

  it('renders percentage, progress bar, suggested improvements, and CTA for incomplete profile in EN and ES', () => {
    const partial = evaluateProfileCompleteness({
      ...baseComplete,
      logo: null,
      images: [],
      description: '',
    });
    fixture.componentRef.setInput('completeness', partial);
    fixture.componentRef.setInput('mode', 'dashboard-todo');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.pcc-main-title')?.textContent?.trim()).toBe('Complete your business profile');
    expect(el.querySelector('.pcc-percent-value')?.textContent?.trim()).toBe('67%');
    expect(el.querySelector('.pcc-remaining-pill')?.textContent?.trim()).toBe('3 improvements remaining');
    expect(el.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('67');
    expect(el.querySelector('.pcc-desc')?.textContent?.trim()).toBe(
      'Help customers discover your business and connect with you on VAMO.'
    );
    expect(el.querySelectorAll('.pcc-suggestion-item').length).toBe(3);
    expect(el.querySelector('.pcc-cta-btn')?.textContent?.trim()).toContain('Complete My Profile');

    // Switch to Spanish
    i18n.setLang('es');
    fixture.detectChanges();
    expect(el.querySelector('.pcc-main-title')?.textContent?.trim()).toBe('Completa el perfil de tu negocio');
    expect(el.querySelector('.pcc-remaining-pill')?.textContent?.trim()).toBe('Faltan 3 mejoras');
    expect(el.querySelector('.pcc-suggestions-label')?.textContent?.trim()).toBe('Mejoras sugeridas');
    expect(el.querySelector('.pcc-cta-btn')?.textContent?.trim()).toContain('Completar mi perfil');
  });

  it('navigates contextually with section and focus query params when clicking an improvement or CTA', () => {
    const partial = evaluateProfileCompleteness({
      ...baseComplete,
      logo: null,
      description: '',
    });
    fixture.componentRef.setInput('completeness', partial);
    fixture.componentRef.setInput('mode', 'dashboard-todo');
    fixture.detectChanges();

    const descBtn = fixture.nativeElement.querySelector(
      'button[data-criterion="description"]'
    ) as HTMLButtonElement;
    descBtn.click();

    expect(routerSpy.navigate).toHaveBeenCalledWith(['/app/business'], {
      queryParams: { section: 'section-identity', focus: 'field-desc' },
    });

    routerSpy.navigate.mockClear();
    const ctaBtn = fixture.nativeElement.querySelector('.pcc-cta-btn') as HTMLButtonElement;
    ctaBtn.click();

    expect(routerSpy.navigate).toHaveBeenCalledWith(['/app/business'], {
      queryParams: { section: 'section-media', focus: 'field-logo' },
    });
  });

  it('hides card on dashboard when 100% complete, and renders compact completed state when showCompletedState=true', () => {
    const complete = evaluateProfileCompleteness(baseComplete);
    fixture.componentRef.setInput('completeness', complete);
    fixture.componentRef.setInput('showCompletedState', false);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.pcc-card')).toBeNull();
    expect(el.querySelector('.pcc-complete-banner')).toBeNull();

    fixture.componentRef.setInput('showCompletedState', true);
    fixture.detectChanges();
    expect(el.querySelector('.pcc-complete-banner')).toBeTruthy();
    expect(el.querySelector('.pcc-complete-title')?.textContent?.trim()).toBe(
      'Your business profile is complete!'
    );

    i18n.setLang('es');
    fixture.detectChanges();
    expect(el.querySelector('.pcc-complete-title')?.textContent?.trim()).toBe(
      '¡El perfil de tu negocio está completo!'
    );
  });
});
