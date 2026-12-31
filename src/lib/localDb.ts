import { createInitialWorkspace, type WorkspaceData } from '../types';

const DB_NAME = 'medrep_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'workspace';
const KEY = 'current';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadLocalWorkspace(): Promise<WorkspaceData> {
  try {
    const db = await openDb();
    return await new Promise<WorkspaceData>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(KEY);
      req.onsuccess = () => {
        const val = req.result;
        if (!val || typeof val !== 'object') {
          resolve(createInitialWorkspace());
          return;
        }
        const base = createInitialWorkspace();
        resolve({
          ...base,
          ...val,
          settings: {
            ...base.settings,
            ...(val.settings || {}),
            homeSectionOrder:
              Array.isArray(val.settings?.homeSectionOrder) &&
              val.settings.homeSectionOrder.length
                ? val.settings.homeSectionOrder
                : base.settings.homeSectionOrder,
          },
          doctors: Array.isArray(val.doctors) ? val.doctors : [],
          products: Array.isArray(val.products) ? val.products : [],
          planEntries: Array.isArray(val.planEntries) ? val.planEntries : [],
          visits: Array.isArray(val.visits) ? val.visits : [],
          orders: Array.isArray(val.orders) ? val.orders : [],
          library: Array.isArray(val.library) ? val.library : [],
          trash: Array.isArray(val.trash) ? val.trash : [],
          colorOptions:
            Array.isArray(val.colorOptions) && val.colorOptions.length
              ? val.colorOptions
              : base.colorOptions,
          classOptions:
            Array.isArray(val.classOptions) && val.classOptions.length
              ? val.classOptions
              : base.classOptions,
        });
      };
      req.onerror = () => resolve(createInitialWorkspace());
    });
  } catch {
    return createInitialWorkspace();
  }
}

export async function saveLocalWorkspace(data: WorkspaceData): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(data, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('IndexedDB save failed:', err);
  }
}
