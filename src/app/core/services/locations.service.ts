import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { Subject, Subscription } from 'rxjs';
import { runtimeConfig } from '../config/runtime-config';
import { AuthService } from './auth.service';
import { I18nService } from '../i18n/i18n.service';
import { BusinessLocation } from '../models/business-location.model';
import { VamoUser } from '../models/user.model';

export const ACTIVE_LOCATION_SYNC_KEY = 'vamo_active_location_sync';

export interface LocationChangeEvent {
  previousId: string | null;
  currentId: string | null;
  source: 'local' | 'remote_tab' | 'created' | 'session';
}

export interface UnsavedLocationSwitchGuard {
  /** Return true when switching away would risk losing unsaved edits or switching mid-draft. */
  hasUnsavedWork: () => boolean;
  /** Optional custom confirmation handler; return true to allow switch, false to abort. */
  confirmSwitch?: (targetLocation: BusinessLocation) => Promise<boolean> | boolean;
}

@Injectable({
  providedIn: 'root',
})
export class LocationsService implements OnDestroy {
  private readonly authService = inject(AuthService);
  private readonly i18n = inject(I18nService);

  readonly locations = signal<BusinessLocation[]>([]);
  readonly loaded = signal<boolean>(false);
  readonly loading = signal<boolean>(false);
  readonly switching = signal<boolean>(false);
  readonly lastError = signal<string | null>(null);
  readonly activeProviderId = signal<string | null>(null);
  /** True when the active provider_link was absent from provider_members (e.g. admin or Studio-linked account). */
  readonly activeMissingFromMembers = signal<boolean>(false);

  readonly activeLocation = computed<BusinessLocation | null>(() => {
    const activeId = this.activeProviderId();
    if (!activeId) return null;
    return this.locations().find((l) => l.id === activeId) ?? null;
  });

  readonly locationCount = computed<number>(() => {
    const count = this.locations().length;
    if (count > 0) return count;
    return this.activeProviderId() ? 1 : 0;
  });

  readonly hasMultipleLocations = computed<boolean>(() => this.locations().length > 1);

  readonly isManagerOfActive = computed<boolean>(() => this.activeLocation()?.role === 'manager');

  /**
   * Matches Isla-Labs-DR/vamo-app: only owners add locations (managers cannot publish or add),
   * and only when the multi-location list loaded successfully so the user can always switch back.
   * Also supports active owners whose provider_link is authoritative even if provider_members
   * has not yet backfilled their initial row (e.g. Directus Admin or Studio-linked staging testers).
   */
  readonly canAddLocation = computed<boolean>(() => {
    if (!this.loaded()) return false;
    const active = this.activeLocation();
    if (active) {
      return active.role === 'owner';
    }
    return Boolean(this.activeProviderId());
  });

  /** Matches existing restriction: managers cannot publish posts. */
  readonly canPublish = computed<boolean>(() => !this.isManagerOfActive());

  private readonly locationChangedSubject = new Subject<LocationChangeEvent>();
  readonly locationChanged$ = this.locationChangedSubject.asObservable();

  private userSub?: Subscription;
  private lastUserId: string | null = null;
  private inFlightLoad: Promise<BusinessLocation[]> | null = null;
  private suppressSessionEmitForId: string | null = null;
  private activeSwitchGuard: UnsavedLocationSwitchGuard | null = null;
  private pendingSwitchTarget = signal<BusinessLocation | null>(null);
  readonly pendingSwitchConfirm = this.pendingSwitchTarget.asReadonly();
  private pendingSwitchResolve: ((proceed: boolean) => void) | null = null;

