import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  DEFAULT_HOME_SECTION_ORDER,
  type Doctor,
  type HomeSectionId,
  type LibraryCard,
  type Order,
  type PlanEntry,
  type Product,
  type TabId,
  type TrashItem,
  type Visit,
  type WorkspaceData,
} from '../types';
import { clampNum, truncateStr } from './utils';
import { db, handleFirestoreError, OperationType } from './firebase';

function safeId(id: string): string {
  const cleaned = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return (cleaned || `id-${Date.now()}`).slice(0, 128);
}

function toWorkspacePayload(data: WorkspaceData, uid: string, isCreate: boolean) {
  const s = data.settings;
  const payload: Record<string, unknown> = {
    ownerId: uid,
    repName: truncateStr(s.repName, 120),
    companyName: truncateStr(s.companyName, 160),
    repPhone: truncateStr(s.repPhone, 40),
    defaultDistrict: truncateStr(s.defaultDistrict, 80),
    supervisorWa: truncateStr(s.supervisorWa, 40),
    currency: s.currency === 'USD' ? 'USD' : 'IQD',
    defaultBonus: clampNum(s.defaultBonus, 0, 1000),
    defaultDisc: clampNum(s.defaultDisc, 0, 90),
    dailyVisitTarget: clampNum(s.dailyVisitTarget, 1, 200),
    revisitDays: clampNum(s.revisitDays, 1, 365),
    backupDays: clampNum(s.backupDays, 1, 365),
    lowStockThreshold: clampNum(s.lowStockThreshold, 1, 10000),
    expiryAlertDays: clampNum(s.expiryAlertDays, 1, 365),
    trashRetentionDays: clampNum(s.trashRetentionDays, 1, 365),
    numLocale: s.numLocale === 'ar-EG' ? 'ar-EG' : 'en-US',
    doctorSort: ['default', 'name', 'cls', 'specialty', 'oldest'].includes(s.doctorSort)
      ? s.doctorSort
      : 'default',
    fontSize: s.fontSize === 'large' ? 'large' : 'normal',
    theme: s.theme === 'dark' ? 'dark' : 'light',
    lang: s.lang === 'en' ? 'en' : 'ar',
    offDays: (Array.isArray(s.offDays) ? s.offDays : []).slice(0, 7).map((d) => truncateStr(d, 20)),
    hiddenSpecialties: (Array.isArray(s.hiddenSpecialties) ? s.hiddenSpecialties : [])
      .slice(0, 80)
      .map((sp) => truncateStr(sp, 120)),
    startTab: [
      'home',
      'plan',
      'visits',
      'orders',
      'library',
      'doctors',
      'map',
      'settings',
    ].includes(s.startTab || '')
      ? s.startTab
      : 'home',
    homeSectionOrder: (
      Array.isArray(s.homeSectionOrder) && s.homeSectionOrder.length
        ? s.homeSectionOrder.filter((id) =>
            ['morning', 'kpis', 'plan', 'alerts', 'charts'].includes(id)
          )
        : DEFAULT_HOME_SECTION_ORDER
    ).slice(0, 5),
    colorOptions: (Array.isArray(data.colorOptions) ? data.colorOptions : []).slice(0, 20),
    classOptions: (Array.isArray(data.classOptions) ? data.classOptions : []).slice(0, 20),
    dailySummaryText: truncateStr(data.dailySummaryText, 6000),
    lastBackupDate: truncateStr(data.lastBackupDate, 20),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) payload.createdAt = serverTimestamp();
  return payload;
}

