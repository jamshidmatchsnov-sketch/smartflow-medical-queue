export interface DayWorkingHours {
  open?: string; // "HH:mm"
  close?: string; // "HH:mm"
  closed?: boolean;
}

export type WeeklyWorkingHours = Record<string, DayWorkingHours | undefined>;

export interface HospitalExceptionRule {
  exceptionDate: string; // "YYYY-MM-DD"
  isClosed: boolean;
  openTime?: string | null; // "HH:mm" or "HH:mm:ss"
  closeTime?: string | null;
}

export type OpenStatusType = 'OPEN_24_7' | 'OPEN' | 'CLOSING_SOON' | 'CLOSED';

export interface HospitalOpenStatus {
  isOpenNow: boolean;
  statusType: OpenStatusType;
  statusLabelUz: string;
  statusLabelRu: string;
  closesAt: string | null; // "HH:mm"
  opensAt: string | null; // "HH:mm"
}

const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

function toTashkentShifted(utcDate: Date): Date {
  return new Date(utcDate.getTime() + TASHKENT_OFFSET_MS);
}

function formatDateYmd(shiftedDate: Date): string {
  const y = shiftedDate.getUTCFullYear();
  const m = String(shiftedDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shiftedDate.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeTime(timeStr?: string | null): string | null {
  if (!timeStr) return null;
  const match = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function getScheduleForDay(
  shiftedDay: Date,
  is24Hours: boolean,
  workingHours: WeeklyWorkingHours | null | undefined,
  exceptionsMap: Map<string, HospitalExceptionRule>,
): { is24: boolean; closed: boolean; open: string | null; close: string | null } {
  const ymd = formatDateYmd(shiftedDay);
  const exc = exceptionsMap.get(ymd);
  if (exc) {
    if (exc.isClosed) {
      return { is24: false, closed: true, open: null, close: null };
    }
    const open = normalizeTime(exc.openTime);
    const close = normalizeTime(exc.closeTime);
    if (open && close) {
      return { is24: false, closed: false, open, close };
    }
  }

  if (is24Hours) {
    return { is24: true, closed: false, open: '00:00', close: '23:59' };
  }

  const dayKey = DAY_KEYS[shiftedDay.getUTCDay()];
  const dayRule = workingHours?.[dayKey];
  if (!dayRule || dayRule.closed) {
    return { is24: false, closed: true, open: null, close: null };
  }
  const open = normalizeTime(dayRule.open);
  const close = normalizeTime(dayRule.close);
  if (!open || !close) {
    return { is24: false, closed: true, open: null, close: null };
  }
  if (open === '00:00' && (close === '23:59' || close === '00:00')) {
    return { is24: true, closed: false, open: '00:00', close: '23:59' };
  }
  return { is24: false, closed: false, open, close };
}

export function computeHospitalOpenStatus(
  hospital: {
    is24Hours?: boolean;
    workingHours?: WeeklyWorkingHours | null;
  },
  exceptions: HospitalExceptionRule[] = [],
  nowUtc: Date = new Date(),
): HospitalOpenStatus {
  const exceptionsMap = new Map<string, HospitalExceptionRule>();
  for (const e of exceptions) {
    if (e.exceptionDate) {
      exceptionsMap.set(String(e.exceptionDate).slice(0, 10), e);
    }
  }

  const nowTashkent = toTashkentShifted(nowUtc);
  const nowMinutes = nowTashkent.getUTCHours() * 60 + nowTashkent.getUTCMinutes();

  const todayDate = new Date(
    Date.UTC(
      nowTashkent.getUTCFullYear(),
      nowTashkent.getUTCMonth(),
      nowTashkent.getUTCDate(),
    ),
  );
  const yesterdayDate = new Date(todayDate.getTime() - 24 * 60 * 60 * 1000);

  const is24 = Boolean(hospital.is24Hours);
  const todaySched = getScheduleForDay(todayDate, is24, hospital.workingHours, exceptionsMap);
  const yesterdaySched = getScheduleForDay(yesterdayDate, is24, hospital.workingHours, exceptionsMap);

  // 1. Bugun istisnosiz 24 soatlik rejim
  if (todaySched.is24 && !todaySched.closed) {
    return {
      isOpenNow: true,
      statusType: 'OPEN_24_7',
      statusLabelUz: '24 soat ochiq',
      statusLabelRu: 'Открыто 24 часа',
      closesAt: null,
      opensAt: null,
    };
  }

  // 2. Kechagi yarim tundan o'tadigan smena (masalan 20:00 - 08:00) hali davom etyaptimi?
  if (!yesterdaySched.closed && yesterdaySched.open && yesterdaySched.close) {
    const yOpen = parseMinutes(yesterdaySched.open);
    const yClose = parseMinutes(yesterdaySched.close);
    if (yClose < yOpen && nowMinutes < yClose) {
      const remaining = yClose - nowMinutes;
      if (remaining < 60) {
        return {
          isOpenNow: true,
          statusType: 'CLOSING_SOON',
          statusLabelUz: `Tez orada yopiladi, ${yesterdaySched.close} gacha`,
          statusLabelRu: `Скоро закроется, до ${yesterdaySched.close}`,
          closesAt: yesterdaySched.close,
          opensAt: null,
        };
      }
      return {
        isOpenNow: true,
        statusType: 'OPEN',
        statusLabelUz: `Hozir ochiq, ${yesterdaySched.close} gacha`,
        statusLabelRu: `Открыто, до ${yesterdaySched.close}`,
        closesAt: yesterdaySched.close,
        opensAt: null,
      };
    }
  }

  // 3. Bugungi ish vaqti tekshiruvi (oddiy va yarim tundan o'tadigan)
  if (!todaySched.closed && todaySched.open && todaySched.close) {
    const openMin = parseMinutes(todaySched.open);
    const closeMin = parseMinutes(todaySched.close);

    if (closeMin > openMin) {
      // Oddiy kunduzgi smena
      if (nowMinutes >= openMin && nowMinutes < closeMin) {
        const remaining = closeMin - nowMinutes;
        if (remaining < 60) {
          return {
            isOpenNow: true,
            statusType: 'CLOSING_SOON',
            statusLabelUz: `Tez orada yopiladi, ${todaySched.close} gacha`,
            statusLabelRu: `Скоро закроется, до ${todaySched.close}`,
            closesAt: todaySched.close,
            opensAt: null,
          };
        }
        return {
          isOpenNow: true,
          statusType: 'OPEN',
          statusLabelUz: `Hozir ochiq, ${todaySched.close} gacha`,
          statusLabelRu: `Открыто, до ${todaySched.close}`,
          closesAt: todaySched.close,
          opensAt: null,
        };
      }
    } else if (closeMin < openMin) {
      // Yarim tundan o'tadigan smena (masalan 20:00 - 06:00)
      if (nowMinutes >= openMin) {
        const remaining = 24 * 60 - nowMinutes + closeMin;
        if (remaining < 60) {
          return {
            isOpenNow: true,
            statusType: 'CLOSING_SOON',
            statusLabelUz: `Tez orada yopiladi, ${todaySched.close} gacha`,
            statusLabelRu: `Скоро закроется, до ${todaySched.close}`,
            closesAt: todaySched.close,
            opensAt: null,
          };
        }
        return {
          isOpenNow: true,
          statusType: 'OPEN',
          statusLabelUz: `Hozir ochiq, ${todaySched.close} gacha`,
          statusLabelRu: `Открыто, до ${todaySched.close}`,
          closesAt: todaySched.close,
          opensAt: null,
        };
      }
    }

    // Bugun hali ochilmagan bo'lsa (hozir < openMin)
    if (nowMinutes < openMin) {
      return {
        isOpenNow: false,
        statusType: 'CLOSED',
        statusLabelUz: `Yopiq, bugun ${todaySched.open} da ochiladi`,
        statusLabelRu: `Закрыто, откроется сегодня в ${todaySched.open}`,
        closesAt: null,
        opensAt: todaySched.open,
      };
    }
  }

  // 4. Keyingi 7 kun ichida qachon ochilishini topish
  for (let offset = 1; offset <= 7; offset++) {
    const nextDay = new Date(todayDate.getTime() + offset * 24 * 60 * 60 * 1000);
    const nextSched = getScheduleForDay(nextDay, is24, hospital.workingHours, exceptionsMap);
    if (!nextSched.closed && nextSched.open) {
      if (offset === 1) {
        return {
          isOpenNow: false,
          statusType: 'CLOSED',
          statusLabelUz: `Yopiq, ertaga ${nextSched.open} da ochiladi`,
          statusLabelRu: `Закрыто, откроется завтра в ${nextSched.open}`,
          closesAt: null,
          opensAt: nextSched.open,
        };
      }
      return {
        isOpenNow: false,
        statusType: 'CLOSED',
        statusLabelUz: `Yopiq, ${nextSched.open} da ochiladi`,
        statusLabelRu: `Закрыто, откроется в ${nextSched.open}`,
        closesAt: null,
        opensAt: nextSched.open,
      };
    }
  }

  return {
    isOpenNow: false,
    statusType: 'CLOSED',
    statusLabelUz: 'Hozir yopiq',
    statusLabelRu: 'Сейчас закрыто',
    closesAt: null,
    opensAt: null,
  };
}

/**
 * Haversine formulasi bo'yicha ikki nuqta orasidagi to'g'ri chiziq masofasi (km, 1 o'nlik).
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371; // Yer radiusi (km)
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

/**
 * Katta klinika ro'yxatlarida avval tezkor bounding box filtri hisoblash.
 */
export function getBoundingBox(lat: number, lng: number, radiusKm: number) {
  const latDelta = radiusKm / 111.32;
  const cosLat = Math.max(0.01, Math.cos((lat * Math.PI) / 180));
  const lngDelta = radiusKm / (111.32 * cosLat);
  return {
    minLat: Math.max(-90, lat - latDelta),
    maxLat: Math.min(90, lat + latDelta),
    minLng: Math.max(-180, lng - lngDelta),
    maxLng: Math.min(180, lng + lngDelta),
  };
}

