import type { BonusType, Currency, Doctor, Order, Visit } from '../types';

/** Safe alphanumeric ID matching Firestore rule isValidId() regex */
export function makeId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

/** Local device date YYYY-MM-DD (avoids UTC midnight shift bug) */
export function getLocalToday(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function offsetLocalDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function daysBetween(a?: string, b?: string): number {
  if (!a || !b) return 9999;
  const d1 = new Date(`${a}T00:00:00`);
  const d2 = new Date(`${b}T00:00:00`);
  if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime())) return 9999;
  return Math.max(0, Math.floor((d2.getTime() - d1.getTime()) / 86400000));
}

export function formatMoney(
  val: number,
  currency: Currency = 'IQD',
  locale: 'en-US' | 'ar-EG' = 'en-US'
): string {
  const num = Number(val || 0);
  if (currency === 'USD') {
    return `$${num.toLocaleString(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `${Math.round(num).toLocaleString(locale)} د.ع`;
}

export interface OrderMathResult {
  total: number;
  net: number;
  bonusUnits: number;
  bonusPct: number;
  eqDiscPct: number;
  bonusLabel: string;
  disc: number;
  totalUnits: number;
}

export function calcOrderMath(params: {
  qty: number;
  bonus: number;
  bonusType: BonusType;
  price: number;
  disc: number;
}): OrderMathResult {
  const qty = Math.max(0, Number(params.qty || 0));
  const bonusRaw = Math.max(0, Number(params.bonus || 0));
  const bonusType = params.bonusType || 'units';
  const bonusUnits = bonusType === 'percent' ? (qty * bonusRaw) / 100 : bonusRaw;
  const price = Math.max(0, Number(params.price || 0));
  const disc = Math.min(90, Math.max(0, Number(params.disc || 0)));
  const total = qty * price * (1 - disc / 100);
  const totalUnits = qty + bonusUnits;
  const net = totalUnits > 0 ? total / totalUnits : price;
  const bonusPct = qty > 0 ? (bonusUnits / qty) * 100 : 0;
  const eqDiscPct = totalUnits > 0 ? (bonusUnits / totalUnits) * 100 : 0;
  const bonusLabel =
    bonusType === 'percent'
      ? `${bonusRaw}% (${Number(bonusUnits.toFixed(1))} ق)`
      : `${bonusRaw} ق (${bonusPct.toFixed(1)}%)`;
  return { total, net, bonusUnits, bonusPct, eqDiscPct, bonusLabel, disc, totalUnits };
}

/** Separate totals strictly by currency — never adds IQD and USD together! */
export function sumOrdersByCurrency(orders: Order[]): { IQD: number; USD: number } {
  return orders.reduce(
    (acc, o) => {
      const m = calcOrderMath(o);
      if (o.currency === 'USD') acc.USD += m.total;
      else acc.IQD += m.total;
      return acc;
    },
    { IQD: 0, USD: 0 }
  );
}

export function formatDualCurrency(
  totals: { IQD: number; USD: number },
  locale: 'en-US' | 'ar-EG' = 'en-US'
): string {
  const parts: string[] = [];
  if (totals.IQD > 0) parts.push(formatMoney(totals.IQD, 'IQD', locale));
  if (totals.USD > 0) parts.push(formatMoney(totals.USD, 'USD', locale));
  return parts.length ? parts.join(' + ') : formatMoney(0, 'IQD', locale);
}

export function normalizeMapInput(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const embedded = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  if (embedded) return embedded[0].replace(/[),.;\]]+$/, '');
  if (
    /^(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/maps|share\.google|(?:www\.|maps\.)?google\.[a-z.]{2,6}\/(?:maps|share\.google))/i.test(
      trimmed
    )
  ) {
    return `https://${trimmed.replace(/[),.;\]]+$/, '')}`;
  }
  return trimmed;
}

function validLatLngPair(latStr: string, lngStr: string): string | null {
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return null;
  return `${latStr},${lngStr}`;
}

