(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.TaskLinerDate = api;
})(typeof window === 'undefined' ? null : window, function () {
  'use strict';

  function parts(value) {
    const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return match ? match.slice(1).map(Number) : null;
  }

  function utcDate(year, month, day) {
    const date = new Date(0);
    date.setUTCHours(12, 0, 0, 0);
    date.setUTCFullYear(year, month - 1, day);
    return date;
  }

  function isValidDate(value) {
    const valueParts = parts(value);
    if (!valueParts) return false;
    const [year, month, day] = valueParts;
    const date = utcDate(year, month, day);
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  }

  function shiftDate(value, delta) {
    if (!isValidDate(value) || !Number.isInteger(delta)) throw new RangeError('Invalid calendar date or day offset');
    const [year, month, day] = parts(value);
    const date = utcDate(year, month, day);
    date.setUTCDate(date.getUTCDate() + delta);
    const pad = number => String(number).padStart(2, '0');
    return `${String(date.getUTCFullYear()).padStart(4, '0')}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  }

  const TOKYO_OFFSET_MINUTES = 9 * 60;
  const TOKYO_TIME_ZONE = 'Asia/Tokyo';
  const tokyoFormatter = new Intl.DateTimeFormat('en-US-u-ca-gregory-nu-latn', {
    timeZone: TOKYO_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });

  function tokyoParts(instant) {
    if (!(instant instanceof Date) || !Number.isFinite(instant.getTime())) return null;
    const values = Object.fromEntries(tokyoFormatter.formatToParts(instant).map(part => [part.type, part.value]));
    return {year: Number(values.year), month: Number(values.month), day: Number(values.day),
      hour: Number(values.hour), minute: Number(values.minute), second: Number(values.second)};
  }

  function clockString(instant = new Date(), includeSeconds = false) {
    const value = tokyoParts(instant);
    if (!value) throw new RangeError('Invalid instant');
    return `${pad(value.hour)}:${pad(value.minute)}${includeSeconds ? ':' + pad(value.second) : ''}`;
  }

  function operationalDayKey(instant = new Date(), cutoffHour = 4) {
    const value = tokyoParts(instant);
    if (!value || !Number.isInteger(cutoffHour) || cutoffHour < 0 || cutoffHour > 23) {
      throw new RangeError('Invalid instant or operational-day boundary');
    }
    const day = utcDate(value.year, value.month, value.day);
    if (value.hour < cutoffHour) day.setUTCDate(day.getUTCDate() - 1);
    return `${String(day.getUTCFullYear()).padStart(4, '0')}-${pad(day.getUTCMonth() + 1)}-${pad(day.getUTCDate())}`;
  }

  function elapsedMinutesFromOperationalDay(startTime, operationalDate, endInstant = new Date(), cutoffHour = 4) {
    const match = String(startTime || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!match || !isValidDate(operationalDate) || !(endInstant instanceof Date) || !Number.isFinite(endInstant.getTime()) ||
        !Number.isInteger(cutoffHour) || cutoffHour < 0 || cutoffHour > 23) return 0;
    const hour = Number(match[1]), minute = Number(match[2]);
    if (hour > 23 || minute > 59) return 0;
    const [year, month, day] = parts(operationalDate);
    const startDay = utcDate(year, month, day);
    if (hour < cutoffHour) startDay.setUTCDate(startDay.getUTCDate() + 1);
    const startMs = Date.UTC(startDay.getUTCFullYear(), startDay.getUTCMonth(), startDay.getUTCDate(), hour, minute) -
      TOKYO_OFFSET_MINUTES * 60_000;
    return Math.max(0, Math.floor((endInstant.getTime() - startMs) / 60_000));
  }

  function createNavigationQueue(getCurrentDate, sendRequest) {
    let queuedTarget = null;
    let inFlightTarget = null;

    function dispatch() {
      if (inFlightTarget || !queuedTarget) return;
      const target = queuedTarget;
      queuedTarget = null;
      inFlightTarget = target;
      try {
        if (sendRequest(target) === false) {
          inFlightTarget = null;
          queuedTarget = null;
        }
      } catch (error) {
        inFlightTarget = null;
        queuedTarget = null;
        throw error;
      }
    }

    return {
      request(target) {
        if (!isValidDate(target)) return false;
        queuedTarget = target;
        dispatch();
        return inFlightTarget === target || queuedTarget === target;
      },
      targetDate() {
        return queuedTarget || inFlightTarget || getCurrentDate();
      },
      acknowledge(target, commit) {
        if (target !== inFlightTarget) return false;
        inFlightTarget = null;
        if (typeof commit === 'function') commit();
        if (queuedTarget === getCurrentDate()) queuedTarget = null;
        dispatch();
        return true;
      },
      cancel(target) {
        if (target !== inFlightTarget) return false;
        inFlightTarget = null;
        queuedTarget = null;
        return true;
      }
    };
  }

  async function loadForDate(date, { currentDate, load, apply }) {
    const result = await load(date);
    if (currentDate() !== date) return false;
    apply(result);
    return true;
  }

  return { isValidDate, shiftDate, clockString, operationalDayKey, elapsedMinutesFromOperationalDay, createNavigationQueue, loadForDate };
});