function toDoctorPayload(d: Doctor, uid: string, isCreate: boolean) {
  const id = safeId(d.id);
  const payload: Record<string, unknown> = {
    id,
    ownerId: uid,
    serial: truncateStr(d.serial, 40),
    name: truncateStr(d.name || 'طبيب', 160) || 'طبيب',
    specialty: truncateStr(d.specialty, 120),
    medicalCategory: truncateStr(d.medicalCategory, 120),
    pharmacy: truncateStr(d.pharmacy, 160),
    district: truncateStr(d.district, 80),
    mainStreet: truncateStr(d.mainStreet, 120),
    subStreet: truncateStr(d.subStreet, 120),
    branch: truncateStr(d.branch, 80),
    region: truncateStr(d.region, 300),
    cls: truncateStr(d.cls, 24),
    color: truncateStr(d.color, 40),
    rawType: truncateStr(d.rawType, 80),
    mapLink: truncateStr(d.mapLink, 1000),
    coords: truncateStr(d.coords, 64),
    workPhone: truncateStr(d.workPhone, 40),
    phone: truncateStr(d.phone, 40),
    lastNote: truncateStr(d.lastNote, 2000),
    lastVisit: truncateStr(d.lastVisit, 20),
    visits: clampNum(d.visits, 0, 100000),
    updatedAt: serverTimestamp(),
  };
  if (d.coordsPrecision === 'exact' || d.coordsPrecision === 'approx') {
    payload.coordsPrecision = d.coordsPrecision;
  }
  if (
    d.coordsSource === 'gps' ||
    d.coordsSource === 'google_pin' ||
    d.coordsSource === 'street_fallback' ||
    d.coordsSource === 'manual'
  ) {
    payload.coordsSource = d.coordsSource;
  }
  if (typeof d.coordsAccuracyM === 'number' && Number.isFinite(d.coordsAccuracyM) && d.coordsAccuracyM >= 0) {
    payload.coordsAccuracyM = clampNum(Math.round(d.coordsAccuracyM), 0, 100000);
  }
  if (isCreate) payload.createdAt = serverTimestamp();
  return { id, payload };
}

function toProductPayload(p: Product, uid: string, isCreate: boolean) {
  const id = safeId(p.id);
  const payload: Record<string, unknown> = {
    id,
    ownerId: uid,
    name: truncateStr(p.name || 'صنف', 160) || 'صنف',
    generic: truncateStr(p.generic, 300),
    price: clampNum(p.price, 0, 100000000),
    priceCurrency: p.priceCurrency === 'USD' ? 'USD' : 'IQD',
    target: clampNum(p.target, 0, 1000000),
    stock: clampNum(p.stock, 0, 1000000),
    doses: truncateStr(p.doses, 300),
    samplesPerDose: truncateStr(p.samplesPerDose, 400),
    bonus: truncateStr(p.bonus, 120),
    deal: clampNum(p.deal, 0, 100000000),
    dealCurrency: p.dealCurrency === 'USD' ? 'USD' : 'IQD',
    expiry: truncateStr(p.expiry, 20),
    baseSold: clampNum(p.baseSold, 0, 1000000),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) payload.createdAt = serverTimestamp();
  return { id, payload };
}

function toPlanPayload(e: PlanEntry, uid: string, isCreate: boolean) {
  const id = safeId(e.id);
  const payload: Record<string, unknown> = {
    id,
    ownerId: uid,
    period: ['daily', 'weekly', 'monthly'].includes(e.period) ? e.period : 'daily',
    day: truncateStr(e.day, 40),
    doctorId: truncateStr(e.doctorId, 128),
    doctor: truncateStr(e.doctor || 'طبيب', 160) || 'طبيب',
    product: truncateStr(e.product, 160),
    date: truncateStr(e.date, 20),
    samples: clampNum(e.samples, 0, 10000),
    note: truncateStr(e.note, 1000),
    done: Boolean(e.done),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) payload.createdAt = serverTimestamp();
  return { id, payload };
}

function toVisitPayload(v: Visit, uid: string, isCreate: boolean) {
  const id = safeId(v.id);
  const payload: Record<string, unknown> = {
    id,
    ownerId: uid,
    date: truncateStr(v.date || '2026-01-01', 20) || '2026-01-01',
    doctorId: truncateStr(v.doctorId, 128),
    doctor: truncateStr(v.doctor || 'طبيب', 160) || 'طبيب',
    specialty: truncateStr(v.specialty, 120),
    cls: truncateStr(v.cls, 24),
    region: truncateStr(v.region, 300),
    product: truncateStr(v.product || 'عام', 160) || 'عام',
    samples: clampNum(v.samples, 0, 10000),
    units: clampNum(v.units, 0, 100000),
    notes: truncateStr(v.notes, 2000),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) payload.createdAt = serverTimestamp();
  return { id, payload };
}

function toOrderPayload(o: Order, uid: string, isCreate: boolean) {
  const id = safeId(o.id);
  const payload: Record<string, unknown> = {
    id,
    ownerId: uid,
    pharmacy: truncateStr(o.pharmacy || 'صيدلية', 180) || 'صيدلية',
    product: truncateStr(o.product, 160),
    qty: clampNum(o.qty, 0, 1000000),
    bonus: clampNum(o.bonus, 0, 1000000),
    bonusType: o.bonusType === 'percent' ? 'percent' : 'units',
    price: clampNum(o.price, 0, 100000000),
    currency: o.currency === 'USD' ? 'USD' : 'IQD',
    disc: clampNum(o.disc, 0, 90),
    due: truncateStr(o.due, 20),
    status: o.status === 'مدفوعة' ? 'مدفوعة' : 'آجل',
    notes: truncateStr(o.notes, 1000),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) payload.createdAt = serverTimestamp();
  return { id, payload };
}

