import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  createInitialWorkspace,
  type AppSettings,
  type ClassOption,
  type ColorOption,
  type Doctor,
  type LibraryCard,
  type Order,
  type PlanEntry,
  type Product,
  type TrashItem,
  type TrashType,
  type Visit,
  type WorkspaceData,
} from '../types';
import { auth, googleProvider, testConnection } from '../lib/firebase';
import {
  deleteCloudItem,
  fetchCloudWorkspace,
  pushBatchToCloud,
  saveCloudItem,
  saveWorkspaceMeta,
} from '../lib/cloudSync';
import { loadLocalWorkspace, saveLocalWorkspace } from '../lib/localDb';
import { getLocalToday, makeId } from '../lib/utils';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

type SyncStatus = 'local' | 'syncing' | 'synced' | 'offline' | 'error';

interface WorkspaceContextValue {
  data: WorkspaceData;
  ready: boolean;
  user: User | null;
  authReady: boolean;
  isOnline: boolean;
  syncStatus: SyncStatus;
  toast: string | null;
  showToast: (msg: string) => void;
  hasUnsavedDraft: boolean;
  setDraftDirty: (key: string, dirty: boolean) => void;
  signInWithGoogle: () => Promise<void>;
  signOutCloud: () => Promise<void>;
  syncNow: () => Promise<void>;
  // CRUD operations (offline-first + auto cloud sync)
  upsertDoctor: (doc: Doctor) => void;
  deleteDoctor: (id: string) => void;
  importDoctors: (incoming: Doctor[], mode: 'merge' | 'replace') => void;
  clearAllDoctors: () => void;
  upsertProduct: (prod: Product) => void;
  deleteProduct: (id: string) => void;
  upsertPlanEntry: (entry: PlanEntry) => void;
  deletePlanEntry: (id: string) => void;
  addVisit: (visit: Visit) => void;
  deleteVisit: (id: string, restoreStock: boolean) => void;
  upsertOrder: (order: Order) => void;
  deleteOrder: (id: string) => void;
  upsertLibraryCard: (card: LibraryCard) => void;
  deleteLibraryCard: (id: string) => void;
  restoreTrashItem: (trashId: string) => void;
  deleteTrashItem: (trashId: string) => void;
  emptyTrash: () => void;
  updateSettings: (partial: Partial<AppSettings>) => void;
  setColorOptions: (opts: ColorOption[]) => void;
  setClassOptions: (opts: ClassOption[]) => void;
  setDailySummaryText: (text: string) => void;
  markBackupDone: () => void;
  importJsonWorkspace: (incoming: Partial<WorkspaceData>, mode: 'merge' | 'replace') => void;
  resetAllData: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function mergeById<T extends { id: string }>(local: T[], remote: T[]): T[] {
  const map = new Map<string, T>();
  remote.forEach((item) => {
    if (item?.id) map.set(item.id, item);
  });
  local.forEach((item) => {
    if (item?.id && !map.has(item.id)) map.set(item.id, item);
  });
  return Array.from(map.values());
}

function buildTombstoneMap(trash: TrashItem[], type: TrashType): Map<string, number> {
  const map = new Map<string, number>();
  trash.forEach((t) => {
    if (t.type !== type) return;
    const origId = typeof t.payload?.id === 'string' ? t.payload.id : '';
    if (!origId) return;
    const prev = map.get(origId) || 0;
    if (t.deletedAt > prev) map.set(origId, t.deletedAt);
  });
  return map;
}

function mergeByFreshness<T extends { id: string; updatedAtMs?: number }>(
  local: T[],
  remote: T[],
  tombstones: Map<string, number>
): { merged: T[]; toPush: T[]; toDeleteRemote: string[] } {
  const map = new Map<string, T>();
  const toPush: T[] = [];
  const toDeleteRemote: string[] = [];

  remote.forEach((item) => {
    if (!item?.id) return;
    const delAt = tombstones.get(item.id) || 0;
    const remTs = Number(item.updatedAtMs || 0);
    if (delAt > 0 && delAt >= remTs) {
      toDeleteRemote.push(item.id);
      return;
    }
    map.set(item.id, item);
  });

  local.forEach((item) => {
    if (!item?.id) return;
    const delAt = tombstones.get(item.id) || 0;
    const locTs = Number(item.updatedAtMs || 0);
    if (delAt > 0 && delAt >= locTs) return;

    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
      toPush.push(item);
      return;
    }
    const remTs = Number(existing.updatedAtMs || 0);
    if (locTs > remTs) {
      map.set(item.id, item);
      toPush.push(item);
    }
  });