  private readonly onStorageEvent = (event: StorageEvent) => {
    if (event.key !== ACTIVE_LOCATION_SYNC_KEY || !event.newValue) return;
    try {
      const parsed = JSON.parse(event.newValue) as { providerId?: string; userId?: string };
      const currentUserId = this.authService.currentUser?.id ?? null;
      if (parsed.userId && currentUserId && parsed.userId !== currentUserId) return;
      if (parsed.providerId && parsed.providerId !== this.activeProviderId()) {
        void this.syncFromRemoteTab(parsed.providerId);
      }
    } catch {
      // Ignore malformed storage payload
    }
  };

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', this.onStorageEvent);
    }

    if (this.authService?.user$ && typeof this.authService.user$.subscribe === 'function') {
      this.userSub = this.authService.user$.subscribe((user) => {
        this.handleUserChange(user);
      });
    } else if (this.authService?.currentUser) {
      this.handleUserChange(this.authService.currentUser);
    }
  }

  ngOnDestroy(): void {
    this.userSub?.unsubscribe();
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', this.onStorageEvent);
    }
    this.resolvePendingConfirm(false);
  }

  registerSwitchGuard(guard: UnsavedLocationSwitchGuard | null): void {
    this.activeSwitchGuard = guard;
  }

  unregisterSwitchGuard(guard: UnsavedLocationSwitchGuard): void {
    if (this.activeSwitchGuard === guard) {
      this.activeSwitchGuard = null;
    }
  }

  confirmPendingSwitch(proceed: boolean): void {
    this.resolvePendingConfirm(proceed);
  }

  private resolvePendingConfirm(proceed: boolean): void {
    const resolver = this.pendingSwitchResolve;
    this.pendingSwitchResolve = null;
    this.pendingSwitchTarget.set(null);
    if (resolver) resolver(proceed);
  }

  private handleUserChange(user: VamoUser | null | undefined): void {
    if (user === undefined) return;
    const prevProviderId = this.activeProviderId();
    const nextProviderId = user?.provider_link?.id ?? null;
    const nextUserId = user?.id ?? null;

    if (!user || !nextUserId) {
      this.lastUserId = null;
      this.activeProviderId.set(null);
      this.locations.set([]);
      this.loaded.set(false);
      this.lastError.set(null);
      return;
    }

    const userChanged = this.lastUserId !== nextUserId;
    this.lastUserId = nextUserId;
    this.activeProviderId.set(nextProviderId);

    if (userChanged || (!this.loaded() && !this.loading())) {
      void this.load();
    }

    if (prevProviderId && nextProviderId && prevProviderId !== nextProviderId) {
      if (this.suppressSessionEmitForId === nextProviderId) {
        this.suppressSessionEmitForId = null;
      } else {
        this.locationChangedSubject.next({
          previousId: prevProviderId,
          currentId: nextProviderId,
          source: 'session',
        });
      }
    }
  }

  /** Ensures locations have been fetched at least once before role/quota checks run. */
  async ensureLoaded(): Promise<BusinessLocation[]> {
    if (this.loaded()) return this.locations();
    if (this.inFlightLoad) return this.inFlightLoad;
    return this.load();
  }

  /**
   * Calls Directus Flow "Provider - List Locations" (a10c0001-0000-4000-8000-000000000000).
   * Returns [] and keeps loaded=false on failure so add-location stays safely disabled.
   */
  async load(): Promise<BusinessLocation[]> {
    if (this.inFlightLoad) return this.inFlightLoad;
    const run = this.executeLoad();
    this.inFlightLoad = run;
    try {
      return await run;
    } finally {
      if (this.inFlightLoad === run) {
        this.inFlightLoad = null;
      }
    }
  }

  private async executeLoad(): Promise<BusinessLocation[]> {
    const flowId = runtimeConfig.providerListLocationsFlow;
    if (!flowId) {
      this.locations.set([]);
      this.loaded.set(false);
      this.activeMissingFromMembers.set(false);
      return [];
    }

    this.loading.set(true);
    this.lastError.set(null);
    try {
      const rawBody = await this.callFlow(flowId, {});
      const body = rawBody?.data && Array.isArray(rawBody.data.locations) ? rawBody.data : rawBody;
      if (!body || !Array.isArray(body.locations)) {
        this.locations.set([]);
        this.loaded.set(false);
        this.activeMissingFromMembers.set(false);
        return [];
      }
      const list: BusinessLocation[] = body.locations
        .filter((l: any) => l && typeof l.id === 'string' && l.id.trim().length > 0)
        .map((l: any) => ({
          id: String(l.id),
          name: String(l.name || ''),
          logo: typeof l.logo === 'string' ? l.logo : (l.logo?.id ?? null),
          city: typeof l.city === 'string' ? l.city : null,
          status: typeof l.status === 'string' ? l.status : null,
          role: l.role === 'manager' ? 'manager' : 'owner',
        }));

      const resolvedActiveId =
        typeof body.active === 'string' && body.active
          ? body.active
          : (this.authService.currentUser?.provider_link?.id ?? null);

      let missingFromMembers = false;
      const activeProviderObj = this.authService.currentUser?.provider_link;
      if (resolvedActiveId && activeProviderObj && activeProviderObj.id === resolvedActiveId && !list.some((l) => l.id === resolvedActiveId)) {
        missingFromMembers = true;
        const logoId =
          typeof activeProviderObj.logo === 'object'
            ? (activeProviderObj.logo as any)?.id ?? null
            : activeProviderObj.logo ?? null;
        list.unshift({
          id: activeProviderObj.id,
          name: String(activeProviderObj.name || ''),
          logo: logoId,
          city: activeProviderObj.city ?? null,
          status: activeProviderObj.status ?? null,
          role: 'owner',
        });
      }

      this.activeMissingFromMembers.set(missingFromMembers);
      this.locations.set(list);
      this.loaded.set(true);
      if (resolvedActiveId) {
        this.activeProviderId.set(resolvedActiveId);
      }
      return list;
    } catch {
      this.locations.set([]);
      this.loaded.set(false);
      this.activeMissingFromMembers.set(false);
      return [];
    } finally {
      this.loading.set(false);
    }
  }

  /**
   * Requests switching the active location, honoring any registered unsaved-work guard
   * unless `skipGuard` is true (e.g., when switching explicitly inside the editor's "Post for" picker).
   */
  async requestSwitch(
    locationOrId: BusinessLocation | string,
    opts: { skipGuard?: boolean } = {},
  ): Promise<boolean> {
    if (this.switching()) return false;
    const targetId = typeof locationOrId === 'string' ? locationOrId : locationOrId.id;
    if (!targetId) return false;

    const currentId = this.authService.currentUser?.provider_link?.id ?? this.activeProviderId();
    if (targetId === currentId) return true;

    const targetLoc =
      typeof locationOrId === 'string'
        ? this.locations().find((l) => l.id === targetId) ?? {
            id: targetId,
            name: '',
            logo: null,
            city: null,
            status: null,
            role: 'owner' as const,
          }
        : locationOrId;

    if (!opts.skipGuard && this.activeSwitchGuard?.hasUnsavedWork()) {
      let allowed = false;
      if (this.activeSwitchGuard.confirmSwitch) {
        allowed = await this.activeSwitchGuard.confirmSwitch(targetLoc);
      } else {
        allowed = await this.askUserConfirmation(targetLoc);
      }
      if (!allowed) return false;
    }

    return this.switchTo(targetId);
  }

  private askUserConfirmation(target: BusinessLocation): Promise<boolean> {
    this.resolvePendingConfirm(false);
    this.pendingSwitchTarget.set(target);
    return new Promise<boolean>((resolve) => {
      this.pendingSwitchResolve = resolve;
    });
  }

  /**
   * Calls Directus Flow "Provider - Switch Location" (a10c0002-0000-4000-8000-000000000000),
   * reloads directus_users.provider_link, and verifies it matches before completing.
   */
  async switchTo(providerId: string): Promise<boolean> {
    const flowId = runtimeConfig.providerSwitchLocationFlow;
    if (!flowId || !providerId) {
      throw new Error('Location switch flow is not configured.');
    }
    if (this.switching()) return false;

    const previousId = this.authService.currentUser?.provider_link?.id ?? this.activeProviderId();
    if (previousId === providerId) return true;

    this.switching.set(true);
    this.lastError.set(null);
    try {
      const body = await this.callFlow(flowId, { providerId });
      if (body?.ok !== true) {
        const code = body?.code || 'SWITCH_FAILED';
        const err = new Error(body?.message || code);
        (err as any).code = code;
        (err as any).status = body?.status ?? 403;
        throw err;
      }

      this.suppressSessionEmitForId = providerId;
      let reloaded: VamoUser | null = null;
      try {
        reloaded = await this.authService.reloadCurrentUser();
      } finally {
        this.suppressSessionEmitForId = null;
      }
      const confirmedId = reloaded?.provider_link?.id ?? null;
      if (confirmedId !== providerId) {
        throw new Error('ACTIVE_LOCATION_MISMATCH');
      }

      this.activeProviderId.set(confirmedId);
      this.broadcastLocationSync(confirmedId, reloaded?.id ?? null);
      this.locationChangedSubject.next({
        previousId,
        currentId: confirmedId,
        source: 'local',
      });
      void this.load();
      return true;
    } catch (err: any) {
      this.lastError.set(err?.code || err?.message || 'SWITCH_FAILED');
      throw err;
    } finally {
      this.switching.set(false);
    }
  }

  /**
   * Creates a new business location via Directus `providers` collection (which triggers
   * "Provider -> Link to Creator" + "Sync Provider Tier" server-side, WITHOUT triggering
   * a second subscription checkout) and verifies the newly created provider becomes
   * `directus_users.provider_link` before returning.
   */
  async createLocationAndVerifyActive(
    payload: Record<string, any>,
  ): Promise<{ providerId: string; user: VamoUser }> {
    const previousId = this.authService.currentUser?.provider_link?.id ?? this.activeProviderId();
    const cleanPayload: Record<string, any> = {
      ...payload,
      source_lang: this.i18n.lang(),
    };
    delete cleanPayload['translations'];
    delete cleanPayload['translation_status'];

    const { user, createdProviderId } = await this.authService.createProviderAndLinkDetailed(cleanPayload);

    let confirmedUser = user;
    let activeId = confirmedUser?.provider_link?.id ?? null;

    if (createdProviderId && activeId !== createdProviderId) {
      // Fallback: explicitly invoke Switch Location if Link to Creator had not switched provider_link yet
      try {
        await this.switchTo(createdProviderId);
        confirmedUser = this.authService.currentUser ?? confirmedUser;
        activeId = confirmedUser?.provider_link?.id ?? null;
      } catch {
        // Handled by verification check below
      }
    }

    if (!activeId || (createdProviderId && activeId !== createdProviderId)) {
      throw new Error('NEW_LOCATION_NOT_ACTIVE');
    }

    this.activeProviderId.set(activeId);
    await this.load();
    this.broadcastLocationSync(activeId, confirmedUser?.id ?? null);
    this.locationChangedSubject.next({
      previousId,
      currentId: activeId,
      source: 'created',
    });

    return { providerId: activeId, user: confirmedUser };
  }

  /** Checks case-insensitively whether a location name is already used by this login. */
  isDuplicateLocationName(name: string): boolean {
    const normalized = (name || '').trim().toLowerCase();
    if (!normalized) return false;
    return this.locations().some((l) => (l.name || '').trim().toLowerCase() === normalized);
  }

  private async syncFromRemoteTab(expectedProviderId: string): Promise<void> {
    const previousId = this.activeProviderId();
    try {
      this.suppressSessionEmitForId = expectedProviderId;
      let reloaded: VamoUser | null = null;
      try {
        reloaded = await this.authService.reloadCurrentUser();
      } finally {
        this.suppressSessionEmitForId = null;
      }
      const confirmedId = reloaded?.provider_link?.id ?? null;
      this.activeProviderId.set(confirmedId);
      await this.load();
      if (confirmedId && confirmedId !== previousId) {
        this.locationChangedSubject.next({
          previousId,
          currentId: confirmedId,
          source: 'remote_tab',
        });
      } else if (expectedProviderId && expectedProviderId !== previousId && confirmedId) {
        this.locationChangedSubject.next({
          previousId,
          currentId: confirmedId,
          source: 'remote_tab',
        });
      }
    } catch {
      // Keep current session state on transient network error
    }
  }

  private broadcastLocationSync(providerId: string, userId: string | null): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(
        ACTIVE_LOCATION_SYNC_KEY,
        JSON.stringify({ providerId, userId, ts: Date.now() }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  private async callFlow(flowId: string, payload: Record<string, unknown>): Promise<any> {
    return this.authService.safeRequest(async () => {
      const token = await this.authService.getToken();
      if (!token) throw new Error('Not authenticated');
      const response = await fetch(`${runtimeConfig.directusUrl}/flows/trigger/${flowId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const err: any = new Error(`Location flow failed (${response.status})`);
        err.status = response.status;
        throw err;
      }
      const text = await response.text();
      if (!text) return null;
      try {
        return JSON.parse(text);
      } catch {
        return null;
      }
    });
  }
}
