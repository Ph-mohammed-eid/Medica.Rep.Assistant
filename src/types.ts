export type Currency = 'IQD' | 'USD';
export type PlanPeriod = 'daily' | 'weekly' | 'monthly';
export type BonusType = 'units' | 'percent';
export type OrderStatus = 'مدفوعة' | 'آجل';
export type ThemeMode = 'light' | 'dark';
export type AppLang = 'ar' | 'en';
export type FontSizeMode = 'normal' | 'large';
export type DoctorSortMode = 'default' | 'name' | 'cls' | 'specialty' | 'oldest';
export type TrashType = 'doctor' | 'visit' | 'order' | 'plan' | 'product' | 'library';
export type TabId = 'home' | 'plan' | 'visits' | 'orders' | 'library' | 'doctors' | 'map' | 'settings';
export type CoordsPrecision = 'exact' | 'approx';
export type CoordsSource = 'gps' | 'google_pin' | 'street_fallback' | 'manual';
export type HomeSectionId = 'morning' | 'kpis' | 'plan' | 'alerts' | 'charts';

export const DEFAULT_HOME_SECTION_ORDER: HomeSectionId[] = [
  'morning',
  'kpis',
  'plan',
  'alerts',
  'charts',
];

export interface ColorOption {
  value: string;
  label: string;
  tone: 'red' | 'yellow' | 'green' | 'blue' | 'teal';
}

export interface ClassOption {
  value: string;
  label: string;
}

export interface Doctor {
  id: string;
  serial?: string;
  name: string;
  specialty?: string;
  medicalCategory?: string;
  pharmacy?: string;
  district?: string;
  mainStreet?: string;
  subStreet?: string;
  branch?: string;
  region?: string;
  cls?: string;
  color?: string;
  rawType?: string;
  mapLink?: string;
  coords?: string;
  coordsPrecision?: CoordsPrecision;
  coordsSource?: CoordsSource;
  coordsAccuracyM?: number;
  workPhone?: string;
  phone?: string;
  lastNote?: string;
  lastVisit?: string;
  visits: number;
  updatedAtMs?: number;
}

export interface Product {
  id: string;
  name: string;
  generic?: string;
  price: number;
  priceCurrency?: Currency;
  target: number;
  stock: number;
  doses?: string;
  samplesPerDose?: string;
  bonus?: string;
  deal?: number;
  dealCurrency: Currency;
  expiry?: string;
  baseSold?: number;
  updatedAtMs?: number;
}

export interface PlanEntry {
  id: string;
  period: PlanPeriod;
  day?: string;
  doctorId?: string;
  doctor: string;
  product?: string;
  date: string;
  samples?: number;
  note?: string;
  done: boolean;
  updatedAtMs?: number;
}

export interface Visit {
  id: string;
  date: string;
  doctorId?: string;
  doctor: string;
  specialty?: string;
  cls?: string;
  region?: string;
  product: string;
  samples: number;
  units: number;
  notes?: string;
  updatedAtMs?: number;
}

export interface Order {
  id: string;
  pharmacy: string;
  product?: string;
  qty: number;
  bonus: number;
  bonusType: BonusType;
  price: number;
  currency: Currency;
  disc: number;
  due: string;
  status: OrderStatus;
  notes?: string;
  updatedAtMs?: number;
}

export interface LibraryCard {
  id: string;
  title: string;
  dose?: string;
  key?: string;
  inter?: string;
  pdf?: string;
  updatedAtMs?: number;
}

export interface TrashItem {
  id: string;
  type: TrashType;
  label: string;
  deletedAt: number;
  deletedDate: string;
  payload?: Record<string, unknown>;
}

export interface AppSettings {
  repName: string;
  companyName: string;
  repPhone: string;
  defaultDistrict: string;
  supervisorWa: string;
  currency: Currency;
  defaultBonus: number;
  defaultDisc: number;
  dailyVisitTarget: number;
  revisitDays: number;
  backupDays: number;
  lowStockThreshold: number;
  expiryAlertDays: number;
  trashRetentionDays: number;
  numLocale: 'en-US' | 'ar-EG';
  doctorSort: DoctorSortMode;
  fontSize: FontSizeMode;
  theme: ThemeMode;
  lang: AppLang;
  offDays: string[];
  hiddenSpecialties: string[];
  startTab?: TabId;
  homeSectionOrder?: HomeSectionId[];
}

export interface WorkspaceData {
  doctors: Doctor[];
  products: Product[];
  planEntries: PlanEntry[];
  visits: Visit[];
  orders: Order[];
  library: LibraryCard[];
  trash: TrashItem[];
  colorOptions: ColorOption[];
  classOptions: ClassOption[];
  dailySummaryText: string;
  lastBackupDate: string;
  settings: AppSettings;
}

export const DEFAULT_COLOR_OPTIONS: ColorOption[] = [
  { value: 'أحمر', label: 'أحمر — قيادي / عملي', tone: 'red' },
  { value: 'أصفر', label: 'أصفر — اجتماعي / ودي', tone: 'yellow' },
  { value: 'أخضر', label: 'أخضر — متعاون / هادئ', tone: 'green' },
  { value: 'أزرق', label: 'أزرق — تحليلي / دقيق', tone: 'blue' },
];

export const DEFAULT_CLASS_OPTIONS: ClassOption[] = [
  { value: '', label: 'غير محدد' },
  { value: 'A+', label: 'A+ (أولوية قصوى)' },
  { value: 'A', label: 'A (أولوية عالية)' },
  { value: 'A-C', label: 'A-C' },
  { value: 'B', label: 'B (متوسطة)' },
  { value: 'B-C', label: 'B-C' },
  { value: 'C', label: 'C (اعتيادية)' },
  { value: 'D', label: 'D' },
];

export const DEFAULT_SETTINGS: AppSettings = {
  repName: '',
  companyName: '',
  repPhone: '',
  defaultDistrict: '',
  supervisorWa: '',
  currency: 'IQD',
  defaultBonus: 2,
  defaultDisc: 0,
  dailyVisitTarget: 10,
  revisitDays: 14,
  backupDays: 7,
  lowStockThreshold: 10,
  expiryAlertDays: 45,
  trashRetentionDays: 30,
  numLocale: 'en-US',
  doctorSort: 'default',
  fontSize: 'normal',
  theme: 'light',
  lang: 'ar',
  offDays: ['الجمعة'],
  hiddenSpecialties: [],
  startTab: 'home',
  homeSectionOrder: [...DEFAULT_HOME_SECTION_ORDER],
};

export function createInitialWorkspace(): WorkspaceData {
  return {
    doctors: [],
    products: [],
    planEntries: [],
    visits: [],
    orders: [],
    library: [],
    trash: [],
    colorOptions: DEFAULT_COLOR_OPTIONS.map((o) => ({ ...o })),
    classOptions: DEFAULT_CLASS_OPTIONS.map((o) => ({ ...o })),
    dailySummaryText: '',
    lastBackupDate: '',
    settings: {
      ...DEFAULT_SETTINGS,
      offDays: [...DEFAULT_SETTINGS.offDays],
      hiddenSpecialties: [],
      homeSectionOrder: [...DEFAULT_HOME_SECTION_ORDER],
    },
  };
}
