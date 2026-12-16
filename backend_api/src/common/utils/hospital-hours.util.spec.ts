import { describe, it, expect } from 'vitest';
import {
  computeHospitalOpenStatus,
  haversineDistanceKm,
  WeeklyWorkingHours,
} from './hospital-hours.util';

const STANDARD_HOURS: WeeklyWorkingHours = {
  mon: { open: '08:00', close: '18:00' },
  tue: { open: '08:00', close: '18:00' },
  wed: { open: '08:00', close: '18:00' },
  thu: { open: '08:00', close: '18:00' },
  fri: { open: '08:00', close: '18:00' },
  sat: { open: '09:00', close: '14:00' },
  sun: { closed: true },
};

describe('hospital-hours.util (Unit)', () => {
  it('returns OPEN during Tashkent working hours (10:00 UZT = 05:00 UTC)', () => {
    // 2026-12-14 is Monday
    const status = computeHospitalOpenStatus(
      { is24Hours: false, workingHours: STANDARD_HOURS },
      [],
      new Date('2026-12-14T05:00:00.000Z'),
    );
    expect(status.isOpenNow).toBe(true);
    expect(status.statusType).toBe('OPEN');
    expect(status.statusLabelUz).toBe('Hozir ochiq, 18:00 gacha');
    expect(status.closesAt).toBe('18:00');
  });

  it('returns CLOSING_SOON when < 60 minutes remain (17:15 UZT = 12:15 UTC)', () => {
    const status = computeHospitalOpenStatus(
      { is24Hours: false, workingHours: STANDARD_HOURS },
      [],
      new Date('2026-12-14T12:15:00.000Z'),
    );
    expect(status.isOpenNow).toBe(true);
    expect(status.statusType).toBe('CLOSING_SOON');
    expect(status.statusLabelUz).toContain('Tez orada yopiladi');
  });

  it('returns CLOSED after hours with tomorrow opening time (19:00 UZT = 14:00 UTC)', () => {
    const status = computeHospitalOpenStatus(
      { is24Hours: false, workingHours: STANDARD_HOURS },
      [],
      new Date('2026-12-14T14:00:00.000Z'),
    );
    expect(status.isOpenNow).toBe(false);
    expect(status.statusType).toBe('CLOSED');
    expect(status.statusLabelUz).toBe('Yopiq, ertaga 08:00 da ochiladi');
    expect(status.opensAt).toBe('08:00');
  });

  it('supports 24/7 clinics and lets holiday exception override 24/7', () => {
    const open24 = computeHospitalOpenStatus(
      { is24Hours: true },
      [],
      new Date('2026-12-14T22:00:00.000Z'),
    );
    expect(open24.isOpenNow).toBe(true);
    expect(open24.statusType).toBe('OPEN_24_7');
    expect(open24.statusLabelUz).toBe('24 soat ochiq');

    // Istisno (bayram) kuni ustunlik qiladi: 2026-12-14 05:00 UTC = 10:00 UZT
    const holidayClosed = computeHospitalOpenStatus(
      { is24Hours: true },
      [{ exceptionDate: '2026-12-14', isClosed: true }],
      new Date('2026-12-14T05:00:00.000Z'),
    );
    expect(holidayClosed.isOpenNow).toBe(false);
    expect(holidayClosed.statusType).toBe('CLOSED');
  });

  it('correctly handles overnight shift crossing midnight (20:00 - 06:00 UZT)', () => {
    const nightHours: WeeklyWorkingHours = {
      mon: { open: '20:00', close: '06:00' },
      tue: { open: '20:00', close: '06:00' },
    };
    // Monday 22:30 UZT = 17:30 UTC
    const beforeMidnight = computeHospitalOpenStatus(
      { is24Hours: false, workingHours: nightHours },
      [],
      new Date('2026-12-14T17:30:00.000Z'),
    );
    expect(beforeMidnight.isOpenNow).toBe(true);
    expect(beforeMidnight.closesAt).toBe('06:00');

    // Tuesday 03:00 UZT = Monday 22:00 UTC (still inside Monday overnight shift!)
    const afterMidnight = computeHospitalOpenStatus(
      { is24Hours: false, workingHours: nightHours },
      [],
      new Date('2026-12-14T22:00:00.000Z'),
    );
    expect(afterMidnight.isOpenNow).toBe(true);
    expect(afterMidnight.statusType).toBe('OPEN');
    expect(afterMidnight.closesAt).toBe('06:00');

    // Tuesday 05:30 UZT = Tuesday 00:30 UTC -> CLOSING_SOON (<60 min left)
    const closingSoon = computeHospitalOpenStatus(
      { is24Hours: false, workingHours: nightHours },
      [],
      new Date('2026-12-15T00:30:00.000Z'),
    );
    expect(closingSoon.isOpenNow).toBe(true);
    expect(closingSoon.statusType).toBe('CLOSING_SOON');
  });

  it('computes Haversine distance accurately in km (Urganch -> Xiva ~30 km)', () => {
    const dist = haversineDistanceKm(41.5534, 60.6317, 41.3783, 60.3639);
    expect(dist).toBeGreaterThan(25);
    expect(dist).toBeLessThan(35);
  });
});