function toLibraryPayload(c: LibraryCard, uid: string, isCreate: boolean) {
  const id = safeId(c.id);
  const payload: Record<string, unknown> = {
    id,
    ownerId: uid,
    title: truncateStr(c.title || 'مرجع', 200) || 'مرجع',
    dose: truncateStr(c.dose, 500),
    key: truncateStr(c.key, 3000),
    inter: truncateStr(c.inter, 2000),
    pdf: truncateStr(c.pdf, 1000),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) payload.createdAt = serverTimestamp();
  return { id, payload };
}

function toTrashPayload(t: TrashItem, uid: string) {
  const id = safeId(t.id);
  const payload: Record<string, unknown> = {
    id,
    ownerId: uid,
    type: ['doctor', 'visit', 'order', 'plan', 'product', 'library'].includes(t.type)
      ? t.type
      : 'doctor',
    label: truncateStr(t.label, 240),
    deletedAt: clampNum(t.deletedAt, 0, 9999999999999),
    deletedDate: truncateStr(t.deletedDate, 20),
    payload:
      t.payload && typeof t.payload === 'object'
        ? (JSON.parse(JSON.stringify(t.payload)) as Record<string, unknown>)
        : {},
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  return { id, payload };
}

export async function saveWorkspaceMeta(uid: string, data: WorkspaceData): Promise<void> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    await setDoc(ref, toWorkspacePayload(data, uid, !snap.exists()), { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCloudItem<T extends { id: string }>(
  uid: string,
  sub: 'doctors' | 'products' | 'planEntries' | 'visits' | 'orders' | 'library' | 'trash',
  item: T
): Promise<void> {
  const path = `users/${uid}/${sub}/${safeId(item.id)}`;
  try {
    const ref = doc(db, 'users', uid, sub, safeId(item.id));
    const existing = sub !== 'trash' ? await getDoc(ref) : null;
    const isCreate = !existing || !existing.exists();
    let payload: Record<string, unknown>;
    if (sub === 'doctors') payload = toDoctorPayload(item as unknown as Doctor, uid, isCreate).payload;
    else if (sub === 'products') payload = toProductPayload(item as unknown as Product, uid, isCreate).payload;
    else if (sub === 'planEntries') payload = toPlanPayload(item as unknown as PlanEntry, uid, isCreate).payload;
    else if (sub === 'visits') payload = toVisitPayload(item as unknown as Visit, uid, isCreate).payload;
    else if (sub === 'orders') payload = toOrderPayload(item as unknown as Order, uid, isCreate).payload;
    else if (sub === 'library') payload = toLibraryPayload(item as unknown as LibraryCard, uid, isCreate).payload;
    else payload = toTrashPayload(item as unknown as TrashItem, uid).payload;

    if (sub === 'trash' && !isCreate) return;
    await setDoc(ref, payload, { merge: sub !== 'trash' });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudItem(
  uid: string,
  sub: 'doctors' | 'products' | 'planEntries' | 'visits' | 'orders' | 'library' | 'trash',
  id: string
): Promise<void> {
  const sid = safeId(id);
  const path = `users/${uid}/${sub}/${sid}`;
  try {
    await deleteDoc(doc(db, 'users', uid, sub, sid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCloudWorkspace(uid: string): Promise<Partial<WorkspaceData> | null> {
  const basePath = `users/${uid}`;
  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    const fetchSub = async <T>(
      sub: 'doctors' | 'products' | 'planEntries' | 'visits' | 'orders' | 'library' | 'trash',
      max: number
    ): Promise<T[]> => {
      const q = query(
        collection(db, 'users', uid, sub),
        where('ownerId', '==', uid),
        limit(max)
      );
      const snap = await getDocs(q);
      return snap.docs.map((d) => {
        const raw = d.data();
        const { ownerId: _o, createdAt: _c, updatedAt, ...rest } = raw;
        const ts =
          updatedAt && typeof (updatedAt as { toMillis?: () => number }).toMillis === 'function'
            ? (updatedAt as { toMillis: () => number }).toMillis()
            : 0;
        return { ...rest, id: d.id, ...(ts ? { updatedAtMs: ts } : {}) } as T;
      });
    };

    const [doctors, products, planEntries, visits, orders, library, trash] = await Promise.all([
      fetchSub<Doctor>('doctors', 1000),
      fetchSub<Product>('products', 300),
      fetchSub<PlanEntry>('planEntries', 500),
      fetchSub<Visit>('visits', 1000),
      fetchSub<Order>('orders', 1000),
      fetchSub<LibraryCard>('library', 300),
      fetchSub<TrashItem>('trash', 200),
    ]);

    const userData = userSnap.exists() ? userSnap.data() : null;
    if (!userData && !doctors.length && !products.length && !visits.length && !orders.length) {
      return null;
    }

    return {
      doctors,
      products,
      planEntries,
      visits,
      orders,
      library,
      trash,
      ...(userData
        ? {
            colorOptions: userData.colorOptions,
            classOptions: userData.classOptions,
            dailySummaryText: userData.dailySummaryText || '',
            lastBackupDate: userData.lastBackupDate || '',
            settings: {
              repName: userData.repName || '',
              companyName: userData.companyName || '',
              repPhone: userData.repPhone || '',
              defaultDistrict: userData.defaultDistrict || '',
              supervisorWa: userData.supervisorWa || '',
              currency: userData.currency === 'USD' ? 'USD' : 'IQD',
              defaultBonus: Number(userData.defaultBonus ?? 2),
              defaultDisc: Number(userData.defaultDisc ?? 0),
              dailyVisitTarget: Number(userData.dailyVisitTarget ?? 10),
              revisitDays: Number(userData.revisitDays ?? 14),
              backupDays: Number(userData.backupDays ?? 7),
              lowStockThreshold: Number(userData.lowStockThreshold ?? 10),
              expiryAlertDays: Number(userData.expiryAlertDays ?? 45),
              trashRetentionDays: Number(userData.trashRetentionDays ?? 30),
              numLocale: userData.numLocale === 'ar-EG' ? 'ar-EG' : 'en-US',
              doctorSort: userData.doctorSort || 'default',
              fontSize: userData.fontSize === 'large' ? 'large' : 'normal',
              theme: userData.theme === 'dark' ? 'dark' : 'light',
              lang: userData.lang === 'en' ? 'en' : 'ar',
              offDays: Array.isArray(userData.offDays) ? userData.offDays : ['الجمعة'],
              hiddenSpecialties: Array.isArray(userData.hiddenSpecialties)
                ? userData.hiddenSpecialties
                : [],
              startTab: [
                'home',
                'plan',
                'visits',
                'orders',
                'library',
                'doctors',
                'map',
                'settings',
              ].includes(userData.startTab)
                ? (userData.startTab as TabId)
                : 'home',
              homeSectionOrder:
                Array.isArray(userData.homeSectionOrder) && userData.homeSectionOrder.length
                  ? (userData.homeSectionOrder.filter((id: string) =>
                      ['morning', 'kpis', 'plan', 'alerts', 'charts'].includes(id)
                    ) as HomeSectionId[])
                  : [...DEFAULT_HOME_SECTION_ORDER],
            },
          }
        : {}),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, basePath);
  }
}

export async function pushBatchToCloud(
  uid: string,
  sub: 'doctors' | 'products' | 'planEntries' | 'visits' | 'orders' | 'library' | 'trash',
  items: { id: string }[]
): Promise<void> {
  if (!items.length) return;
  const chunkSize = 200;
  for (let i = 0; i < items.length; i += chunkSize) {
    const slice = items.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    try {
      slice.forEach((item) => {
        let res: { id: string; payload: Record<string, unknown> };
        if (sub === 'doctors') res = toDoctorPayload(item as unknown as Doctor, uid, true);
        else if (sub === 'products') res = toProductPayload(item as unknown as Product, uid, true);
        else if (sub === 'planEntries') res = toPlanPayload(item as unknown as PlanEntry, uid, true);
        else if (sub === 'visits') res = toVisitPayload(item as unknown as Visit, uid, true);
        else if (sub === 'orders') res = toOrderPayload(item as unknown as Order, uid, true);
        else if (sub === 'library') res = toLibraryPayload(item as unknown as LibraryCard, uid, true);
        else res = toTrashPayload(item as unknown as TrashItem, uid);
        batch.set(doc(db, 'users', uid, sub, res.id), res.payload, { merge: sub !== 'trash' });
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/${sub}`);
    }
  }
}