function decodeMapVariants(raw: string): string[] {
  const unescaped = raw.replace(/&amp;/gi, '&').replace(/&#61;/gi, '=');
  const out = [unescaped];
  let curr = unescaped;
  for (let i = 0; i < 2; i++) {
    try {
      const next = decodeURIComponent(curr);
      if (next === curr) break;
      out.push(next);
      curr = next;
    } catch {
      break;
    }
  }
  return out;
}

export function extractExactCoords(raw?: string): string | null {
  if (!raw) return null;
  for (const s of decodeMapVariants(raw.trim())) {
    const mPin = s.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
    if (mPin) {
      const p = validLatLngPair(mPin[1], mPin[2]);
      if (p) return p;
    }
    const mEmbed = s.match(/!2d(-?\d{1,3}\.\d+)!3d(-?\d{1,2}\.\d+)/);
    if (mEmbed) {
      const p = validLatLngPair(mEmbed[2], mEmbed[1]);
      if (p) return p;
    }
    const mQ = s.match(
      /[?&](?:q|ll|query|destination|daddr|saddr|viewpoint|markers)=(?:[^&]*?(?:%7C|\|))?(-?\d{1,2}\.\d+)[,\s+]+(-?\d{1,3}\.\d+)/i
    );
    if (mQ) {
      const p = validLatLngPair(mQ[1], mQ[2]);
      if (p) return p;
    }
    const mPath = s.match(/\/maps\/(?:search|place|dir)\/(?:[^?#]*\/)?(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/i);
    if (mPath) {
      const p = validLatLngPair(mPath[1], mPath[2]);
      if (p) return p;
    }
    const mAt = s.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
    if (mAt) {
      const p = validLatLngPair(mAt[1], mAt[2]);
      if (p) return p;
    }
    const mBare = s.match(/^\s*(-?\d{1,2}\.\d+)\s*[,\s]\s*(-?\d{1,3}\.\d+)\s*$/);
    if (mBare) {
      const p = validLatLngPair(mBare[1], mBare[2]);
      if (p) return p;
    }
  }
  return null;
}

export function isShortMapsUrl(url?: string): boolean {
  if (!url) return false;
  const normalized = normalizeMapInput(url);
  return /^https?:\/\/(?:maps\.app\.goo\.gl|share\.google|(?:goo\.gl|g\.co)\/maps)\//i.test(normalized);
}

export function isDirectMapValue(raw?: string): boolean {
  if (!raw) return false;
  const s = normalizeMapInput(raw);
  return /^https?:\/\//i.test(s) || !!extractExactCoords(s);
}

export function getDoctorMapsUrl(doc: Partial<Doctor>, defaultDistrict = ''): string {
  const coords = doc.coords || extractExactCoords(doc.mapLink);
  if (coords) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coords)}`;
  }
  const normalized = normalizeMapInput(doc.mapLink);
  if (normalized && /^https?:\/\//i.test(normalized)) {
    return normalized.replace(/^http:\/\//i, 'https://');
  }
  const parts = [doc.name, doc.pharmacy, doc.mainStreet, doc.subStreet, doc.district || defaultDistrict]
    .map((x) => (x || '').trim())
    .filter(Boolean);
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parts.join(' '))}`;
}

export function getWhatsAppUrl(text: string, phone = ''): string {
  const cleaned = phone.replace(/[^\d]/g, '');
  if (cleaned) {
    return `https://wa.me/${cleaned}?text=${encodeURIComponent(text)}`;
  }
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildOrderWhatsAppText(
  o: Order,
  locale: 'en-US' | 'ar-EG' = 'en-US'
): string {
  const m = calcOrderMath(o);
  return [
    'طلبية دوائية:',
    `• الصيدلية / المذخر: ${o.pharmacy}`,
    o.product ? `• الصنف: ${o.product}` : '',
    `• الكمية: ${o.qty} علبة`,
    `• البونص: ${m.bonusLabel}`,
    m.disc > 0 ? `• الخصم الإضافي: ${m.disc}%` : '',
    `• سعر العلبة: ${formatMoney(o.price, o.currency, locale)}`,
    `• الصافي للعلبة: ${formatMoney(m.net, o.currency, locale)}`,
    `• الإجمالي النهائي: ${formatMoney(m.total, o.currency, locale)}`,
    `• الاستحقاق: ${o.due} (${o.status})`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildVisitWhatsAppText(v: Visit): string {
  return [
    `تقرير زيارة (${v.date}):`,
    `• الطبيب: ${v.doctor}`,
    `• الصنف: ${v.product}`,
    `• العينات المسلمة: ${v.samples}`,
    `• الطلبية: ${v.units} علبة`,
    v.notes ? `• الملاحظات: ${v.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildDoctorWhatsAppText(d: Doctor, defaultDistrict = ''): string {
  return [
    'تقرير طبيب:',
    `• الاسم: ${d.name}`,
    d.specialty ? `• الاختصاص: ${d.specialty}` : '',
    d.pharmacy ? `• الصيدلية: ${d.pharmacy}` : '',
    d.cls ? `• الصنف: ${d.cls}` : '',
    d.color ? `• اللون: ${d.color}` : '',
    d.lastVisit ? `• آخر زيارة: ${d.lastVisit}` : '• لم يُزَر بعد',
    d.lastNote ? `• الملاحظات: ${d.lastNote}` : '',
    `• الموقع: ${getDoctorMapsUrl(d, defaultDistrict)}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildDailySummaryText(
  visits: Visit[],
  date: string,
  repFooter = ''
): string {
  const dayVisits = visits.filter((v) => v.date === date);
  const lines = [
    'السلام عليكم، تحية طيبة',
    `ملخص النزول الميداني (${date}):`,
    `إجمالي الزيارات: ${dayVisits.length}`,
  ];
  dayVisits.forEach((v) => {
    let entry = `• تمت زيارة ${v.doctor} على الأيتم ${v.product}`;
    if (v.notes?.trim()) entry += ` — ${v.notes.trim()}`;
    if (v.samples > 0) entry += ` (العينات: ${v.samples})`;
    if (v.units > 0) entry += ` (الطلبية: ${v.units} علبة)`;
    lines.push(entry);
  });
  if (repFooter) lines.push(repFooter);
  return lines.join('\n');
}

export async function resolveShortMapUrl(
  url: string
): Promise<{ coords?: string; resolvedUrl?: string; error?: string }> {
  const normalized = normalizeMapInput(url);
  const direct = extractExactCoords(normalized);
  if (direct) return { coords: direct, resolvedUrl: normalized };
  try {
    const res = await fetch('/api/resolve-map-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: normalized }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        error:
          'خدمة فك الروابط غير مفعّلة على هذه النسخة بعد. حدّث النشر أو ألصق الإحداثيات مباشرة.',
      };
    }
    const data = (await res.json()) as { coords?: string; resolvedUrl?: string; error?: string };
    if (!res.ok) return { error: data.error || 'تعذر فك الرابط.', resolvedUrl: data.resolvedUrl };
    return { coords: data.coords, resolvedUrl: data.resolvedUrl };
  } catch {
    return { error: 'تأكد من توفر الإنترنت لفك الروابط المختصرة.' };
  }
}

export function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined) out[k] = v;
  });
  return out;
}

export function truncateStr(val: unknown, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

export function clampNum(val: unknown, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

/** Normalize Arabic text so searches ignore hamza variants, ta-marbuta, alif-maqsura, tatweel & diacritics */
export function normalizeArabic(text?: string | null): string {
  if (!text) return '';
  return String(text)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Smart multi-word search across Arabic & English strings */
export function matchesSmartSearch(parts: (string | undefined | null)[], query: string): boolean {
  const nq = normalizeArabic(query);
  if (!nq) return true;
  const hay = normalizeArabic(parts.filter(Boolean).join(' '));
  const tokens = nq.split(' ').filter(Boolean);
  return tokens.every((tok) => hay.includes(tok));
}

export interface LatLng {
  lat: number;
  lng: number;
}

export function parseLatLng(raw?: string | null): LatLng | null {
  const coords = extractExactCoords(raw || undefined);
  if (!coords) return null;
  const [latStr, lngStr] = coords.split(',');
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

/** Great-circle distance in kilometers (works fully offline) */
export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistanceKm(km: number, isEn = false): string {
  if (!Number.isFinite(km) || km < 0) return '';
  if (km < 1) {
    const m = Math.max(10, Math.round((km * 1000) / 10) * 10);
    return isEn ? `${m} m` : `${m} م`;
  }
  const rounded = km >= 10 ? km.toFixed(0) : km.toFixed(1);
  return isEn ? `${rounded} km` : `${rounded} كم`;
}

export function getDisplayUserName(
  repName?: string | null,
  googleDisplayName?: string | null,
  email?: string | null
): string {
  const cleanRep = (repName || '').trim();
  if (cleanRep) return cleanRep;
  const cleanGoogle = (googleDisplayName || '').trim();
  if (cleanGoogle) return cleanGoogle.split(/\s+/).slice(0, 2).join(' ');
  const cleanEmail = (email || '').trim();
  if (cleanEmail && cleanEmail.includes('@')) {
    return cleanEmail.split('@')[0];
  }
  return '';
}

export function getGreetingTitle(
  isEn: boolean,
  repName?: string | null,
  googleDisplayName?: string | null,
  email?: string | null
): string {
  const name = getDisplayUserName(repName, googleDisplayName, email);
  if (!name) return isEn ? 'MedRep Assistant' : 'مساعد المندوب';
  return isEn ? `Hello, ${name}` : `مرحباً، ${name}`;
}

