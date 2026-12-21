(() => {
  'use strict';

  const PALETTE = ['#7c89b1','#b8876e','#829b85','#a18aaa','#b09b62','#7e9dae','#b77f7a'];
  const DAY_MS = 86400000;
  let activeAbort = null;
  let savedScale = 62;
  const homeEmbed = window.parent !== window && location.origin !== 'null' &&
    new URLSearchParams(location.search).get('embed') === 'timeline2';
  const scaleKey = 'cockpid.workbench.timeline2-scale.v1';
  if (homeEmbed) {
    try {
      const raw = localStorage.getItem(scaleKey);
      const value = Number(raw);
      if (raw !== null && Number.isFinite(value) && value >= 0 && value <= 100) savedScale = value;
    } catch (_) {}
  }
  const publishScale = () => {
    if (homeEmbed) window.parent.postMessage({type:'cockpid.timeline2.scale',scale:savedScale}, location.origin);
  };

  const pad = (n) => String(n).padStart(2, '0');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const logLerp = (a, b, t) => Math.exp(lerp(Math.log(a), Math.log(b), t));
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[c]);

  function toDate(parts) {
    return new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  }
  function fromDate(date) {
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
  }
  function addDays(parts, amount) {
    const date = toDate(parts);
    date.setUTCDate(date.getUTCDate() + amount);
    return fromDate(date);
  }
  function dateKey(parts) {
    return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
  }
  function monthKey(parts) {
    return `${parts.year}-${pad(parts.month)}`;
  }
  function weekStart(parts) {
    const date = toDate(parts);
    const offset = (date.getUTCDay() + 6) % 7;
    date.setUTCDate(date.getUTCDate() - offset);
    return fromDate(date);
  }
  function isoWeek(parts) {
    const date = toDate(parts);
    const day = date.getUTCDay() || 7;
    date.setUTCDate(date.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
    return Math.ceil((((date - yearStart) / DAY_MS) + 1) / 7);
  }
  function uniqueItems(items) {
    const seen = new Set();
    return (items || []).filter((item) => {
      const key = [item.start ?? '', item.end ?? '', item.title || '', item.checked ? 1 : 0, item.task ? 1 : 0].join('|');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  function colorFor(item) {
    const seed = `${item.title || ''}|${item.start ?? ''}|${item.end ?? ''}`;
    let hash = 0;
    for (let i = 0; i < seed.length; i += 1) hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
    return PALETTE[Math.abs(hash) % PALETTE.length];
  }
  function minutesLabel(value) {
    if (!Number.isFinite(value)) return '';
    return `${pad(Math.floor(value / 60))}:${pad(value % 60)}`;
  }

  // Match the native Timeline's earliest-free-lane layout. Adjacent events
  // can reuse a lane; only events that overlap in time need separate lanes.
  function assignEventLanes(items) {
    const laneEnds = [];
    return items
      .map((item, order) => {
        const start = clamp(item.start, 0, 1439);
        const end = clamp(Math.max(start + 1, Number.isFinite(item.end) ? item.end : start + 45), 1, 1440);
        return { item, order, start, end };
      })
      .sort((a, b) => a.start - b.start || a.order - b.order)
      .map((entry) => {
        let lane = laneEnds.findIndex((end) => end <= entry.start);
        if (lane < 0) lane = laneEnds.length;
        laneEnds[lane] = entry.end;
        return { ...entry, lane };
      })
      .map((entry) => ({ ...entry, laneCount: Math.max(1, laneEnds.length) }));
  }

  const STOPS = [
    { z: 0.00, days: 365 },
    { z: 0.17, days: 30 },
    { z: 0.39, days: 14 },
    { z: 0.57, days: 7 },
    { z: 0.76, days: 4 },
    { z: 0.84, days: 2.6 }
  ];

  function visibleDaysFor(z) {
    const zz = Math.min(z, .84);
    for (let i = 0; i < STOPS.length - 1; i += 1) {
      const a = STOPS[i], b = STOPS[i + 1];
      if (zz >= a.z && zz <= b.z) return logLerp(a.days, b.days, (zz - a.z) / (b.z - a.z));
    }
    return zz <= 0 ? 365 : 2.6;
  }
  function sizeMorphFor(z) {
    return smooth(.82, .975, z);
  }
  function modeFor(z) {
    if (z >= .93) return 'DAY';
    if (z >= .76) return 'DAYS';
    if (z >= .57) return 'WEEK';
    if (z >= .39) return 'WEEKS';
    if (z >= .17) return 'MONTH';
    return 'YEAR';
  }
  function rangeFor(z) {
    const mode = modeFor(z);
    if (mode === 'DAY') return '1 DAY';
    if (mode === 'WEEK') return '7 DAYS';
    if (mode === 'YEAR') return '1 YEAR';
    return `${Math.round(visibleDaysFor(z))} DAYS`;
  }

  async function buildDays(anchor, loadMonth, signal) {
    // Enough data for a full YEAR view plus a small scroll buffer.
    // HOME only needs the previous, current and next calendar month.
    const start = homeEmbed ? fromDate(new Date(Date.UTC(anchor.year, anchor.month - 2, 1))) : addDays(anchor, -205);
    const end = homeEmbed ? fromDate(new Date(Date.UTC(anchor.year, anchor.month + 1, 0))) : addDays(anchor, 205);
    const monthKeys = [];
    let cursor = { year: start.year, month: start.month, day: 1 };
    const endMonth = monthKey(end);
    while (true) {
      monthKeys.push(monthKey(cursor));
      if (monthKey(cursor) === endMonth) break;
      const next = new Date(Date.UTC(cursor.year, cursor.month, 1));
      cursor = { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: 1 };
    }

    const monthData = new Map();
    const anchorMonth = monthKey(anchor);
    await Promise.all(monthKeys.map(async (key) => {
      if (signal.aborted) return;
      const [year, month] = key.split('-').map(Number);
      try {
        const data = await loadMonth({ year, month, day: 1 });
        monthData.set(key, data);
      } catch (error) {
        // Sparse Techo history/future months are valid for the timeline.
        // Only the anchor month is essential; missing surrounding months become empty.
        if (key === anchorMonth) throw error;
        console.info('Timeline 2 month unavailable', key);
        monthData.set(key, null);
      }
    }));
    if (signal.aborted) return [];

    const days = [];
    for (let parts = start; ; parts = addDays(parts, 1)) {
      const data = monthData.get(monthKey(parts));
      const rawItems = data?.days?.get(parts.day) || [];
      const items = uniqueItems(rawItems).map((item) => ({ ...item, color: colorFor(item) }));
      const week = isoWeek(parts);
      const owner = monthData.get(monthKey(weekStart(parts)));
      const monthUndated = uniqueItems(data?.monthUndated || []);
      const weekUndated = uniqueItems(owner?.weekUndated?.get(week) || []);
      days.push({ parts, key: dateKey(parts), items, week, monthUndated, weekUndated });
      if (dateKey(parts) === dateKey(end)) break;
    }
    return days;
  }

  async function render({ container, anchor, loadMonth, onScale, isCurrent }) {
    activeAbort?.abort();
    const abort = new AbortController();
    activeAbort = abort;

    container.innerHTML = '<div class="timeline2-loading">READING TIMELINE…</div>';

    let days;
    try {
      days = await buildDays(anchor, loadMonth, abort.signal);
    } catch (error) {
      if (abort.signal.aborted) return;
      console.error('Timeline 2 data load failed', error);
      container.innerHTML = '<div class="timeline2-error">TIMELINEを読み込めませんでした。</div>';
      throw error;
    }
    if (abort.signal.aborted || !isCurrent()) return;

    container.innerHTML = `
      <div class="timeline2-root">
        <div class="timeline2-viewport">
          <div class="timeline2-surface"><svg class="timeline2-svg" xmlns="http://www.w3.org/2000/svg"></svg></div>
        </div>
        <div class="timeline2-center"></div>
        <div class="timeline2-scale">SCALE ${savedScale}</div>
      </div>`;

    const root = container.querySelector('.timeline2-root');
    const viewport = container.querySelector('.timeline2-viewport');
    const surface = container.querySelector('.timeline2-surface');
    const svg = container.querySelector('.timeline2-svg');
    const centerLine = container.querySelector('.timeline2-center');
    const scaleNode = container.querySelector('.timeline2-scale');
    const signal = abort.signal;

    let zoom = clamp(savedScale / 100, 0, 1);
    let targetZoom = zoom;
    let visualZoom = zoom;
    let pinch = null;
    let raf = 0;
    const PINCH_GAIN = .19;

    function timelineRowHeight(z) {
      const visible = homeEmbed ? Math.min(days.length, visibleDaysFor(z)) : visibleDaysFor(z);
      return viewport.clientHeight / visible;
    }
    function dayBlockHeight(z) {
      const hour = lerp(30, 46, smooth(.90, 1, z));
      return 40 + 24 * hour;
    }
    function unitHeightFor(z) {
      return lerp(timelineRowHeight(z), dayBlockHeight(z), sizeMorphFor(z));
    }
    // Current tuned behavior from the accepted prototype:
    // by 3 DAYS the time axis has already completed its turn.
    function axisMorphFor(z) {
      const visibleDays = visibleDaysFor(z);
      return 1 - smooth(3.60, 4.20, visibleDays);
    }
    function setSurfaceHeight(z) {
      surface.style.height = `${days.length * unitHeightFor(z) + viewport.clientHeight * .35}px`;
    }
    function setCenter(y, visible) {
      centerLine.style.top = `${Math.max(0, y)}px`;
      centerLine.classList.toggle('is-visible', !!visible);
    }
    function distance(a, b) {
      return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    }
    function centerY(a, b) {
      const rect = viewport.getBoundingClientRect();
      return ((a.clientY + b.clientY) / 2) - rect.top;
    }
    function rectLerp(a, b, t) {
      return { x:lerp(a.x,b.x,t), y:lerp(a.y,b.y,t), w:lerp(a.w,b.w,t), h:lerp(a.h,b.h,t), r:lerp(a.r||0,b.r||0,t) };
    }
    function pointLerp(a, b, t) {
      return { x:lerp(a.x,b.x,t), y:lerp(a.y,b.y,t) };
    }

    function updateScale(z) {
      const next = Math.round(z * 1000) / 10;
      const changed = next !== savedScale;
      savedScale = next;
      if (homeEmbed && changed) {
        try { localStorage.setItem(scaleKey, String(savedScale)); } catch (_) {}
        publishScale();
      }
      scaleNode.textContent = `SCALE ${savedScale}`;
      const limited = homeEmbed && visibleDaysFor(z) >= days.length;
      onScale?.({ scale: savedScale, mode: limited ? 'MONTHS' : modeFor(z), range: limited ? '3 MONTHS' : rangeFor(z) });
    }

    function draw(z) {
      if (signal.aborted) return;
      const w = viewport.clientWidth;
      const hv = viewport.clientHeight;
      const u = unitHeightFor(z);
      const scroll = viewport.scrollTop;
      const p = axisMorphFor(z);
      const sizeP = sizeMorphFor(z);
      const first = clamp(Math.floor(scroll / u) - 2, 0, days.length - 1);
      const last = clamp(Math.ceil((scroll + hv) / u) + 2, 0, days.length - 1);
      svg.style.height = `${hv}px`;
      svg.setAttribute('viewBox', `0 0 ${w} ${hv}`);
      svg.setAttribute('width', w);
      svg.setAttribute('height', hv);

      const compactWidth = w < 480;
      const railW = compactWidth ? 18 : 27, dateW = compactWidth ? 38 : 48, allDayW = compactWidth ? 32 : 48;
      const timeLeft = railW + dateW + allDayW;
      const right = 8;
      const timeW = Math.max(90, w - timeLeft - right);
      const dayLeft = railW + dateW + 8;
      const dayMainW = w - dayLeft - 8;
      const dayHeader = 40;
      const out = [`<rect width="${w}" height="${hv}" fill="#faf9f5"/>`];
      const clipLabel = (id, x, y, width, height, label) => `<defs><clipPath id="${id}"><rect x="${x}" y="${y}" width="${Math.max(0,width)}" height="${Math.max(0,height)}"/></clipPath></defs><g clip-path="url(#${id})">${label}</g>`;

      for (let i = first; i <= last; i += 1) {
        const day = days[i];
        const d = toDate(day.parts);
        const dow = d.getUTCDay();
        const base = i * u - scroll;
        if (base > hv || base + u < 0) continue;

        const timed = assignEventLanes(day.items.filter((item) => Number.isFinite(item.start)));
        const anytime = day.items.filter((item) => !Number.isFinite(item.start));
        const monthStart = day.parts.day === 1;
        const rowAlpha = lerp(.11, .18, p) + .04 * sizeP;

        out.push(`<line x1="${railW}" y1="${base}" x2="${w}" y2="${base}" stroke="rgba(52,50,45,${monthStart ? .24 : rowAlpha})" stroke-width="1"/>`);

        const dateFrom = { x:railW+7, y:base + Math.min(u*.55,16) };
        const dateTo = { x:railW+7, y:base+17 };
        const dp = pointLerp(dateFrom, dateTo, p);
        const isAnchor = day.key === dateKey(anchor);
        if (isAnchor) out.push(`<rect x="${railW}" y="${base+1}" width="${Math.max(0,w-railW)}" height="${Math.max(0,u-1)}" fill="#b8665d" opacity=".055"/>`);
        const dateColor = day.key === dateKey(anchor) ? '#b8665d' : (dow === 0 ? '#c8736c' : dow === 6 ? '#527aa1' : '#292924');
        const dateAlpha = clamp(lerp(smooth(.08,.25,z),1,p),0,1);
        out.push(`<text x="${dp.x}" y="${dp.y}" fill="${dateColor}" opacity="${dateAlpha}" font-weight="${isAnchor ? 700 : 500}" font-size="${lerp(lerp(8,15,smooth(.18,.62,z)),18,p)}" font-family="-apple-system,sans-serif">${day.parts.day}</text>`);

        const weekdays = ['日','月','火','水','木','金','土'];
        out.push(`<text x="${railW+30}" y="${lerp(base+15,base+16,p)}" fill="#77736b" opacity="${smooth(.55,.90,z)}" font-size="7" font-family="-apple-system,sans-serif">(${weekdays[dow]})</text>`);

        // Unscheduled objects live under the date that owns their scope:
        // week items on Monday, month items on the 1st.
        const scopedUndated = [];
        if (dow === 1) {
          day.weekUndated.forEach((item) => scopedUndated.push({ scope:'W', item }));
        }
        if (monthStart) {
          day.monthUndated.forEach((item) => scopedUndated.push({ scope:'M', item }));
        }
        if (scopedUndated.length) {
          const compact = u < 34;
          const markerX = railW + 7;
          const markerY = base + Math.min(27, Math.max(12, u * .68));
          if (compact) {
            out.push(`<circle cx="${markerX+3}" cy="${markerY}" r="2.6" fill="#8c887f" opacity=".82"/>`);
            if (u > 17) {
              out.push(`<text x="${markerX+9}" y="${markerY+2.7}" fill="#77736b" font-size="6.5" font-family="ui-monospace,monospace">+${scopedUndated.length}</text>`);
            }
          } else {
            const chipX = markerX;
            const chipW = Math.min(Math.max(76, dateW + allDayW + 18), Math.max(76, w - chipX - 10));
            scopedUndated.slice(0, 3).forEach((entry, idx) => {
              const chipY = base + 25 + idx * 17;
              const chipH = 14;
              const alpha = entry.item.checked ? .34 : .88;
              out.push(`<rect x="${chipX}" y="${chipY}" width="${chipW}" height="${chipH}" rx="4" fill="rgba(52,50,45,.075)" stroke="rgba(52,50,45,.08)" opacity="${alpha}"/>`);
              out.push(`<text x="${chipX+5}" y="${chipY+9.8}" fill="#77736b" opacity="${alpha}" font-size="6.5" font-family="ui-monospace,monospace">${entry.scope}</text>`);
              out.push(`<text x="${chipX+17}" y="${chipY+9.8}" fill="#292924" opacity="${alpha}" font-size="7.2" font-family="-apple-system,sans-serif">${esc(entry.item.title)}</text>`);
            });
            if (scopedUndated.length > 3) {
              out.push(`<text x="${chipX+5}" y="${base+25+3*17+8}" fill="#77736b" font-size="6.5" font-family="ui-monospace,monospace">+${scopedUndated.length-3}</text>`);
            }
          }
        }

        const hourStep = p > .85 ? 1 : (timeW < 360 ? 6 : 3);
        for (let hour = 0; hour <= 24; hour += hourStep) {
          const xN = timeLeft + timeW * (hour / 24);
          const n1 = { x:xN, y:base }, n2 = { x:xN, y:base+u };
          const yD = base + dayHeader + (u-dayHeader) * (hour/24);
          const d1 = { x:dateW, y:yD }, d2 = { x:w, y:yD };
          const l1 = pointLerp(n1,d1,p), l2 = pointLerp(n2,d2,p);
          out.push(`<line x1="${l1.x}" y1="${l1.y}" x2="${l2.x}" y2="${l2.y}" stroke="rgba(52,50,45,${hour % 3 === 0 ? .16 : .07})" stroke-width="1"/>`);
          if (hour < 24) {
            const tlFrom = { x:xN+2, y:base+9 };
            const tlTo = { x:dayLeft-7, y:yD+8 };
            const tp = pointLerp(tlFrom,tlTo,p);
            out.push(`<text x="${tp.x}" y="${tp.y}" fill="#77736b" opacity="${lerp(smooth(.32,.58,z),1,p)}" font-size="${lerp(8,10,p)}" text-anchor="${p>.55?'end':'start'}" font-family="ui-monospace,monospace">${pad(hour)}:00</text>`);
          }
        }

        if (monthStart || p > .72) {
          const ma = monthStart ? lerp(.72,.35,p) : smooth(.72,.96,p)*.28;
          const my = base + Math.min(u*.5,34);
          out.push(`<text x="${railW*.42}" y="${my}" fill="#77736b" opacity="${ma}" font-size="${lerp(9,7,p)}" text-anchor="middle" dominant-baseline="middle" transform="rotate(-90 ${railW*.42} ${my})" font-family="ui-monospace,monospace">${day.parts.year}.${pad(day.parts.month)}</text>`);
        }

        anytime.slice(0,2).forEach((item,j) => {
          const from = { x:railW+dateW+3, y:base+u*.18+j*7, w:allDayW-6, h:6, r:2 };
          const to = { x:dayLeft+34+j*(dayMainW*.31), y:base+5, w:dayMainW*.27, h:13, r:2 };
          const rr = rectLerp(from,to,p);
          const opacity = item.checked ? .35 : .92;
          out.push(`<rect x="${rr.x}" y="${rr.y}" width="${rr.w}" height="${rr.h}" rx="${rr.r}" fill="${item.color}" opacity="${opacity}"/>`);
          if (rr.w >= 48 && rr.h >= 12) {
            const label = `<text x="${rr.x+4}" y="${rr.y+rr.h-3}" fill="#292924" opacity="${smooth(.68,.90,z)}" font-size="7" font-family="-apple-system,sans-serif">${esc(item.title)}</text>`;
            out.push(clipLabel(`tl2-any-${i}-${j}`,rr.x+2,rr.y,rr.w-4,rr.h,label));
          }
        });
        if (anytime.length > 2) {
          const hiddenCount = anytime.length - 2;
          const from = { x:railW+dateW+3, y:base+Math.max(0,Math.min(u-3,u*.18+14)), w:allDayW-6, h:Math.max(2,Math.min(12,u*.12)), r:2 };
          const to = { x:dayLeft+34, y:base+34, w:76, h:13, r:3 };
          const rr = rectLerp(from,to,p);
          out.push(`<rect x="${rr.x}" y="${rr.y}" width="${rr.w}" height="${rr.h}" rx="${rr.r}" fill="rgba(52,50,45,.10)"/>`);
          const countLabel = p > .72 ? `ほか${hiddenCount}件` : `+${hiddenCount}`;
          if (rr.w >= (p > .72 ? 40 : 18) && rr.h >= (p > .72 ? 9 : 8)) {
            const label = `<text x="${rr.x+4}" y="${rr.y+rr.h-3}" fill="#555249" font-size="7" font-weight="600" font-family="-apple-system,sans-serif">${countLabel}</text>`;
            out.push(clipLabel(`tl2-any-more-${i}`,rr.x+1,rr.y,rr.w-2,rr.h,label));
          }
        }

        const eventH = Math.max(1.4, Math.min(12,u*.18));
        const gap = Math.max(.6, Math.min(1.2,eventH*.12));
        const laneCount = timed[0]?.laneCount || 1;
        const contentH = laneCount*eventH + Math.max(0,laneCount-1)*gap;
        const dayColW = Math.max(1, (dayMainW-6)/laneCount);

        timed.forEach(({ item, lane },j) => {
          const xN = timeLeft + timeW * (item.start/1440);
          const wN = Math.max(2, timeW * ((item.end-item.start)/1440));
          const yN = base + Math.max(1,(u-contentH)/2) + lane*(eventH+gap);
          const nonDay = { x:xN, y:yN, w:wN, h:eventH, r:Math.min(2,eventH/2) };

          const sy = base + dayHeader + (item.start/1440)*(u-dayHeader);
          const ey = base + dayHeader + (item.end/1440)*(u-dayHeader);
          const dayRect = { x:dayLeft+lane*dayColW, y:sy, w:Math.max(1,dayColW-4), h:Math.max(9,ey-sy), r:2 };
          const rr = rectLerp(nonDay,dayRect,p);
          const opacity = (item.checked ? .35 : 1) * lerp(.94,.32,p);
          out.push(`<rect x="${rr.x}" y="${rr.y}" width="${rr.w}" height="${rr.h}" rx="${rr.r}" fill="${item.color}" opacity="${opacity}"/>`);
          if (p > .18) out.push(`<rect x="${rr.x}" y="${rr.y}" width="${lerp(0,3,p)}" height="${rr.h}" rx="1.5" fill="${item.color}" opacity="${p}"/>`);

          const labelFrom = { x:nonDay.x+3, y:nonDay.y+Math.min(nonDay.h-1,10) };
          const labelTo = { x:dayRect.x+7, y:dayRect.y+13 };
          const lp = pointLerp(labelFrom,labelTo,p);
          const fontSize = lerp(9,12,p);
          // At overview scales, bars encode duration and color. Titles appear
          // only once the card has enough room to remain legible, like native.
          const labelReadable = p > .72
            ? rr.w >= 42 && rr.h >= 22
            : rr.w >= 46 && rr.h >= fontSize + 3;
          if (labelReadable) {
            const label = `<text x="${lp.x}" y="${lp.y}" fill="#292924" opacity="${clamp(lerp(smooth(.34,.58,z),1,p),0,1)}" font-size="${fontSize}" font-weight="500" font-family="-apple-system,sans-serif">${esc(item.title)}</text>`;
            out.push(clipLabel(`tl2-event-${i}-${j}`,rr.x+2,rr.y,rr.w-4,rr.h,label));
          }
        });
      }

      svg.innerHTML = out.join('');
      updateScale(z);
    }

    function scheduleDraw() {
      if (raf || signal.aborted) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        draw(visualZoom);
      });
    }
    function applyZoom(z, anchorIndex, anchorY) {
      visualZoom = targetZoom = clamp(z, 0, 1);
      setSurfaceHeight(visualZoom);
      viewport.scrollTop = clamp(anchorIndex * unitHeightFor(visualZoom) - anchorY, 0,
        Math.max(0, surface.offsetHeight - viewport.clientHeight));
      scheduleDraw();
    }
    if (homeEmbed) {
      window.addEventListener('message', event => {
        if (event.origin !== location.origin || event.source !== window.parent) return;
        const data = event.data;
        if (data?.type === 'cockpid.timeline2.requestScale') { publishScale(); return; }
        if (data?.type === 'cockpid.timeline2.goToday') {
          const key = new Intl.DateTimeFormat('en-CA', {
            timeZone:'Asia/Tokyo', year:'numeric', month:'2-digit', day:'2-digit'
          }).formatToParts(new Date());
          const part = type => key.find(p => p.type === type)?.value;
          const today = dateKey({year:Number(part('year')),month:Number(part('month')),day:Number(part('day'))});
          const index = days.findIndex(day => day.key === today);
          if (index < 0) return;
          finishPinch();
          const u = unitHeightFor(visualZoom);
          viewport.scrollTop = clamp(index * u - viewport.clientHeight * .30, 0,
            Math.max(0, surface.offsetHeight - viewport.clientHeight));
          scheduleDraw();
          return;
        }
        if (data?.type !== 'cockpid.timeline2.setScale' || !Number.isFinite(data.scale) ||
            data.scale < 0 || data.scale > 100) return;
        const ay = viewport.clientHeight / 2;
        const u = unitHeightFor(visualZoom);
        if (!(u > 0)) return;
        const anchorIndex = (viewport.scrollTop + ay) / u;
        pinch = null;
        setCenter(0,false);
        applyZoom(data.scale / 100, anchorIndex, ay);
        zoom = targetZoom;
        updateScale(zoom);
        publishScale();
      }, { signal });
    }
    function startPinch(event) {
      const ay = centerY(event.touches[0], event.touches[1]);
      const u = unitHeightFor(zoom);
      pinch = {
        startDist: distance(event.touches[0], event.touches[1]),
        startZoom: zoom,
        anchorY: ay,
        anchorIndex: (viewport.scrollTop + ay) / u
      };
      targetZoom = zoom;
      visualZoom = zoom;
      setCenter(ay,true);
    }
    function updatePinch(event) {
      const ay = centerY(event.touches[0], event.touches[1]);
      const ratio = distance(event.touches[0], event.touches[1]) / pinch.startDist;
      if (!(ratio > 0)) return;
      applyZoom(pinch.startZoom + Math.log(ratio)*PINCH_GAIN, pinch.anchorIndex, ay);
      pinch.anchorY = ay;
      setCenter(ay,true);
      scheduleDraw();
    }
    function finishPinch() {
      if (!pinch) return;
      zoom = targetZoom;
      visualZoom = zoom;
      setSurfaceHeight(zoom);
      viewport.scrollTop = clamp(pinch.anchorIndex*unitHeightFor(zoom)-pinch.anchorY,0,Math.max(0,surface.offsetHeight-viewport.clientHeight));
      pinch = null;
      setCenter(0,false);
      draw(zoom);
    }

    viewport.addEventListener('touchstart', (event) => {
      if (event.touches.length === 2) startPinch(event);
    }, { passive:true, signal });
    viewport.addEventListener('touchmove', (event) => {
      if (event.touches.length === 2 && pinch) {
        event.preventDefault();
        updatePinch(event);
      }
    }, { passive:false, signal });
    viewport.addEventListener('touchend', (event) => {
      if (pinch && event.touches.length < 2) finishPinch();
    }, { passive:true, signal });
    viewport.addEventListener('touchcancel', () => {
      finishPinch();
    }, { passive:true, signal });
    viewport.addEventListener('scroll', () => {
      if (!pinch) scheduleDraw();
    }, { passive:true, signal });
    window.addEventListener('resize', () => {
      if (signal.aborted) return;
      setSurfaceHeight(zoom);
      draw(zoom);
    }, { signal });

    setSurfaceHeight(zoom);
    requestAnimationFrame(() => {
      if (signal.aborted) return;
      const anchorIndex = days.findIndex((day) => day.key === dateKey(anchor));
      viewport.scrollTop = Math.max(0, anchorIndex*unitHeightFor(zoom)-viewport.clientHeight*.30);
      draw(zoom);
      publishScale();
    });
  }

  function destroy() {
    activeAbort?.abort();
    activeAbort = null;
  }

  window.COCKPID_TIMELINE_V2 = Object.freeze({ render, destroy });
})();
