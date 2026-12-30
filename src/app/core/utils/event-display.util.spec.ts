import { describe, it, expect, vi } from 'vitest';
import {
  getEventCoverImageFileId,
  getEventCoverImageUrl,
  isEventActive,
  isEventPast,
  isEventEnded,
  isEventUpcoming,
  isEventOngoing,
  validateEventForPublish,
  getNormalizedEventStatus,
  getEventStatusBadge,
  formatEventSchedule,
  formatEventTimeWindow,
  calculateSharedEventStats,
  canEditEvent,
} from './event-display.util';
import { VamoEvent } from '../models/event.model';

describe('Event Display Utilities', () => {
  const futureDay = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
  const mockBusinessService = {
    getAssetUrl: vi.fn((fileId: string, transform?: string) => `https://api.vamo-app.com/assets/${fileId}?${transform || ''}`),
    isEventUpcomingOrOngoing: vi.fn((event: any) => {
      const end = event.endDate || event.startDate;
      return end >= '2026-10-07';
    }),
  } as any;

  const mockI18n = {
    t: vi.fn((key: string) => {
      const map: Record<string, string> = {
        'PORTAL.LISTINGS.STATUS_DRAFT': 'Draft',
        'PORTAL.LISTINGS.STATUS_ARCHIVED': 'Archived',
        'PORTAL.LISTINGS.STATUS_ACTIVE': 'Active',
        'PORTAL.LISTINGS.STATUS_PAST': 'Past',
        'PORTAL.LISTINGS.ALL_DAY': 'All Day',
        'PORTAL.LISTINGS.OPEN_END': 'Open End',
        'PORTAL.LISTINGS.DATE_TBA': 'Date TBA',
        'PORTAL.LISTINGS.MODE_RECURRING': 'Weekly Recurring',
        'EVENTS.RECURRING.EVERY': 'Every',
        'EVENTS.RECURRING.DAYS.fri': 'Fri',
        'EVENTS.RECURRING.DAYS.sat': 'Sat',
      };
      return map[key] || key;
    }),
    dateLocale: vi.fn().mockReturnValue('en-US'),
  } as any;

  it('resolves image file ID from string and from { id: string } object', () => {
    const eventWithString: VamoEvent = {
      id: '1',
      name: 'Event 1',
      status: 'published',
      images: [{ directus_files_id: 'file-123' }],
    };
    expect(getEventCoverImageFileId(eventWithString)).toBe('file-123');
    expect(getEventCoverImageUrl(eventWithString, mockBusinessService)).toContain('file-123');

    const eventWithObj: VamoEvent = {
      id: '2',
      name: 'Event 2',
      status: 'published',
      images: [{ directus_files_id: { id: 'file-456' } as any }],
    };
    expect(getEventCoverImageFileId(eventWithObj)).toBe('file-456');
    expect(getEventCoverImageUrl(eventWithObj, mockBusinessService)).toContain('file-456');

    const eventNoImages: VamoEvent = {
      id: '3',
      name: 'Event 3',
      status: 'draft',
      images: [],
    };
    expect(getEventCoverImageFileId(eventNoImages)).toBeNull();
    expect(getEventCoverImageUrl(eventNoImages, mockBusinessService)).toBe('/assets/placeholder.png');
  });

  it('determines event active and past statuses correctly', () => {
    const activeEvent: VamoEvent = {
      id: 'act-1',
      name: 'Active Future Event',
      status: 'published',
      startDate: futureDay,
    };
    expect(isEventActive(activeEvent, mockBusinessService)).toBe(true);
    expect(isEventPast(activeEvent, mockBusinessService)).toBe(false);
    expect(canEditEvent(activeEvent, mockBusinessService)).toBe(true);

    const recurringEvent: VamoEvent = {
      id: 'rec-1',
      name: 'Recurring Event',
      status: 'published',
      mode: 'recurring',
      recurring: { days: ['fri', 'sat'] },
    };
    expect(isEventActive(recurringEvent, mockBusinessService)).toBe(true);
    expect(isEventPast(recurringEvent, mockBusinessService)).toBe(false);

    const pastEvent: VamoEvent = {
      id: 'past-1',
      name: 'Past Expired Event',
      status: 'published',
      mode: 'single',
      startDate: '2026-09-01',
    };
    expect(isEventActive(pastEvent, mockBusinessService)).toBe(false);
    expect(isEventPast(pastEvent, mockBusinessService)).toBe(true);
    expect(canEditEvent(pastEvent, mockBusinessService)).toBe(false);

    const draftEvent: VamoEvent = {
      id: 'draft-1',
      name: 'Draft Event',
      status: 'draft',
    };
    expect(isEventActive(draftEvent, mockBusinessService)).toBe(false);
    expect(isEventPast(draftEvent, mockBusinessService)).toBe(false);
    expect(canEditEvent(draftEvent, mockBusinessService)).toBe(true);
  });

  it('calculates shared stats agreeing between Overview and Listings', () => {
    const events: VamoEvent[] = [
      { id: '1', name: 'Draft 1', status: 'draft' },
      { id: '2', name: 'Draft 2', status: 'draft' },
      { id: '3', name: 'Active 1', status: 'published', startDate: futureDay },
      { id: '4', name: 'Recurring 1', status: 'published', mode: 'recurring' },
      { id: '5', name: 'Past 1', status: 'published', mode: 'single', startDate: '2026-09-01' },
      { id: '6', name: 'Archived 1', status: 'archived' },
    ];

    const stats = calculateSharedEventStats(events, mockBusinessService);
    expect(stats.total).toBe(6);
    expect(stats.draft).toBe(2);
    expect(stats.active).toBe(2);
    expect(stats.past).toBe(2); // 1 past published + 1 archived
    expect(stats.archived).toBe(1);
  });

  it('formats schedule and time window', () => {
    const singleEvent: VamoEvent = {
      id: '1',
      name: 'Single',
      status: 'published',
      startDate: '2026-10-15',
      from: '19:00:00',
      to: '22:00:00',
    };
    expect(formatEventSchedule(singleEvent, mockI18n)).toContain('Oct 15, 2026');
    expect(formatEventTimeWindow(singleEvent, mockI18n)).toBe('19:00 – 22:00');

    const allDayEvent: VamoEvent = {
      id: '2',
      name: 'All Day',
      status: 'published',
      startDate: '2026-10-15',
      allDay: true,
    };
    expect(formatEventTimeWindow(allDayEvent, mockI18n)).toBe('All Day');

    const openEndEvent: VamoEvent = {
      id: '3',
      name: 'Open End',
      status: 'published',
      startDate: '2026-10-15',
      from: '20:00',
      openEnd: true,
    };
    expect(formatEventTimeWindow(openEndEvent, mockI18n)).toBe('20:00 · Open End');
  });

  it('returns appropriate status badges', () => {
    const activeBadge = getEventStatusBadge(
      { id: '1', name: 'Active', status: 'published', startDate: futureDay },
      mockBusinessService,
      mockI18n
    );
    expect(activeBadge.status).toBe('active');
    expect(activeBadge.cssClass).toBe('badge-success');

    const pastBadge = getEventStatusBadge(
      { id: '2', name: 'Past', status: 'published', startDate: '2026-09-01' },
      mockBusinessService,
      mockI18n
    );
    expect(pastBadge.status).toBe('past');
    expect(pastBadge.cssClass).toBe('badge-neutral');
  });

  describe('Schedule Classification with End-Time & DR Timezone', () => {
    // Reference date: 2026-10-07 18:00:00 DR time (UTC-4 -> 22:00:00 UTC)
    const refClock = {
      drTodayStr: '2026-10-07',
      drTimeStr: '18:00:00',
      drNowMs: new Date('2026-10-07T22:00:00.000Z').getTime(),
    };

    it('detects event ending today at 14:00 as ended at 18:00 DR time', () => {
      const endedToday: VamoEvent = {
        id: 'ended-today',
        name: 'Lunch Special',
        status: 'published',
        mode: 'single',
        startDate: '2026-10-07',
        from: '12:00:00',
        to: '14:00:00',
      };
      expect(isEventEnded(endedToday, refClock)).toBe(true);
      expect(isEventOngoing(endedToday, refClock)).toBe(false);
      expect(isEventUpcoming(endedToday, refClock)).toBe(false);
      expect(isEventPast(endedToday, refClock)).toBe(true);
      expect(isEventActive(endedToday, refClock)).toBe(false);
    });

    it('detects event ending today at 20:00 as ongoing at 18:00 DR time', () => {
      const ongoingToday: VamoEvent = {
        id: 'ongoing-today',
        name: 'Evening Concert',
        status: 'published',
        mode: 'single',
        startDate: '2026-10-07',
        from: '17:00:00',
        to: '20:00:00',
      };
      expect(isEventEnded(ongoingToday, refClock)).toBe(false);
      expect(isEventOngoing(ongoingToday, refClock)).toBe(true);
      expect(isEventUpcoming(ongoingToday, refClock)).toBe(false);
      expect(isEventPast(ongoingToday, refClock)).toBe(false);
      expect(isEventActive(ongoingToday, refClock)).toBe(true);
    });

    it('detects upcoming event later tonight at 21:00 as upcoming at 18:00 DR time', () => {
      const upcomingTonight: VamoEvent = {
        id: 'upcoming-tonight',
        name: 'Late DJ Set',
        status: 'published',
        mode: 'single',
        startDate: '2026-10-07',
        from: '21:00:00',
        to: '23:00:00',
      };
      expect(isEventEnded(upcomingTonight, refClock)).toBe(false);
      expect(isEventOngoing(upcomingTonight, refClock)).toBe(false);
      expect(isEventUpcoming(upcomingTonight, refClock)).toBe(true);
      expect(isEventPast(upcomingTonight, refClock)).toBe(false);
      expect(isEventActive(upcomingTonight, refClock)).toBe(true);
    });

    it('handles overnight event (22:00 to 02:00 next day)', () => {
      const overnightEvent: VamoEvent = {
        id: 'overnight-1',
        name: 'Nightclub Party',
        status: 'published',
        mode: 'single',
        startDate: '2026-10-07',
        from: '22:00:00',
        to: '02:00:00', // to < from implies next day end at 2026-10-08 02:00
      };

      // At 18:00 on Oct 7: upcoming
      expect(isEventUpcoming(overnightEvent, refClock)).toBe(true);
      expect(isEventOngoing(overnightEvent, refClock)).toBe(false);
      expect(isEventEnded(overnightEvent, refClock)).toBe(false);

      // At 23:30 on Oct 7: ongoing
      const midNightClock = {
        drTodayStr: '2026-10-07',
        drTimeStr: '23:30:00',
        drNowMs: new Date('2026-10-08T03:30:00.000Z').getTime(),
      };
      expect(isEventOngoing(overnightEvent, midNightClock)).toBe(true);
      expect(isEventEnded(overnightEvent, midNightClock)).toBe(false);

      // At 01:15 on Oct 8: still ongoing (next day before 02:00)
      const nextDayClock = {
        drTodayStr: '2026-10-08',
        drTimeStr: '01:15:00',
        drNowMs: new Date('2026-10-08T05:15:00.000Z').getTime(),
      };
      expect(isEventOngoing(overnightEvent, nextDayClock)).toBe(true);
      expect(isEventEnded(overnightEvent, nextDayClock)).toBe(false);

      // At 03:00 on Oct 8: ended
      const nextDayEndedClock = {
        drTodayStr: '2026-10-08',
        drTimeStr: '03:00:00',
        drNowMs: new Date('2026-10-08T07:00:00.000Z').getTime(),
      };
      expect(isEventEnded(overnightEvent, nextDayEndedClock)).toBe(true);
      expect(isEventOngoing(overnightEvent, nextDayEndedClock)).toBe(false);
    });

    it('keeps all-day event active through 23:59:59 of applicable day', () => {
      const allDayEvent: VamoEvent = {
        id: 'allday-1',
        name: 'Holiday Festival',
        status: 'published',
        mode: 'single',
        startDate: '2026-10-07',
        allDay: true,
      };

      // At 18:00 DR time on Oct 7: ongoing/active
      expect(isEventEnded(allDayEvent, refClock)).toBe(false);
      expect(isEventOngoing(allDayEvent, refClock)).toBe(true);
      expect(isEventActive(allDayEvent, refClock)).toBe(true);

      // At 23:59:50 DR time on Oct 7: still active
      const lateClock = {
        drTodayStr: '2026-10-07',
        drTimeStr: '23:59:50',
        drNowMs: new Date('2026-10-08T03:59:50.000Z').getTime(),
      };
      expect(isEventEnded(allDayEvent, lateClock)).toBe(false);

      // On next day Oct 8 00:00:01: ended
      const nextDayClock = {
        drTodayStr: '2026-10-08',
        drTimeStr: '00:00:01',
        drNowMs: new Date('2026-10-08T04:00:01.000Z').getTime(),
      };
      expect(isEventEnded(allDayEvent, nextDayClock)).toBe(true);
      expect(isEventPast(allDayEvent, nextDayClock)).toBe(true);
    });

    it('keeps open-ended event active through 23:59:59 of start day', () => {
      const openEndEvent: VamoEvent = {
        id: 'openend-1',
        name: 'Art Exhibition Opening',
        status: 'published',
        mode: 'single',
        startDate: '2026-10-07',
        from: '10:00:00',
        openEnd: true,
      };

      // At 18:00 DR time on Oct 7: ongoing/active
      expect(isEventEnded(openEndEvent, refClock)).toBe(false);
      expect(isEventOngoing(openEndEvent, refClock)).toBe(true);

      // Next day Oct 8: ended
      const nextDayClock = {
        drTodayStr: '2026-10-08',
        drTimeStr: '08:00:00',
        drNowMs: new Date('2026-10-08T12:00:00.000Z').getTime(),
      };
      expect(isEventEnded(openEndEvent, nextDayClock)).toBe(true);
    });

    it('considers published recurring event active indefinitely', () => {
      const recurringEvent: VamoEvent = {
        id: 'rec-indefinite',
        name: 'Weekly Salsa',
        status: 'published',
        mode: 'recurring',
        recurring: { days: ['wed', 'sat'] },
      };
      expect(isEventActive(recurringEvent, refClock)).toBe(true);
      expect(isEventPast(recurringEvent, refClock)).toBe(false);
      expect(isEventEnded(recurringEvent, refClock)).toBe(false);
    });

    it('considers archived events past regardless of schedule', () => {
      const archivedFutureEvent: VamoEvent = {
        id: 'arch-future',
        name: 'Cancelled Gala',
        status: 'archived',
        mode: 'single',
        startDate: '2026-12-01',
      };
      expect(isEventPast(archivedFutureEvent, refClock)).toBe(true);
      expect(isEventActive(archivedFutureEvent, refClock)).toBe(false);
      expect(isEventEnded(archivedFutureEvent, refClock)).toBe(true);
    });
  });

  describe('validateEventForPublish', () => {
    beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-07T22:00:00Z')); });
    afterEach(() => { vi.useRealTimers(); });
    const validDraft: Partial<VamoEvent> = {
      address: 'Calle Principal 12',
      areas: [{ areas_id: 'area-lt' }],
      isFree: true,
      name: 'Valid Concert Event',
      category: 'music',
      description: 'A great live music concert featuring local bands.',
      images: [{ id: 1, directus_files_id: 'file-123' }],
      mode: 'single',
      startDate: '2026-11-01',
      from: '19:00:00',
      to: '22:00:00',
    };

    const clock = { todayStr: '2026-10-07', currentTimeStr: '18:00' };

    it.each([
      [{ startDate: '2026-10-07', from: '09:00', to: '20:00' }, 'START_TIME_PAST_ERROR'],
      [{ startDate: '2026-10-06', endDate: '2026-10-09' }, 'START_DATE_PAST_ERROR'],
      [{ from: '22:00', to: '02:00' }, 'END_TIME_BEFORE_START_ERROR'],
      [{ endDate: '2026-10-30' }, 'END_DATE_BEFORE_START_ERROR'],
      [{ to: null, openEnd: false }, 'END_TIME_REQUIRED'],
      [{ address: '   ' }, 'ADDRESS_REQUIRED'],
      [{ areas: [] }, 'AREA_REQUIRED'],
      [{ isFree: false, price: 'abc' }, 'PRICE_INVALID'],
      [{ hasPromotion: true, promoText: '' }, 'PROMO_TEXT_REQUIRED'],
      [{ mode: 'recurring', recurring: { days: ['fri'] }, from: '22:00', to: '02:00' }, 'END_TIME_BEFORE_START_ERROR'],
    ])('rejects invalid quick-publish fields %j', (changes, code) => {
      const result = validateEventForPublish({ ...validDraft, ...changes } as Partial<VamoEvent>, clock);
      expect(result.errorCode).toBe(code);
      expect(result.valid).toBe(false);
    });

    it('permits overnight only with an explicit later end date', () => {
      expect(validateEventForPublish({ ...validDraft, endDate: '2026-11-02', from: '22:00', to: '02:00' }, clock).valid).toBe(true);
    });

    it('permits intentional open end and all-day schedules', () => {
      expect(validateEventForPublish({ ...validDraft, openEnd: true, to: null }, clock).valid).toBe(true);
      expect(validateEventForPublish({ ...validDraft, allDay: true, from: null, to: null }, clock).valid).toBe(true);
    });

    it('retains only the exact start of an already-published ongoing event', () => {
      const original = { ...validDraft, status: 'published', startDate: '2026-10-06', endDate: '2026-10-09' } as Partial<VamoEvent>;
      expect(validateEventForPublish(original, { ...clock, originalEvent: original }).valid).toBe(true);
      expect(validateEventForPublish({ ...original, endDate: '2026-10-07', to: '17:00' }, { ...clock, originalEvent: original }).errorCode).toBe('SCHEDULE_PAST_ERROR');
      expect(validateEventForPublish({ ...original, endDate: '2026-10-07', to: '20:00' }, { ...clock, currentTimeStr: '21:00', originalEvent: original }).errorCode).toBe('SCHEDULE_PAST_ERROR');
      expect(validateEventForPublish({ ...original, from: '08:00' }, { ...clock, originalEvent: original }).errorCode).toBe('START_DATE_PAST_ERROR');
      expect(validateEventForPublish(original, { ...clock, originalEvent: { ...original, status: 'draft' } }).errorCode).toBe('START_DATE_PAST_ERROR');
    });

    it('passes for a complete, valid draft with future schedule', () => {
      const res = validateEventForPublish(validDraft);
      expect(res.valid).toBe(true);
      expect(res.errorCode).toBeNull();
    });

    it('rejects draft without title/name', () => {
      const res = validateEventForPublish({ ...validDraft, name: '' });
      expect(res.valid).toBe(false);
      expect(res.errorCode).toBe('NAME_REQUIRED');
    });

    it('rejects draft without category', () => {
      const res = validateEventForPublish({ ...validDraft, category: '' });
      expect(res.valid).toBe(false);
      expect(res.errorCode).toBe('CATEGORY_REQUIRED');
    });

    it('rejects draft with description under 10 chars', () => {
      const res = validateEventForPublish({ ...validDraft, description: 'Too short' });
      expect(res.valid).toBe(false);
      expect(res.errorCode).toBe('DESC_MIN');
    });

    it('rejects draft with empty images array', () => {
      const res = validateEventForPublish({ ...validDraft, images: [] });
      expect(res.valid).toBe(false);
      expect(res.errorCode).toBe('PHOTO_REQUIRED');
    });

    it('rejects single event with past end schedule', () => {
      const res = validateEventForPublish(
        {
          ...validDraft,
          startDate: '2026-10-07',
          from: '10:00:00',
          to: '14:00:00',
        },
        {
          drTodayStr: '2026-10-07',
          drTimeStr: '18:00:00',
          drNowMs: new Date('2026-10-07T22:00:00.000Z').getTime(),
        }
      );
      expect(res.valid).toBe(false);
      expect(res.errorCode).toBe('START_TIME_PAST_ERROR');
    });

    it('rejects recurring event without weekdays', () => {
      const res = validateEventForPublish({
        ...validDraft,
        mode: 'recurring',
        recurring: { days: [] },
      });
      expect(res.valid).toBe(false);
      expect(res.errorCode).toBe('WEEKDAYS_REQUIRED');
    });
  });
});
