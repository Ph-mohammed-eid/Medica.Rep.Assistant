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

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<WorkspaceData>(() => createInitialWorkspace());
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [toast, setToast] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const toastTimer = useRef<number | null>(null);
  const metaSaveTimer = useRef<number | null>(null);
  const dataRef = useRef(data);
  const userRef = useRef<User | null>(null);
  dataRef.current = data;
  userRef.current = user;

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

        // Smart non-destructive merge: keep cloud records + add any new local records
        const merged: WorkspaceData = {
          doctors: mergeById(current.doctors, remote.doctors || []),
          products: mergeById(current.products, remote.products || []),
          planEntries: mergeById(current.planEntries, remote.planEntries || []),
          visits: mergeById(current.visits, remote.visits || []),
          orders: mergeById(current.orders, remote.orders || []),
          library: mergeById(current.library, remote.library || []),
          trash: mergeById(current.trash, remote.trash || []),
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

        // Push only local-only items missing in cloud
        const diff = <T extends { id: string }>(local: T[], rem: T[] = []) => {
          const ids = new Set(rem.map((x) => x.id));
          return local.filter((x) => !ids.has(x.id));
        };

        await Promise.all([
          pushBatchToCloud(u.uid, 'doctors', diff(current.doctors, remote.doctors)),
          pushBatchToCloud(u.uid, 'products', diff(current.products, remote.products)),
          pushBatchToCloud(u.uid, 'planEntries', diff(current.planEntries, remote.planEntries)),
          pushBatchToCloud(u.uid, 'visits', diff(current.visits, remote.visits)),
          pushBatchToCloud(u.uid, 'orders', diff(current.orders, remote.orders)),
          pushBatchToCloud(u.uid, 'library', diff(current.library, remote.library)),
          pushBatchToCloud(u.uid, 'trash', diff(current.trash, remote.trash)),
        ]);

        setData(merged);
        setSyncStatus('synced');
        if (!silent) showToast('تمت مزامنة بياناتك مع السحابة.');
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
      setData((prev) => {
        const exists = prev.doctors.some((d) => d.id === docItem.id);
        const doctors = exists
          ? prev.doctors.map((d) => (d.id === docItem.id ? docItem : d))
          : [docItem, ...prev.doctors];
        return { ...prev, doctors };
      });
      cloudSave('doctors', docItem);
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
      if (mode === 'replace') {
        const oldDocs = dataRef.current.doctors;
        setData((prev) => ({ ...prev, doctors: incoming }));
        if (u) {
          void Promise.all(oldDocs.map((d) => deleteCloudItem(u.uid, 'doctors', d.id))).catch(() => {});
          void pushBatchToCloud(u.uid, 'doctors', incoming).catch(() => {});
        }
        return;
      }

      const toSync: Doctor[] = [];
      setData((prev) => {
        const nextDocs = [...prev.doctors];
        incoming.forEach((item) => {
          const exIdx = nextDocs.findIndex(
            (d) =>
              d.name.trim() === item.name.trim() &&
              (!item.pharmacy || (d.pharmacy || '').trim() === item.pharmacy.trim())
          );
          if (exIdx >= 0) {
            const updated: Doctor = { ...nextDocs[exIdx] };
            (
              [
                'specialty',
                'medicalCategory',
                'pharmacy',
                'cls',
                'mapLink',
                'coords',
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
              if (item[k]) updated[k] = item[k];
            });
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
      setData((prev) => {
        const exists = prev.products.some((p) => p.id === prod.id);
        const products = exists
          ? prev.products.map((p) => (p.id === prod.id ? prod : p))
          : [...prev.products, prod];
        return { ...prev, products };
      });
      cloudSave('products', prod);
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
      setData((prev) => {
        const exists = prev.planEntries.some((p) => p.id === entry.id);
        const planEntries = exists
          ? prev.planEntries.map((p) => (p.id === entry.id ? entry : p))
          : [entry, ...prev.planEntries];
        return { ...prev, planEntries };
      });
      cloudSave('planEntries', entry);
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
      let updatedDoc: Doctor | null = null;
      let updatedProd: Product | null = null;
      setData((prev) => {
        const doctors = prev.doctors.map((d) => {
          if (d.id === visit.doctorId || d.name === visit.doctor) {
            const nextDoc: Doctor = {
              ...d,
              lastVisit: visit.date,
              visits: Number(d.visits || 0) + 1,
              lastNote: visit.notes?.trim() ? visit.notes.trim() : d.lastNote,
            };
            updatedDoc = nextDoc;
            return nextDoc;
          }
          return d;
        });

        const products = prev.products.map((p) => {
          if (p.name === visit.product && visit.samples > 0) {
            const nextProd: Product = {
              ...p,
              stock: Math.max(0, Number(p.stock || 0) - visit.samples),
            };
            updatedProd = nextProd;
            return nextProd;
          }
          return p;
        });

        return {
          ...prev,
          visits: [visit, ...prev.visits],
          doctors,
          products,
        };
      });

      cloudSave('visits', visit);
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
      let updatedProd: Product | null = null;
      setData((prev) => {
        const products =
          restoreStock && target.samples > 0
            ? prev.products.map((p) => {
                if (p.name === target.product) {
                  const nextProd: Product = {
                    ...p,
                    stock: Number(p.stock || 0) + target.samples,
                  };
                  updatedProd = nextProd;
                  return nextProd;
                }
                return p;
              })
            : prev.products;
        return {
          ...prev,
          visits: prev.visits.filter((v) => v.id !== id),
          products,
          trash: [tr, ...prev.trash],
        };
      });
      cloudDelete('visits', id);
      cloudSave('trash', tr);
      if (updatedProd) cloudSave('products', updatedProd);
    },
    [cloudDelete, cloudSave]
  );

  const upsertOrder = useCallback(
    (order: Order) => {
      setData((prev) => {
        const exists = prev.orders.some((o) => o.id === order.id);
        const orders = exists
          ? prev.orders.map((o) => (o.id === order.id ? order : o))
          : [order, ...prev.orders];
        return { ...prev, orders };
      });
      cloudSave('orders', order);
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
      setData((prev) => {
        const exists = prev.library.some((c) => c.id === card.id);
        const library = exists
          ? prev.library.map((c) => (c.id === card.id ? card : c))
          : [card, ...prev.library];
        return { ...prev, library };
      });
      cloudSave('library', card);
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

      setData((prev) => {
        const next: WorkspaceData = {
          ...prev,
          trash: prev.trash.filter((t) => t.id !== trashId),
        };
        if (item.type === 'doctor') next.doctors = [{ ...(item.payload as unknown as Doctor), id: restoredId }, ...prev.doctors];
        else if (item.type === 'visit') next.visits = [{ ...(item.payload as unknown as Visit), id: restoredId }, ...prev.visits];
        else if (item.type === 'order') next.orders = [{ ...(item.payload as unknown as Order), id: restoredId }, ...prev.orders];
        else if (item.type === 'plan') next.planEntries = [{ ...(item.payload as unknown as PlanEntry), id: restoredId }, ...prev.planEntries];
        else if (item.type === 'product') next.products = [...prev.products, { ...(item.payload as unknown as Product), id: restoredId }];
        else if (item.type === 'library') next.library = [{ ...(item.payload as unknown as LibraryCard), id: restoredId }, ...prev.library];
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