  return { merged: Array.from(map.values()), toPush, toDeleteRemote };
}

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<WorkspaceData>(() => createInitialWorkspace());
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [toast, setToast] = useState<string | null>(null);
  const [hasUnsavedDraft, setHasUnsavedDraft] = useState(false);
  const dirtyKeysRef = useRef<Set<string>>(new Set());
  const isOnline = useOnlineStatus();
  const toastTimer = useRef<number | null>(null);
  const metaSaveTimer = useRef<number | null>(null);
  const dataRef = useRef(data);
  const userRef = useRef<User | null>(null);
  dataRef.current = data;
  userRef.current = user;

  const setDraftDirty = useCallback((key: string, dirty: boolean) => {
    const next = dirtyKeysRef.current;
    if (dirty) next.add(key);
    else next.delete(key);
    setHasUnsavedDraft(next.size > 0);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2900);
  }, []);

  // Load IndexedDB immediately on startup (instant offline launch!)
  useEffect(() => {
    let active = true;
    void loadLocalWorkspace().then((loaded) => {
      if (!active) return;
      const keepDays = Math.min(365, Math.max(1, Number(loaded.settings.trashRetentionDays || 30)));
      const cutoff = Date.now() - keepDays * 86400000;
      const cleanedTrash = loaded.trash.filter((t) => Number(t.deletedAt || 0) >= cutoff);
      const next = { ...loaded, trash: cleanedTrash };
      setData(next);
      setReady(true);
    });
    void testConnection();
    return () => {
      active = false;
    };
  }, []);

  // Persist to IndexedDB whenever state updates (after initial hydration)
  useEffect(() => {
    if (!ready) return;
    void saveLocalWorkspace(data);
  }, [data, ready]);

  // Apply theme, direction, language, and font size to <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', data.settings.theme === 'dark');
    root.setAttribute('lang', data.settings.lang);
    root.setAttribute('dir', data.settings.lang === 'en' ? 'ltr' : 'rtl');
    root.setAttribute('data-font', data.settings.fontSize === 'large' ? 'large' : 'normal');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', data.settings.theme === 'dark' ? '#0b1220' : '#0f766e');
    }
  }, [data.settings.theme, data.settings.lang, data.settings.fontSize]);

  // Sync status reflects offline state cleanly
  useEffect(() => {
    if (!user) {
      setSyncStatus(isOnline ? 'local' : 'offline');
    } else if (!isOnline) {
      setSyncStatus('offline');
    }
  }, [isOnline, user]);

  const scheduleMetaSync = useCallback((nextData: WorkspaceData) => {
    const u = userRef.current;
    if (!u) return;
    if (metaSaveTimer.current) window.clearTimeout(metaSaveTimer.current);
    metaSaveTimer.current = window.setTimeout(() => {
      setSyncStatus('syncing');
      saveWorkspaceMeta(u.uid, nextData)
        .then(() => setSyncStatus(navigator.onLine ? 'synced' : 'offline'))
        .catch(() => setSyncStatus('error'));
    }, 900);
  }, []);

  const syncWithCloud = useCallback(
    async (u: User, silent = false) => {
      if (!navigator.onLine) {
        setSyncStatus('offline');
        if (!silent) showToast('أنت بدون إنترنت — ستُزامَن بياناتك تلقائياً عند توفر الاتصال.');
        return;
      }
      setSyncStatus('syncing');
      try {
        const remote = await fetchCloudWorkspace(u.uid);
        const current = dataRef.current;

        if (!remote) {
          // First time signing in: push existing local records up cleanly
          await saveWorkspaceMeta(u.uid, current);
          await Promise.all([
            pushBatchToCloud(u.uid, 'doctors', current.doctors),
            pushBatchToCloud(u.uid, 'products', current.products),
            pushBatchToCloud(u.uid, 'planEntries', current.planEntries),
            pushBatchToCloud(u.uid, 'visits', current.visits),
            pushBatchToCloud(u.uid, 'orders', current.orders),
            pushBatchToCloud(u.uid, 'library', current.library),
            pushBatchToCloud(u.uid, 'trash', current.trash),
          ]);
          setSyncStatus('synced');
          if (!silent) showToast('تم رفع بياناتك المحلية إلى حسابك السحابي بنجاح.');
          return;
        }

        // Smart conflict-safe merge: pick newer updatedAtMs and honor trash tombstones across devices
        const mergedTrash = mergeById(current.trash, remote.trash || []);
        const docMerge = mergeByFreshness(
          current.doctors,
          remote.doctors || [],
          buildTombstoneMap(mergedTrash, 'doctor')
        );
        const prodMerge = mergeByFreshness(
          current.products,
          remote.products || [],
          buildTombstoneMap(mergedTrash, 'product')
        );
        const planMerge = mergeByFreshness(
          current.planEntries,
          remote.planEntries || [],
          buildTombstoneMap(mergedTrash, 'plan')
        );
        const visitMerge = mergeByFreshness(
          current.visits,
          remote.visits || [],
          buildTombstoneMap(mergedTrash, 'visit')
        );
        const orderMerge = mergeByFreshness(
          current.orders,
          remote.orders || [],
          buildTombstoneMap(mergedTrash, 'order')
        );
        const libMerge = mergeByFreshness(
          current.library,
          remote.library || [],
          buildTombstoneMap(mergedTrash, 'library')
        );

        const merged: WorkspaceData = {
          doctors: docMerge.merged,
          products: prodMerge.merged,
          planEntries: planMerge.merged,
          visits: visitMerge.merged,
          orders: orderMerge.merged,
          library: libMerge.merged,
          trash: mergedTrash,
          colorOptions:
            remote.colorOptions && remote.colorOptions.length
              ? remote.colorOptions
              : current.colorOptions,
          classOptions:
            remote.classOptions && remote.classOptions.length
              ? remote.classOptions
              : current.classOptions,
          dailySummaryText: remote.dailySummaryText || current.dailySummaryText,
          lastBackupDate: remote.lastBackupDate || current.lastBackupDate,
          settings: remote.settings ? { ...current.settings, ...remote.settings } : current.settings,
        };

        const remTrashIds = new Set((remote.trash || []).map((x) => x.id));
        const newTrashToPush = current.trash.filter((x) => !remTrashIds.has(x.id));

        await Promise.all([
          pushBatchToCloud(u.uid, 'doctors', docMerge.toPush),
          pushBatchToCloud(u.uid, 'products', prodMerge.toPush),
          pushBatchToCloud(u.uid, 'planEntries', planMerge.toPush),
          pushBatchToCloud(u.uid, 'visits', visitMerge.toPush),
          pushBatchToCloud(u.uid, 'orders', orderMerge.toPush),
          pushBatchToCloud(u.uid, 'library', libMerge.toPush),
          pushBatchToCloud(u.uid, 'trash', newTrashToPush),
          ...docMerge.toDeleteRemote.map((id) => deleteCloudItem(u.uid, 'doctors', id)),
          ...prodMerge.toDeleteRemote.map((id) => deleteCloudItem(u.uid, 'products', id)),
          ...planMerge.toDeleteRemote.map((id) => deleteCloudItem(u.uid, 'planEntries', id)),
          ...visitMerge.toDeleteRemote.map((id) => deleteCloudItem(u.uid, 'visits', id)),
          ...orderMerge.toDeleteRemote.map((id) => deleteCloudItem(u.uid, 'orders', id)),
          ...libMerge.toDeleteRemote.map((id) => deleteCloudItem(u.uid, 'library', id)),
        ]);

        setData(merged);
        setSyncStatus('synced');
        if (!silent) showToast('تمت مزامنة بياناتك وحل أي تعارض تلقائياً.');
      } catch (err) {
        console.error('Sync failed:', err);
        setSyncStatus('error');
        if (!silent) showToast('تعذرت المزامنة السحابية حالياً — بياناتك محفوظة محلياً.');
      }
    },
    [showToast]
  );

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Auto-sync once when ready + signed in + online
  const initialCloudSyncDone = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || !authReady || !user || !isOnline) return;
    if (initialCloudSyncDone.current === user.uid) return;
    initialCloudSyncDone.current = user.uid;
    void syncWithCloud(user, true);
  }, [ready, authReady, user, isOnline, syncWithCloud]);

  const signInWithGoogle = useCallback(async () => {
    if (!navigator.onLine) {
      showToast('الاتصال بالإنترنت مطلوب لتسجيل الدخول أول مرة.');
      return;
    }
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user) {
        initialCloudSyncDone.current = cred.user.uid;
        await syncWithCloud(cred.user, false);
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') return;
      showToast('تعذر تسجيل الدخول بحساب Google.');
    }
  }, [showToast, syncWithCloud]);

  const signOutCloud = useCallback(async () => {
    await signOut(auth);
    initialCloudSyncDone.current = null;
    setSyncStatus('local');
    showToast('تم تسجيل الخروج. تبقى بياناتك محفوظة محلياً على هذا الجهاز.');
  }, [showToast]);

  const syncNow = useCallback(async () => {
    if (!user) {
      showToast('سجّل الدخول بحساب Google أولاً لتفعيل المزامنة السحابية.');
      return;
    }
    await syncWithCloud(user, false);
  }, [user, syncWithCloud, showToast]);

  // Helper to push single item change safely
  const cloudSave = useCallback(
    (
      sub: 'doctors' | 'products' | 'planEntries' | 'visits' | 'orders' | 'library' | 'trash',
      item: { id: string }
    ) => {
      const u = userRef.current;
      if (!u) return;
      saveCloudItem(u.uid, sub, item)
        .then(() => {
          if (navigator.onLine) setSyncStatus('synced');
        })
        .catch(() => setSyncStatus('error'));
    },
    []
  );

  const cloudDelete = useCallback(
    (
      sub: 'doctors' | 'products' | 'planEntries' | 'visits' | 'orders' | 'library' | 'trash',
      id: string
    ) => {
      const u = userRef.current;
      if (!u) return;
      deleteCloudItem(u.uid, sub, id).catch(() => setSyncStatus('error'));
    },
    []
  );

  const makeTrashEntry = (type: TrashType, label: string, payload: unknown): TrashItem => ({
    id: makeId('tr'),
    type,
    label,
    deletedAt: Date.now(),
    deletedDate: getLocalToday(),
    payload: payload as Record<string, unknown>,
  });

  // --- CRUD Actions ---
  const upsertDoctor = useCallback(
    (docItem: Doctor) => {
      const stamped: Doctor = { ...docItem, updatedAtMs: Date.now() };
      setData((prev) => {
        const exists = prev.doctors.some((d) => d.id === stamped.id);
        const doctors = exists
          ? prev.doctors.map((d) => (d.id === stamped.id ? stamped : d))
          : [stamped, ...prev.doctors];
        return { ...prev, doctors };
      });
      cloudSave('doctors', stamped);
    },
    [cloudSave]
  );

  const deleteDoctor = useCallback(
    (id: string) => {
      const target = dataRef.current.doctors.find((d) => d.id === id);
      if (!target) return;
      const tr = makeTrashEntry('doctor', target.name, target);
      setData((prev) => ({
        ...prev,
        doctors: prev.doctors.filter((d) => d.id !== id),
        trash: [tr, ...prev.trash],
      }));
      cloudDelete('doctors', id);
      cloudSave('trash', tr);
    },
    [cloudDelete, cloudSave]
  );

  const importDoctors = useCallback(
    (incoming: Doctor[], mode: 'merge' | 'replace') => {
      const u = userRef.current;
      const now = Date.now();
      const stampedIncoming = incoming.map((d) => ({ ...d, updatedAtMs: now }));
      if (mode === 'replace') {
        const oldDocs = dataRef.current.doctors;
        setData((prev) => ({ ...prev, doctors: stampedIncoming }));
        if (u) {
          void Promise.all(oldDocs.map((d) => deleteCloudItem(u.uid, 'doctors', d.id))).catch(() => {});
          void pushBatchToCloud(u.uid, 'doctors', stampedIncoming).catch(() => {});
        }
        return;
      }

      const toSync: Doctor[] = [];
      setData((prev) => {
        const nextDocs = [...prev.doctors];
        stampedIncoming.forEach((item) => {
          const exIdx = nextDocs.findIndex(
            (d) =>
              d.name.trim() === item.name.trim() &&
              (!item.pharmacy || (d.pharmacy || '').trim() === item.pharmacy.trim())
          );
          if (exIdx >= 0) {
            const updated: Doctor = { ...nextDocs[exIdx], updatedAtMs: now };
            (
              [
                'specialty',
                'medicalCategory',
                'pharmacy',
                'cls',
                'mapLink',
                'coords',
                'coordsPrecision',
                'coordsSource',
                'color',
                'workPhone',
                'phone',
                'region',
                'mainStreet',
                'subStreet',
                'district',
                'lastNote',
              ] as const
            ).forEach((k) => {
              const val = item[k];
              if (val !== undefined && val !== '') {
                (updated as unknown as Record<string, unknown>)[k] = val;
              }
            });
            if (typeof item.coordsAccuracyM === 'number' && Number.isFinite(item.coordsAccuracyM)) {
              updated.coordsAccuracyM = item.coordsAccuracyM;
            }
            nextDocs[exIdx] = updated;
            toSync.push(updated);
          } else {
            nextDocs.push(item);
            toSync.push(item);
          }
        });
        return { ...prev, doctors: nextDocs };
      });

      if (u && toSync.length) {
        void pushBatchToCloud(u.uid, 'doctors', toSync).catch(() => {});
      }
    },
    []
  );

  const clearAllDoctors = useCallback(() => {
    const oldDocs = dataRef.current.doctors;
    setData((prev) => ({ ...prev, doctors: [] }));
    const u = userRef.current;
    if (u) {
      void Promise.all(oldDocs.map((d) => deleteCloudItem(u.uid, 'doctors', d.id))).catch(() => {});
    }
  }, []);

  const upsertProduct = useCallback(
    (prod: Product) => {
      const stamped: Product = { ...prod, updatedAtMs: Date.now() };
      setData((prev) => {
        const exists = prev.products.some((p) => p.id === stamped.id);
        const products = exists
          ? prev.products.map((p) => (p.id === stamped.id ? stamped : p))
          : [...prev.products, stamped];
        return { ...prev, products };
      });
      cloudSave('products', stamped);
    },
    [cloudSave]
  );

  const deleteProduct = useCallback(
    (id: string) => {
      const target = dataRef.current.products.find((p) => p.id === id);
      if (!target) return;
      const tr = makeTrashEntry('product', target.name, target);
      setData((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== id),
        trash: [tr, ...prev.trash],
      }));
      cloudDelete('products', id);
      cloudSave('trash', tr);
    },
    [cloudDelete, cloudSave]
  );

  const upsertPlanEntry = useCallback(
    (entry: PlanEntry) => {
      const stamped: PlanEntry = { ...entry, updatedAtMs: Date.now() };
      setData((prev) => {
        const exists = prev.planEntries.some((p) => p.id === stamped.id);
        const planEntries = exists
          ? prev.planEntries.map((p) => (p.id === stamped.id ? stamped : p))
          : [stamped, ...prev.planEntries];
        return { ...prev, planEntries };
      });
      cloudSave('planEntries', stamped);
    },
    [cloudSave]
  );

  const deletePlanEntry = useCallback(
    (id: string) => {
      const target = dataRef.current.planEntries.find((p) => p.id === id);
      if (!target) return;
      const tr = makeTrashEntry('plan', target.doctor, target);
      setData((prev) => ({
        ...prev,
        planEntries: prev.planEntries.filter((p) => p.id !== id),
        trash: [tr, ...prev.trash],
      }));
      cloudDelete('planEntries', id);
      cloudSave('trash', tr);
    },
    [cloudDelete, cloudSave]
  );

  const addVisit = useCallback(
    (visit: Visit) => {
      const now = Date.now();
      const stampedVisit: Visit = { ...visit, updatedAtMs: now };
      let updatedDoc: Doctor | null = null;
      let updatedProd: Product | null = null;
      setData((prev) => {
        const doctors = prev.doctors.map((d) => {
          if (d.id === stampedVisit.doctorId || d.name === stampedVisit.doctor) {
            const isNewerOrEqual = !d.lastVisit || stampedVisit.date >= d.lastVisit;
            const nextDoc: Doctor = {
              ...d,
              lastVisit: isNewerOrEqual ? stampedVisit.date : d.lastVisit,
              visits: Number(d.visits || 0) + 1,
              lastNote:
                isNewerOrEqual && stampedVisit.notes?.trim()
                  ? stampedVisit.notes.trim()
                  : d.lastNote,
              updatedAtMs: now,
            };
            updatedDoc = nextDoc;
            return nextDoc;
          }
          return d;
        });

        const products = prev.products.map((p) => {
          if (p.name === stampedVisit.product && stampedVisit.samples > 0) {
            const nextProd: Product = {
              ...p,
              stock: Math.max(0, Number(p.stock || 0) - stampedVisit.samples),
              updatedAtMs: now,
            };
            updatedProd = nextProd;
            return nextProd;
          }
          return p;
        });

        return {
          ...prev,
          visits: [stampedVisit, ...prev.visits],
          doctors,
          products,
        };
      });

      cloudSave('visits', stampedVisit);
      if (updatedDoc) cloudSave('doctors', updatedDoc);
      if (updatedProd) cloudSave('products', updatedProd);
    },
    [cloudSave]
  );

  const deleteVisit = useCallback(
    (id: string, restoreStock: boolean) => {
      const target = dataRef.current.visits.find((v) => v.id === id);
      if (!target) return;
      const tr = makeTrashEntry('visit', `${target.doctor} (${target.date})`, target);
      const now = Date.now();
      let updatedProd: Product | null = null;
      let updatedDoc: Doctor | null = null;
      setData((prev) => {
        const remainingVisits = prev.visits.filter((v) => v.id !== id);
        const doctors = prev.doctors.map((d) => {
          if (d.id === target.doctorId || d.name === target.doctor) {
            const docVisits = remainingVisits.filter(
              (v) => v.doctorId === d.id || v.doctor === d.name
            );
            const latestDate = docVisits.reduce(
              (max, v) => (v.date > max ? v.date : max),
              ''
            );
            const nextDoc: Doctor = {
              ...d,
              visits: Math.max(0, Number(d.visits || 0) - 1),
              lastVisit: d.lastVisit === target.date ? latestDate : d.lastVisit,
              updatedAtMs: now,
            };
            updatedDoc = nextDoc;
            return nextDoc;
          }
          return d;
        });
        const products =
          restoreStock && target.samples > 0
            ? prev.products.map((p) => {
                if (p.name === target.product) {
                  const nextProd: Product = {
                    ...p,
                    stock: Number(p.stock || 0) + target.samples,
                    updatedAtMs: now,
                  };
                  updatedProd = nextProd;
                  return nextProd;
                }
                return p;
              })
            : prev.products;
        return {
          ...prev,
          visits: remainingVisits,
          doctors,
          products,
          trash: [tr, ...prev.trash],
        };
      });
      cloudDelete('visits', id);
      cloudSave('trash', tr);
      if (updatedProd) cloudSave('products', updatedProd);
      if (updatedDoc) cloudSave('doctors', updatedDoc);
    },
    [cloudDelete, cloudSave]
  );

  const upsertOrder = useCallback(
    (order: Order) => {
      const stamped: Order = { ...order, updatedAtMs: Date.now() };
      setData((prev) => {
        const exists = prev.orders.some((o) => o.id === stamped.id);
        const orders = exists
          ? prev.orders.map((o) => (o.id === stamped.id ? stamped : o))
          : [stamped, ...prev.orders];
        return { ...prev, orders };
      });
      cloudSave('orders', stamped);
    },
    [cloudSave]
  );

  const deleteOrder = useCallback(
    (id: string) => {
      const target = dataRef.current.orders.find((o) => o.id === id);
      if (!target) return;
      const tr = makeTrashEntry('order', `${target.pharmacy} — ${target.product || ''}`, target);
      setData((prev) => ({
        ...prev,
        orders: prev.orders.filter((o) => o.id !== id),
        trash: [tr, ...prev.trash],
      }));
      cloudDelete('orders', id);
      cloudSave('trash', tr);
    },
    [cloudDelete, cloudSave]
  );

  const upsertLibraryCard = useCallback(
    (card: LibraryCard) => {
      const stamped: LibraryCard = { ...card, updatedAtMs: Date.now() };
      setData((prev) => {
        const exists = prev.library.some((c) => c.id === stamped.id);
        const library = exists
          ? prev.library.map((c) => (c.id === stamped.id ? stamped : c))
          : [stamped, ...prev.library];
        return { ...prev, library };
      });
      cloudSave('library', stamped);
    },
    [cloudSave]
  );

  const deleteLibraryCard = useCallback(
    (id: string) => {
      const target = dataRef.current.library.find((c) => c.id === id);
      if (!target) return;
      const tr = makeTrashEntry('library', target.title, target);
      setData((prev) => ({
        ...prev,
        library: prev.library.filter((c) => c.id !== id),
        trash: [tr, ...prev.trash],
      }));
      cloudDelete('library', id);
      cloudSave('trash', tr);
    },
    [cloudDelete, cloudSave]
  );

  const restoreTrashItem = useCallback(
    (trashId: string) => {
      const item = dataRef.current.trash.find((t) => t.id === trashId);
      if (!item || !item.payload) return;
      const p = item.payload as { id?: string };
      const restoredId = p.id || makeId(item.type);
      const now = Date.now();

      setData((prev) => {
        const next: WorkspaceData = {
          ...prev,
          trash: prev.trash.filter((t) => t.id !== trashId),
        };
        if (item.type === 'doctor') next.doctors = [{ ...(item.payload as unknown as Doctor), id: restoredId, updatedAtMs: now }, ...prev.doctors];
        else if (item.type === 'visit') next.visits = [{ ...(item.payload as unknown as Visit), id: restoredId, updatedAtMs: now }, ...prev.visits];
        else if (item.type === 'order') next.orders = [{ ...(item.payload as unknown as Order), id: restoredId, updatedAtMs: now }, ...prev.orders];
        else if (item.type === 'plan') next.planEntries = [{ ...(item.payload as unknown as PlanEntry), id: restoredId, updatedAtMs: now }, ...prev.planEntries];
        else if (item.type === 'product') next.products = [...prev.products, { ...(item.payload as unknown as Product), id: restoredId, updatedAtMs: now }];
        else if (item.type === 'library') next.library = [{ ...(item.payload as unknown as LibraryCard), id: restoredId, updatedAtMs: now }, ...prev.library];
        return next;
      });

      cloudDelete('trash', trashId);
      const subMap: Record<TrashType, 'doctors' | 'visits' | 'orders' | 'planEntries' | 'products' | 'library'> = {
        doctor: 'doctors',
        visit: 'visits',
        order: 'orders',
        plan: 'planEntries',
        product: 'products',
        library: 'library',
      };
      cloudSave(subMap[item.type], { ...(item.payload as Record<string, unknown>), id: restoredId });
      showToast(`تم استرداد: ${item.label}`);
    },
    [cloudDelete, cloudSave, showToast]
  );

  const deleteTrashItem = useCallback(
    (trashId: string) => {
      setData((prev) => ({
        ...prev,
        trash: prev.trash.filter((t) => t.id !== trashId),
      }));
      cloudDelete('trash', trashId);
    },
    [cloudDelete]
  );

  const emptyTrash = useCallback(() => {
    const ids = dataRef.current.trash.map((t) => t.id);
    setData((prev) => ({ ...prev, trash: [] }));
    ids.forEach((id) => cloudDelete('trash', id));
  }, [cloudDelete]);

  const updateSettings = useCallback(
    (partial: Partial<AppSettings>) => {
      setData((prev) => {
        const next: WorkspaceData = {
          ...prev,
          settings: { ...prev.settings, ...partial },
        };
        scheduleMetaSync(next);
        return next;
      });
    },
    [scheduleMetaSync]
  );

  const setColorOptions = useCallback(
    (colorOptions: ColorOption[]) => {
      setData((prev) => {
        const next = { ...prev, colorOptions };
        scheduleMetaSync(next);
        return next;
      });
    },
    [scheduleMetaSync]
  );

  const setClassOptions = useCallback(
    (classOptions: ClassOption[]) => {
      setData((prev) => {
        const next = { ...prev, classOptions };
        scheduleMetaSync(next);
        return next;
      });
    },
    [scheduleMetaSync]
  );

  const setDailySummaryText = useCallback(
    (dailySummaryText: string) => {
      setData((prev) => {
        const next = { ...prev, dailySummaryText };
        scheduleMetaSync(next);
        return next;
      });
    },
    [scheduleMetaSync]
  );

  const markBackupDone = useCallback(() => {
    const today = getLocalToday();
    setData((prev) => {
      const next = { ...prev, lastBackupDate: today };
      scheduleMetaSync(next);
      return next;
    });
  }, [scheduleMetaSync]);

  const importJsonWorkspace = useCallback(
    (incoming: Partial<WorkspaceData>, mode: 'merge' | 'replace') => {
      const normalize = <T extends { id?: string | number }>(arr: T[] | undefined, prefix: string) =>
        (Array.isArray(arr) ? arr : []).map((item) => ({
          ...item,
          id: item.id !== undefined ? String(item.id).replace(/[^a-zA-Z0-9_-]/g, '') || makeId(prefix) : makeId(prefix),
        }));

      const base = createInitialWorkspace();
      const incDoctors = normalize(incoming.doctors, 'doc') as Doctor[];
      const incProducts = normalize(incoming.products, 'prod') as Product[];
      const incPlan = normalize(incoming.planEntries, 'pl') as PlanEntry[];
      const incVisits = normalize(incoming.visits, 'vis') as Visit[];
      const incOrders = normalize(incoming.orders, 'ord').map((o) => ({
        ...o,
        currency: (o as Order).currency === 'USD' ? 'USD' : 'IQD',
      })) as Order[];
      const incLib = normalize(incoming.library, 'lib') as LibraryCard[];
      const incTrash = normalize(incoming.trash, 'tr') as TrashItem[];

      setData((prev) => {
        const next: WorkspaceData =
          mode === 'replace'
            ? {
                ...base,
                doctors: incDoctors,
                products: incProducts,
                planEntries: incPlan,
                visits: incVisits,
                orders: incOrders,
                library: incLib,
                trash: incTrash,
                colorOptions:
                  Array.isArray(incoming.colorOptions) && incoming.colorOptions.length
                    ? incoming.colorOptions
                    : prev.colorOptions,
                classOptions:
                  Array.isArray(incoming.classOptions) && incoming.classOptions.length
                    ? incoming.classOptions
                    : prev.classOptions,
                dailySummaryText:
                  typeof incoming.dailySummaryText === 'string'
                    ? incoming.dailySummaryText
                    : '',
                lastBackupDate:
                  typeof incoming.lastBackupDate === 'string'
                    ? incoming.lastBackupDate
                    : prev.lastBackupDate,
                settings: incoming.settings
                  ? { ...base.settings, ...incoming.settings }
                  : prev.settings,
              }
            : {
                doctors: mergeById(prev.doctors, incDoctors),
                products: mergeById(prev.products, incProducts),
                planEntries: mergeById(prev.planEntries, incPlan),
                visits: mergeById(prev.visits, incVisits),
                orders: mergeById(prev.orders, incOrders),
                library: mergeById(prev.library, incLib),
                trash: mergeById(prev.trash, incTrash),
                colorOptions:
                  Array.isArray(incoming.colorOptions) && incoming.colorOptions.length
                    ? incoming.colorOptions
                    : prev.colorOptions,
                classOptions:
                  Array.isArray(incoming.classOptions) && incoming.classOptions.length
                    ? incoming.classOptions
                    : prev.classOptions,
                dailySummaryText: incoming.dailySummaryText || prev.dailySummaryText,
                lastBackupDate: incoming.lastBackupDate || prev.lastBackupDate,
                settings: incoming.settings
                  ? { ...prev.settings, ...incoming.settings }
                  : prev.settings,
              };
        scheduleMetaSync(next);
        const u = userRef.current;
        if (u) {
          void Promise.all([
            pushBatchToCloud(u.uid, 'doctors', next.doctors),
            pushBatchToCloud(u.uid, 'products', next.products),
            pushBatchToCloud(u.uid, 'planEntries', next.planEntries),
            pushBatchToCloud(u.uid, 'visits', next.visits),
            pushBatchToCloud(u.uid, 'orders', next.orders),
            pushBatchToCloud(u.uid, 'library', next.library),
            pushBatchToCloud(u.uid, 'trash', next.trash),
          ]).catch(() => {});
        }
        return next;
      });
    },
    [scheduleMetaSync]
  );

  const resetAllData = useCallback(() => {
    const fresh = createInitialWorkspace();
    const prev = dataRef.current;
    setData(fresh);
    const u = userRef.current;
    if (u) {
      void saveWorkspaceMeta(u.uid, fresh).catch(() => {});
      void Promise.all([
        ...prev.doctors.map((x) => deleteCloudItem(u.uid, 'doctors', x.id)),
        ...prev.products.map((x) => deleteCloudItem(u.uid, 'products', x.id)),
        ...prev.planEntries.map((x) => deleteCloudItem(u.uid, 'planEntries', x.id)),
        ...prev.visits.map((x) => deleteCloudItem(u.uid, 'visits', x.id)),
        ...prev.orders.map((x) => deleteCloudItem(u.uid, 'orders', x.id)),
        ...prev.library.map((x) => deleteCloudItem(u.uid, 'library', x.id)),
        ...prev.trash.map((x) => deleteCloudItem(u.uid, 'trash', x.id)),
      ]).catch(() => {});
    }
  }, []);

  return (
    <WorkspaceContext.Provider
      value={{
        data,
        ready,
        user,
        authReady,
        isOnline,
        syncStatus,
        toast,
        showToast,
        hasUnsavedDraft,
        setDraftDirty,
        signInWithGoogle,
        signOutCloud,
        syncNow,
        upsertDoctor,
        deleteDoctor,
        importDoctors,
        clearAllDoctors,
        upsertProduct,
        deleteProduct,
        upsertPlanEntry,
        deletePlanEntry,
        addVisit,
        deleteVisit,
        upsertOrder,
        deleteOrder,
        upsertLibraryCard,
        deleteLibraryCard,
        restoreTrashItem,
        deleteTrashItem,
        emptyTrash,
        updateSettings,
        setColorOptions,
        setClassOptions,
        setDailySummaryText,
        markBackupDone,
        importJsonWorkspace,
        resetAllData,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
};

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
