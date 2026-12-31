import * as XLSX from 'xlsx';
import type { Doctor } from '../types';
import { extractExactCoords, makeId } from './utils';

export function exportToExcel(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: (string | number | boolean | undefined | null)[][]
): void {
  const safeName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  const data = [headers, ...rows.map((r) => r.map((c) => c ?? ''))];
  const ws = XLSX.utils.aoa_to_sheet(data);

  // Set RTL view & auto-friendly column widths
  ws['!cols'] = headers.map((h, i) => {
    const maxLen = Math.max(
      String(h).length,
      ...rows.slice(0, 60).map((r) => String(r[i] ?? '').length)
    );
    return { wch: Math.min(42, Math.max(12, maxLen + 4)) };
  });

  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, safeName);
}

export function downloadDoctorsTemplate(): void {
  exportToExcel(
    'doctors_template.xlsx',
    'دليل الأطباء',
    [
      'اسم الطبيب',
      'التصنيف الطبي',
      'الاختصاص',
      'اسم الصيدلية',
      'القضاء',
      'المنطقة / الشارع الرئيسي',
      'الشارع الفرعي',
      'الصنف',
      'لون الطبيب (شخصيته)',
      'رابط خرائط كوكل',
      'رقم هاتف العمل (السكرتير)',
      'رقم هاتف الطبيب الشخصي',
      'ملاحظات',
    ],
    [
      [
        'د. محمد علي',
        'باطنية',
        'باطنية وغدد صماء',
        'صيدلية الشفاء',
        'بغداد',
        'شارع فلسطين',
        'قرب التقاطع',
        'A+',
        'أحمر',
        'https://www.google.com/maps?q=33.3406,44.4009',
        '07801112233',
        '',
        'يفضل الزيارات المسائية',
      ],
      [
        'د. سارة كريم',
        'أطفال',
        'أطفال',
        'صيدلية الأمل',
        'الناصرية',
        'شارع الحبوبي',
        'أول فرع يمين',
        'A',
        'أصفر',
        '',
        '07704445566',
        '',
        'تركيز على التغطية الشهرية',
      ],
    ]
  );
}

export async function parseDoctorsSpreadsheet(file: File): Promise<Doctor[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });

  // Pick the sheet that best looks like a doctor directory
  let bestRows: string[][] = [];
  let bestScore = -1;
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' }).map((r) =>
      r.map((cell) => String(cell ?? '').trim())
    );
    const nonEmpty = rows.filter((r) => r.some(Boolean));
    const headText = nonEmpty.slice(0, 6).flat().join(' ');
    let score = nonEmpty.length;
    if (/اسم الطبيب|doctor/i.test(headText)) score += 5000;
    if (/الصيدلية|pharmacy/i.test(headText)) score += 1000;
    if (/التصنيف الطبي|الاختصاص|specialty/i.test(headText)) score += 1000;
    if (score > bestScore) {
      bestScore = score;
      bestRows = nonEmpty;
    }
  }

  if (!bestRows.length) return [];

  const hdrRx =
    /طبيب|دكتور|doctor|الاسم|اختصاص|تخصص|التصنيف الطبي|صيدلي|class|صنف|color|لون|ملاحظ|phone|هاتف/i;
  let hdrIdx = -1;
  for (let r = 0; r < Math.min(6, bestRows.length); r++) {
    if (bestRows[r].filter((c) => hdrRx.test(c)).length >= 2) {
      hdrIdx = r;
      break;
    }
  }

  const hasHdr = hdrIdx >= 0;
  const hdr = hasHdr ? bestRows[hdrIdx].map((h) => h.toLowerCase()) : [];
  const find = (rx: RegExp) => hdr.findIndex((h) => rx.test(h));
  const dataRows = hasHdr ? bestRows.slice(hdrIdx + 1) : bestRows;

  const idx = hasHdr
    ? {
        serial: find(/^ت$|serial|id/),
        name: find(/اسم الطبيب|الطبيب|دكتور|doctor|الاسم/),
        medCat: find(/التصنيف الطبي|medical/),
        spec: find(/الاختصاص|اختصاص|تخصص|spec/),
        pharm: find(/صيدلي|pharm/),
        district: find(/القضاء|المدينة|district|city/),
        mainSt: find(/الشارع الرئيسي|المنطقة/),
        subSt: find(/الشارع الفرعي|الموقع/),
        branch: find(/الفرع|branch/),
        cls: find(/class|كلاس|الصنف|فئة/),
        map: find(/رابط|كوكل|خريط|map|url/),
        color: find(/color|type|لون|شخص/),
        workPhone: find(/هاتف العمل|السكرتير|work.?phone/),
        phone: find(/هاتف الطبيب|الشخصي|رقم الهاتف|phone|هاتف/),
        note: find(/ملاحظ|note/),
      }
    : {
        serial: -1,
        name: 0,
        medCat: -1,
        spec: 1,
        pharm: 2,
        district: -1,
        mainSt: -1,
        subSt: -1,
        branch: -1,
        cls: 3,
        map: 4,
        color: 5,
        workPhone: -1,
        phone: -1,
        note: 6,
      };

  const colorMap: Record<string, string> = {
    red: 'أحمر',
    green: 'أخضر',
    blue: 'أزرق',
    yellow: 'أصفر',
  };

  const result: Doctor[] = [];
  dataRows.forEach((r) => {
    const get = (k: keyof typeof idx) => {
      const i = idx[k];
      return i >= 0 && r[i] !== undefined ? String(r[i]).trim() : '';
    };
    const name = (get('name') || (!hasHdr ? r[0] || '' : '')).replace(/^—$/, '').trim();
    if (!name || name === 'اسم الطبيب') return;

    const rawCls = get('cls').replace(/^كلاس$/, '').trim();
    const rawColor = get('color');
    const mappedColor =
      colorMap[rawColor.toLowerCase()] ||
      (['أحمر', 'أخضر', 'أزرق', 'أصفر'].includes(rawColor) ? rawColor : '');
    const medCat = get('medCat');
    const spec = medCat || get('spec');
    const mapLink = get('map');
    const coords = extractExactCoords(mapLink) || '';
    const locParts = [get('district'), get('mainSt'), get('subSt'), get('branch')].filter(
      (p) => p && p !== '—' && p !== 'غير محدد'
    );
    const noteParts = [get('note'), rawColor && !mappedColor ? rawColor : ''].filter(Boolean);

    result.push({
      id: makeId('doc'),
      serial: get('serial'),
      district: get('district'),
      mainStreet: get('mainSt'),
      subStreet: get('subSt'),
      branch: get('branch'),
      region: locParts.join(' - '),
      name,
      specialty: spec,
      medicalCategory: medCat || spec,
      pharmacy: get('pharm').replace(/^—$/, ''),
      cls: rawCls,
      color: mappedColor,
      rawType: rawColor,
      mapLink,
      coords,
      ...(coords ? { coordsPrecision: 'exact' as const, coordsSource: 'google_pin' as const } : {}),
      workPhone: get('workPhone'),
      phone: get('phone'),
      lastNote: noteParts.join(' | '),
      lastVisit: '',
      visits: 0,
    });
  });

  return result;
}

export function downloadJsonFile(filename: string, obj: unknown): void {
  const blob = new Blob([JSON.stringify(obj, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 4000);
}
