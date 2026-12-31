import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FlaskConical,
  MessageCircle,
  Package,
  Pencil,
  Plus,
  Presentation,
  Printer,
  Search,
  Sparkles,
  Star,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type { LibraryCard, Product } from '../types';
import { useWorkspace } from '../context/WorkspaceContext';
import { CardMolecularWatermark } from '../components/LuxuryBackdrop';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Modal } from '../components/ui/Modal';
import { PrintPreviewModal } from '../components/ui/PrintPreviewModal';
import {
  formatMoney,
  getWhatsAppUrl,
  makeId,
  matchesSmartSearch,
  normalizeArabic,
} from '../lib/utils';
import libraryBanner from '../assets/images/library_clinical_banner_1798722417903.jpg';

interface StudyItem {
  drug: string;
  studyTitle: string;
  journal: string;
  abstract: string;
  url: string;
}

interface ClinicalRefItem {
  id: string;
  name: string;
  specialty: string;
  drugClass: string;
  dose: string;
  highlights: string[];
  cautions: string;
  objection: string;
  response: string;
}

interface ParsedCardFields {
  subtitle: string;
  highlights: string[];
  cautions: string;
  objection: string;
  response: string;
}

interface PresenterSlide {
  id: string;
  title: string;
  subtitle?: string;
  dose?: string;
  highlights: string[];
  cautions?: string;
  objection?: string;
  response?: string;
  referenceUrl?: string;
}

const OFFLINE_REFS: ClinicalRefItem[] = [
  {
    id: 'ref-empa',
    name: 'Empagliflozin',
    specialty: 'باطنية / قلبية',
    drugClass: 'SGLT2 Inhibitor',
    dose: '10 mg once daily (morning, with or without food) — قد تُرفع إلى 25 mg حسب استجابة السكر والتقييم الطبي.',
    highlights: [
      'يقلّل خطر الاستشفاء بسبب فشل القلب (HFrEF و HFpEF) لدى مرضى السكري وغير السكري.',
      'يوفر حماية كلوية ويبطئ تراجع eGFR وتفاقم الألبومين في البول.',
      'يساعد على خفض HbA1c وضغط الدم والوزن بآلية غير معتمدة على الأنسولين.',
    ],
    cautions:
      'يُراقَب خطر الجفاف والالتهابات التناسلية الفطرية، ويُوقَف مؤقتاً قبل الجراحات الكبرى أو عند المرض الحاد لتقليل خطر DKA السوي السكر. غير مخصص للنوع الأول من السكري.',
    objection: '«المريض يخشى التهابات المسالك أو الهبوط الشديد مع هذا الدواء.»',
    response:
      'آلية العمل غير المعتمدة على الأنسولين تجعل خطر هبوط السكر وحده منخفضاً جداً. ومع إرشاد بسيط بالنظافة الشخصية وشرب كمية كافية من السوائل، تكون غالبية الحالات خفيفة وقابلة للضبط مقابل فائدة قلبية وكلوية موثقة.',
  },
  {
    id: 'ref-dapa',
    name: 'Dapagliflozin',
    specialty: 'باطنية / قلبية',
    drugClass: 'SGLT2 Inhibitor',
    dose: '10 mg once daily صباحاً مع أو بدون طعام (5 mg كجرعة بدء في بعض حالات القصور الكبدي الشديد).',
    highlights: [
      'فعالية مثبتة في مرضى CKD وفشل القلب بغض النظر عن حالة السكري.',
      'جرعة يومية واحدة تدعم التزام المريض طويل الأمد.',
      'مناسب كإضافة متكاملة مع Metformin و ACEi/ARBs.',
    ],
    cautions:
      'انتبه لنقص الحجم لدى كبار السن أو مستخدمي مدرات العروة، وتجنب البدء إذا كان eGFR منخفضاً دون تقييم أخصائي الكلى وفق النشرة المعتمدة.',
    objection: '«لدي مرضى كبار بالسن يتناولون مدرات بالفعل — هل آمن؟»',
    response:
      'يمكن تقييم تقليل جرعة المدر أو مراقبة الضغط والترطيب في أول أسبوعين؛ الفائدة الوقائية في فشل القلب وتباطؤ تدهور الكلى مدعومة بدراسات كبرى تشمل كبار السن.',
  },
  {
    id: 'ref-rosuva',
    name: 'Rosuvastatin',
    specialty: 'قلبية / باطنية',
    drugClass: 'High-Intensity Statin (HMG-CoA Reductase Inhibitor)',
    dose: '5–40 mg مرة يومياً بأي وقت من اليوم مع أو بدون طعام (يُفضل البدء بجرعة منخفضة في المرضى الآسيويين أو القصور الكلوي).',
    highlights: [
      'من أقوى الستاتينات لخفض LDL-C بجرعات منخفضة مع عمر نصف طويل (~19 ساعة).',
      'مرونة وقت الإعطاء ترفع التزام المريض مقارنة بالستاتينات قصيرة العمر النصف.',
      'فعّال في الوقاية الأولية والثانوية للأحداث القلبية الوعائية.',
    ],
    cautions:
      'يُراقَب ألم العضلات (myalgia) وارتفاع إنزيمات الكبد عند اللزوم. تجنب الجرعة القصوى مع بعض مثبطات الناقلات أو في القصور الكلوي الشديد غير المضبوط.',
    objection: '«المرضى يوقفون الستاتين بسبب آلام العضلات.»',
    response:
      'أغلب الحالات تتحسن بتعديل الجرعة، أو إعطاء جرعة متناوبة يوم بعد يوم بفضل طول عمر النصف، مع التأكد من وظيفة الغدة الدرقية ومستوى فيتامين D قبل إيقاف الحماية القلبية.',
  },
  {
    id: 'ref-atorva',
    name: 'Atorvastatin',
    specialty: 'قلبية / باطنية',
    drugClass: 'Statin (Lipophilic)',
    dose: '10–80 mg مرة يومياً في أي وقت (مع مراعاة التداخلات الدوائية مع CYP3A4).',
    highlights: [
      'خيار راسخ واسع الدلائل السريرية للوقاية القلبية الثانوية وبعد الجلطات.',
      'طرحه غير المعتمد بشكل أساسي على الكلى يجعله مفضلاً في مرضى القصور الكلوي.',
      'متوفر بتركيزات متعددة تسهل المعايرة التدريجية.',
    ],
    cautions:
      'يتأثر بمثبطات CYP3A4 القوية (مثل بعض الماكروليدات ومضادات الفطريات). راقب التفاعلات مع الجريب فروت بكميات كبيرة.',
    objection: '«لماذا أفضّله في مريض كلى مقارنة بغيره؟»',
    response:
      'اعتماد Atorvastatin المنخفض على الإطراح الكلوي يتيح معايرة الجرعة بثقة أكبر في درجات القصور الكلوي المتقدمة دون الحاجة لتقييد الجرعة بنفس الدرجة.',
  },
  {
    id: 'ref-esomep',
    name: 'Esomeprazole',
    specialty: 'هضمية / باطنية',
    drugClass: 'Proton Pump Inhibitor (PPI)',
    dose: '20–40 mg مرة يومياً قبل الوجبة الرئيسية بـ 30–60 دقيقة.',
    highlights: [
      'توافر حيوي مرتفع وتثبيط قوي ومتسق لإفراز الحمض مقارنة بالأوميبرازول التقليدي.',
      'يغطي ارتجاع المريء (GERD)، التهاب المريء التآكلي، وبروتوكولات جرثومة المعدة.',
      'التوقيت الصحيح قبل الأكل يعظّم الارتباط بمضخات البروتون النشطة.',
    ],
    cautions:
      'تجنب المشاركة الروتينية مع Clopidogrel (يُفضّل Pantoprazole). للاستخدام طويل الأمد راجع الحاجة الدورية، المغنيسيوم، وفيتامين B12.',
    objection: '«المريض يأخذ الدواء عند الحاجة ولا يشعر بتحسن سريع.»',
    response:
      'مفتاح الفعالية هو التناول اليومي المنتظم قبل الطعام بـ 30–60 دقيقة لعدة أيام متتالية حتى يتم تثبيط أغلب المضخات النشطة، مع تجنب الأكل المتأخر ليلاً.',
  },
  {
    id: 'ref-panto',
    name: 'Pantoprazole',
    specialty: 'هضمية / قلبية',
    drugClass: 'Proton Pump Inhibitor (PPI)',
    dose: '40 mg مرة يومياً قبل الإفطار بـ 30 دقيقة.',
    highlights: [
      'أقل تداخلاً مع CYP2C19 ما يجعله الخيار المفضل مع مرضى Clopidogrel والقلب.',
      'ملف أمان مستقر للمرضى متعددِي الأدوية (polypharmacy).',
      'متوفر فموياً ووريدياً للاستخدام في العيادات والمستشفيات.',
    ],
    cautions:
      'لا تمضغ أو تسحق القرص المعوي الكسوة. راقب الحاجة الفعلية عند الاستمرار لأكثر من 8–12 أسبوعاً.',
    objection: '«ما الفرق العملي عن باقي أدوية المعدة؟»',
    response:
      'الفارق الأهم هو انخفاض التداخلات الكبدية مع مميعات الصفائح مثل Clopidogrel ومع عدد كبير من أدوية كبار السن.',
  },
  {
    id: 'ref-amoxclav',
    name: 'Amoxicillin / Clavulanate',
    specialty: 'أطفال / أنف وأذن / عامة',
    drugClass: 'Beta-lactam / Beta-lactamase Inhibitor',
    dose: 'يُحدَّد حسب الوزن والتركيز (مثل 875/125 mg كل 12 ساعة للبالغين) مع بداية الوجبة لتقليل الانزعاج الهضمي.',
    highlights: [
      'طيف واسع ضد الجراثيم المنتجة للبيتا-لاكتاماز في التهابات الجيوب والأذن والصدر.',
      'نسبة أموكسيسيلين عالية تقلّل الإسهال مقارنة بالتركيبات الأقدم ذات الكلافولانات الأعلى.',
      'الأخذ مع الطعام يحسن التحمل الهضمي وامتصاص الكلافولانات.',
    ],
    cautions:
      'ممنوع مع حساسية البنسلين الشديدة أو سوابق اليرقان الركودي المرتبط به. تجنب وصفه للالتهابات الفيروسية.',
    objection: '«الأهل يشتكون من الإسهال والمغص عند الأطفال.»',
    response:
      'إعطاء الجرعة مع بداية الطعام، والتأكد من التركيز المناسب ذي النسبة الأقل من الكلافولانات، ودعم التغذية والترطيب أو البروبيوتيك عند الحاجة يقلل الأعراض بشكل ملموس.',
  },
  {
    id: 'ref-azithro',
    name: 'Azithromycin',
    specialty: 'صدرية / أنف وأذن / أطفال',
    drugClass: 'Macrolide Antibiotic',
    dose: '500 mg مرة يومياً لمدة 3 أيام (أو 500 mg باليوم الأول ثم 250 mg للأيام 2–5) حسب الإرشاد.',
    highlights: [
      'تركيز مرتفع داخل الأنسجة والخلايا المناعية مع عمر نصف طويل يدعم كورس قصير.',
      'مناسب للجراثيم غير النمطية وفي بعض حالات حساسية البنسلين.',
      'سهولة الجرعة اليومية الواحدة تضمن إتمام الكورس.',
    ],
    cautions:
      'حذر في المرضى ذوي تطاول فترة QT، بطء القلب، أو نقص البوتاسيوم/المغنيسيوم. تُراعى مقاومة المكورات الرئوية محلياً.',
    objection: '«أصبح هناك قلق من استخدام الماكروليدات العشوائي.»',
    response:
      'نعم — القيمة المثلى عند استخدامه وفق الدليل في الجراثيم غير النمطية أو حساسية البنسلين بعد تقييم عوامل الخطورة القلبية، لا كخيار روتيني لكل سعال فيروسي.',
  },
  {
    id: 'ref-celecoxib',
    name: 'Celecoxib',
    specialty: 'مفاصل / عظام',
    drugClass: 'Selective COX-2 Inhibitor (NSAID)',
    dose: '100–200 mg مرة أو مرتين يومياً بأقل جرعة فعالة ولأقصر مدة ممكنة.',
    highlights: [
      'ملف تحمل هضمي أفضل من مضادات الالتهاب غير الانتقائية (traditional NSAIDs).',
      'فعالية قوية في خشونة المفاصل، التهاب المفاصل، وآلام العمود الفقري.',
      'لا يثبط تجمع الصفائح بالدرجة نفسها للمضادات التقليدية.',
    ],
    cautions:
      'تجنب في أمراض القلب الإقفارية غير المستقرة، فشل القلب الشديد، وحساسية السلفوناميد. يراقب ضغط الدم ووظيفة الكلى.',
    objection: '«كل المسكنات تضر المعدة أو القلب.»',
    response:
      'التمييز يكون باختيار المريض المناسب؛ لمرضى الخطورة الهضمية دون خطورة قلبية عالية، يوفر COX-2 الانتقائي توازناً أفضل عند استخدامه بأقل جرعة فعالة وأقصر مدة.',
  },
  {
    id: 'ref-val-amlo',
    name: 'Valsartan / Amlodipine',
    specialty: 'قلبية / باطنية',
    drugClass: 'ARB + CCB Fixed-Dose Combination',
    dose: 'قرص واحد يومياً صباحاً (مثل 80/5 أو 160/5 أو 160/10 mg) حسب قراءات الضغط.',
    highlights: [
      'تآزر فسيولوجي يضبط الضغط الانقباضي والانبساطي بفعالية أعلى من زيادة جرعة دواء واحد.',
      'يقلّل Valsartan من وذمة الكاحل التي قد يسببها Amlodipine وحده.',
      'قرص واحد يرفع الالتزام العلاجي بشكل واضح.',
    ],
    cautions:
      'ممنوع تماماً أثناء الحمل. يُراقَب البوتاسيوم والكرياتينين خلال أسابيع من البدء أو زيادة الجرعة.',
    objection: '«أفضل فصل الأدوية بدلاً من قرص مركب.»',
    response:
      'التوليفة الثابتة تقلّل عدد الأقراص اليومية، وتخفض معدل تورم القدمين بفضل التوازن الوعائي بين ARB و CCB، وتتماشى مع إرشادات الضغط الحديثة للبدء المبكر بتوليفة.',
  },
  {
    id: 'ref-montelukast',
    name: 'Montelukast',
    specialty: 'صدرية / أطفال / أنف وأذن',
    drugClass: 'Leukotriene Receptor Antagonist (LTRA)',
    dose: '10 mg للبالغين (5 mg / 4 mg حسب عمر الطفل) مرة واحدة مساءً.',
    highlights: [
      'فعّال كعلاج مساعد في الربو التحسسي والزكام التحسسي الموسمي والدائم.',
      'مناسب لمن يواجه صعوبة في الالتزام بالبخاخات وحدها أو في تشنج القصبات بالجهد.',
      'متوفر بأقراص مضغ وأكياس حبيبات مناسبة للأطفال.',
    ],
    cautions:
      'أبلغ المريض والأهل بمراقبة أي تغيرات مزاجية أو في النوم/الأحلام وإيقافه مع مراجعة الطبيب فور ظهورها. ليس لعلاج نوبات الربو الحادة.',
    objection: '«سمعنا تحذيرات عن تغيرات النوم أو المزاج.»',
    response:
      'الوعي المسبق بالأعراض النادرة يجعل استخدامه آمناً ومدروساً؛ يُخصص للحالات التي تستفيد فعلاً من تثبيط الليكوترينات مع تنبيه واضح للأهل بمتابعة النوم والمزاج.',
  },
  {
    id: 'ref-iron',
    name: 'Ferrous Bisglycinate',
    specialty: 'نسائية / باطنية / أطفال',
    drugClass: 'Chelated Oral Iron',
    dose: 'حسب شدة فقر الدم (غالباً جرعة واحدة يومياً أو يوماً بعد يوم) مع فيتامين C أو بعيداً عن الشاي والقهوة والكالسيوم.',
    highlights: [
      'صيغة مخلبية (chelated) ذات امتصاص عالٍ وتحمّل هضمي متفوق على أملاح الحديد التقليدية.',
      'انخفاض ملموس في الغثيان، الإمساك، وطعم المعدن ما يعزز إتمام فترة إعادة المخزون.',
      'مناسب لدعم مخزون الفيريتين في الحمل (بإشراف الطبيب) وفقر الدم المزمن.',
    ],
    cautions:
      'يُحفَظ بعيداً عن متناول الأطفال. يباعد ساعتين عن مضادات الحموضة، الكالسيوم، ومنتجات الألبان والشاي.',
    objection: '«المريضة توقف الحديد بعد أسبوع بسبب ألم المعدة والإمساك.»',
    response:
      'بسبب التركيب المخلبي اللطيف على المعدة، تتحسن قابلية الاستمرار لإكمال كورس رفع الفيريتين — وهو العائق الأكبر عادةً في علاج فقر الدم الفموي.',
  },
];

const DEFAULT_PUBMED_TOPICS = [
  'Empagliflozin',
  'Dapagliflozin',
  'Rosuvastatin',
  'Esomeprazole',
  'Azithromycin',
  'Celecoxib',
];

function extractBaseToken(text: string): string[] {
  return normalizeArabic(text)
    .split(/[^a-z0-9\u0600-\u06FF]+/i)
    .filter((t) => t.length >= 4);
}

/** Match any drug title/name against the rep's registered products (priority ranking) */
function findMatchingProduct(title: string, products: Product[]): Product | null {
  const nTitle = normalizeArabic(title);
  if (!nTitle || products.length === 0) return null;
  for (const p of products) {
    const nName = normalizeArabic(p.name);
    const nGen = normalizeArabic(p.generic || '');
    if (nName && (nTitle.includes(nName) || nName.includes(nTitle))) return p;
    if (nGen && (nTitle.includes(nGen) || nGen.includes(nTitle))) return p;
    const tokens = extractBaseToken(`${p.generic || ''} ${p.name}`);
    if (tokens.some((tok) => tok.length >= 5 && nTitle.includes(tok))) return p;
  }
  return null;
}

/** Match a product or query term against our curated clinical reference library */
function findMatchingRef(text: string): ClinicalRefItem | null {
  const nText = normalizeArabic(text);
  if (!nText) return null;
  for (const r of OFFLINE_REFS) {
    const rName = normalizeArabic(r.name);
    if (nText.includes(rName) || rName.includes(nText)) return r;
    const parts = rName.split('/').map((s) => s.trim()).filter((s) => s.length >= 5);
    if (parts.some((pt) => nText.includes(pt))) return r;
  }
  return null;
}

/** Encode structured Clinical Guide fields cleanly inside existing LibraryCard.inter (zero schema changes) */
function encodeStructuredInter(fields: {
  subtitle?: string;
  cautions?: string;
  objection?: string;
  response?: string;
}): string {
  const lines: string[] = [];
  if (fields.subtitle?.trim()) lines.push(`الفئة: ${fields.subtitle.trim()}`);
  if (fields.cautions?.trim()) lines.push(`تنبيهات: ${fields.cautions.trim()}`);
  if (fields.objection?.trim()) lines.push(`اعتراض: ${fields.objection.trim()}`);
  if (fields.response?.trim()) lines.push(`رد: ${fields.response.trim()}`);
  return lines.join('\n');
}

/** Parse ANY LibraryCard (new structured OR legacy free-text) into the exact Clinical Guide visual sections */
function parseStructuredCard(card: LibraryCard): ParsedCardFields {
  const highlights = (card.key || '')
    .split(/\n|•/)
    .map((s) => s.replace(/^[-*–]\s*/, '').trim())
    .filter(Boolean);

  const rawInter = (card.inter || '').trim();
  let subtitle = '';
  const cautionLines: string[] = [];
  let objection = '';
  let response = '';

  if (rawInter) {
    let active: 'cautions' | 'objection' | 'response' | 'subtitle' = 'cautions';
    rawInter.split('\n').forEach((rawLine) => {
      const line = rawLine.trim();
      if (!line) return;
      if (/^(?:الفئة|Class|التصنيف)\s*[:：]/i.test(line)) {
        subtitle = line.replace(/^(?:الفئة|Class|التصنيف)\s*[:：]\s*/i, '').trim();
        active = 'subtitle';
      } else if (/^(?:تنبيهات|التحذيرات|تحذيرات|Cautions?)\s*[:：]/i.test(line)) {
        const val = line.replace(/^(?:تنبيهات|التحذيرات|تحذيرات|Cautions?)\s*[:：]\s*/i, '').trim();
        if (val) cautionLines.push(val);
        active = 'cautions';
      } else if (/^(?:اعتراض|اعتراض شائع|Objection)\s*[:：]/i.test(line)) {
        objection = line.replace(/^(?:اعتراض|اعتراض شائع|Objection)\s*[:：]\s*/i, '').trim();
        active = 'objection';
      } else if (/^(?:رد|رد علمي|Reply|Response)\s*[:：]/i.test(line)) {
        response = line.replace(/^(?:رد|رد علمي|Reply|Response)\s*[:：]\s*/i, '').trim();
        active = 'response';
      } else {
        if (active === 'objection') objection = `${objection} ${line}`.trim();
        else if (active === 'response') response = `${response} ${line}`.trim();
        else if (active === 'subtitle') subtitle = `${subtitle} · ${line}`.trim();
        else cautionLines.push(line);
      }
    });
  }

  return {
    subtitle,
    highlights,
    cautions: cautionLines.join(' '),
    objection,
    response,
  };
}

function splitAbstractIntoBullets(abstract: string, maxItems = 3): string[] {
  const clean = abstract.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean
    .split(/(?<=[.!?؟])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 18);
  if (sentences.length >= 2) {
    return sentences.slice(0, maxItems).map((s) => s.slice(0, 220));
  }
  return [clean.slice(0, 280)];
}

type LibrarySubTab = 'cards' | 'products' | 'reference' | 'pubmed';

export const LibraryView: React.FC = () => {
  const { data, isOnline, upsertLibraryCard, deleteLibraryCard, showToast } = useWorkspace();
  const isEn = data.settings.lang === 'en';
  const loc = data.settings.numLocale || 'en-US';

  const [subTab, setSubTab] = useState<LibrarySubTab>('reference');
  const [libSearch, setLibSearch] = useState('');
  const [prodSearch, setProdSearch] = useState('');
  const [refSearch, setRefSearch] = useState('');
  const [refSpecialty, setRefSpecialty] = useState('');

  // Structured Card Editor (Add & Edit)
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [lTitle, setLTitle] = useState('');
  const [lMeta, setLMeta] = useState('');
  const [lDose, setLDose] = useState('');
  const [lKey, setLKey] = useState('');
  const [lCautions, setLCautions] = useState('');
  const [lObjection, setLObjection] = useState('');
  const [lResponse, setLResponse] = useState('');
  const [lPdf, setLPdf] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  // Print preview
  const [printOpen, setPrintOpen] = useState(false);

  // Full-screen Clinic Presenter Mode
  const [presenterSlides, setPresenterSlides] = useState<PresenterSlide[]>([]);
  const [presenterIdx, setPresenterIdx] = useState(0);

  // PubMed search
  const [query, setQuery] = useState(
    () => data.products[0]?.generic || data.products[0]?.name || 'Empagliflozin'
  );
  const [studyUrl, setStudyUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [studies, setStudies] = useState<StudyItem[]>(() =>
    OFFLINE_REFS.slice(0, 3).map((r) => ({
      drug: r.name,
      studyTitle: `${r.name} — ${r.drugClass}`,
      journal: 'مرجع محلي أوفلاين',
      abstract: r.highlights.join(' '),
      url: '',
    }))
  );
  const [previewStudy, setPreviewStudy] = useState<StudyItem | null>(null);

  const openNewCardEditor = (prefill?: {
    title?: string;
    subtitle?: string;
    dose?: string;
    highlights?: string[];
    cautions?: string;
    objection?: string;
    response?: string;
    pdf?: string;
  }) => {
    setEditingCardId(null);
    setLTitle(prefill?.title || '');
    setLMeta(prefill?.subtitle || '');
    setLDose(prefill?.dose || '');
    setLKey((prefill?.highlights || []).join('\n'));
    setLCautions(prefill?.cautions || '');
    setLObjection(prefill?.objection || '');
    setLResponse(prefill?.response || '');
    setLPdf(prefill?.pdf || '');
    setEditorOpen(true);
  };

  const openEditCardEditor = (card: LibraryCard) => {
    const parsed = parseStructuredCard(card);
    setEditingCardId(card.id);
    setLTitle(card.title || '');
    setLMeta(parsed.subtitle);
    setLDose(card.dose || '');
    setLKey(parsed.highlights.join('\n'));
    setLCautions(parsed.cautions);
    setLObjection(parsed.objection);
    setLResponse(parsed.response);
    setLPdf(card.pdf || '');
    setEditorOpen(true);
  };

  const buildStructuredCardFromProduct = (p: Product): LibraryCard => {
    const matchedRef = findMatchingRef(`${p.generic || ''} ${p.name}`);
    const priceCurr = p.priceCurrency || data.settings.currency;
    const commercialPoints: string[] = [];
    if (p.price) commercialPoints.push(`السعر المسجل: ${formatMoney(p.price, priceCurr, loc)}`);
    if (p.bonus) commercialPoints.push(`البونص: ${p.bonus}`);
    if (p.deal) commercialPoints.push(`الديل: ${formatMoney(p.deal, p.dealCurrency, loc)}`);
    if (p.samplesPerDose) commercialPoints.push(`العينات للجرعة: ${p.samplesPerDose}`);

    const highlights = matchedRef
      ? [...matchedRef.highlights, ...commercialPoints.slice(0, 1)]
      : commercialPoints.length > 0
        ? commercialPoints
        : [`صنف مسجل ضمن محفظتك${p.generic ? ` (${p.generic})` : ''}.`];

    const subtitleParts = matchedRef
      ? [matchedRef.drugClass, matchedRef.specialty, 'صنفك المسجل']
      : [p.generic || 'صنفك المسجل', 'بطاقة تلقائية'];

    const cautionBase = matchedRef
      ? matchedRef.cautions
      : `تُراجع النشرة الرسمية للمادة الفعالة وتقدير الطبيب. المخزون الحالي: ${p.stock}${p.expiry ? ` · النفاذ: ${p.expiry}` : ''}.`;

    return {
      id: makeId('lib'),
      title: p.generic ? `${p.name} (${p.generic})` : p.name,
      dose: p.doses?.trim() || matchedRef?.dose || 'حسب النشرة الدوائية المعتمدة وتقدير الطبيب.',
      key: highlights.map((h) => `• ${h}`).join('\n'),
      inter: encodeStructuredInter({
        subtitle: subtitleParts.filter(Boolean).join(' · '),
        cautions: cautionBase,
        objection:
          matchedRef?.objection ||
          '«ما الذي يميز هذا الصنف عملياً لمرضاي في العيادة؟»',
        response:
          matchedRef?.response ||
          `يتوفر الصنف ضمن محفظتنا${p.doses ? ` بجرعة ${p.doses}` : ''}${p.bonus ? ` مع عرض بونص ${p.bonus}` : ''}، ويدعم التزام المريض وتوافره المستمر في الصيدليات القريبة.`,
      }),
      pdf: '',
    };
  };

  /** Build a unified structured card directly from a PubMed study (auto-enriched from Clinical Guide when matched) */
  const buildStructuredCardFromStudy = (st: StudyItem): LibraryCard => {
    const matchedRef = findMatchingRef(`${st.drug} ${st.studyTitle}`);
    const matchedProd = findMatchingProduct(`${st.drug} ${st.studyTitle}`, data.products);
    const abstractBullets = splitAbstractIntoBullets(st.abstract, 3);
    const highlights = abstractBullets.length > 0 ? abstractBullets : matchedRef?.highlights || [];

    const subtitleParts = [
      matchedRef?.drugClass || 'PubMed Study',
      matchedRef?.specialty || st.journal || 'مرجع علمي',
      matchedProd ? 'صنفك المسجل' : '',
    ].filter(Boolean);

    const cautionsText = [
      st.studyTitle ? `المرجع: ${st.studyTitle}${st.journal ? ` (${st.journal})` : ''}` : '',
      matchedRef?.cautions || '',
    ]
      .filter(Boolean)
      .join(' — ');

    return {
      id: makeId('lib'),
      title: matchedProd
        ? matchedProd.generic
          ? `${matchedProd.name} (${matchedProd.generic})`
          : matchedProd.name
        : st.drug || matchedRef?.name || 'مرجع دوائي',
      dose:
        matchedProd?.doses ||
        matchedRef?.dose ||
        'حسب النشرة الدوائية المعتمدة وتقدير الطبيب.',
      key: highlights.map((h) => `• ${h}`).join('\n'),
      inter: encodeStructuredInter({
        subtitle: subtitleParts.join(' · '),
        cautions: cautionsText,
        objection:
          matchedRef?.objection || '«ما هو الدليل العلمي الأحدث لهذا الدواء؟»',
        response:
          matchedRef?.response ||
          `تُشير خلاصة الدراسة (${st.journal || 'PubMed'}) إلى نتائج سريرية موثقة تدعم استخدامه وفق المعايير الإرشادية لكل مريض.`,
      }),
      pdf: st.url || '',
    };
  };

  // Registered products missing from saved library cards
  const missingProductCards = useMemo(() => {
    return data.products.filter((p) => {
      return !data.library.some((c) => {
        const hit = findMatchingProduct(c.title, [p]);
        return Boolean(hit);
      });
    });
  }, [data.products, data.library]);

  const handleAutoGenerateCards = () => {
    if (missingProductCards.length === 0) {
      showToast(
        isEn
          ? 'All registered products already have detailing cards!'
          : 'جميع أصنافك المسجلة لديها بطاقات علمية بالفعل ✓'
      );
      return;
    }
    missingProductCards.forEach((p) => {
      upsertLibraryCard(buildStructuredCardFromProduct(p));
    });
    setSubTab('cards');
    showToast(
      isEn
        ? `Generated ${missingProductCards.length} structured cards automatically.`
        : `تم توليد ${missingProductCards.length} بطاقة علمية تلقائياً بنفس تنسيق الدليل والاعتراضات!`
    );
  };

  const handleSaveStudyDirect = (st: StudyItem) => {
    const card = buildStructuredCardFromStudy(st);
    upsertLibraryCard(card);
    setSubTab('cards');
    showToast(
      isEn
        ? 'Summary card added in the unified Clinical Guide format.'
        : 'تمت إضافة بطاقة الملخص إلى «بطاقاتي العلمية» بنفس ترتيب وتصميم الدليل والاعتراضات!'
    );
  };

  const handleSaveCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!lTitle.trim()) return;
    const keyLines = lKey
      .split('\n')
      .map((s) => s.replace(/^[-*•–]\s*/, '').trim())
      .filter(Boolean)
      .map((s) => `• ${s}`)
      .join('\n');

    upsertLibraryCard({
      id: editingCardId || makeId('lib'),
      title: lTitle.trim(),
      dose: lDose.trim(),
      key: keyLines,
      inter: encodeStructuredInter({
        subtitle: lMeta,
        cautions: lCautions,
        objection: lObjection,
        response: lResponse,
      }),
      pdf: lPdf.trim(),
    });
    setEditorOpen(false);
    setEditingCardId(null);
    showToast(
      editingCardId
        ? isEn
          ? 'Card updated.'
          : 'تم تحديث البطاقة العلمية.'
        : isEn
          ? 'Card saved to offline library.'
          : 'تم حفظ البطاقة العلمية بنفس تنسيق الدليل.'
    );
  };

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(isEn ? 'Copied to clipboard.' : 'تم النسخ للحافظة.');
    } catch {
      showToast(isEn ? 'Could not copy text.' : 'تعذر النسخ على هذا المتصفح.');
    }
  };

  const formatCardText = (c: LibraryCard) => {
    const p = parseStructuredCard(c);
    return [
      `📌 ${c.title}${p.subtitle ? ` (${p.subtitle})` : ''}`,
      c.dose ? `الجرعة والتوقيت: ${c.dose}` : '',
      p.highlights.length ? `أبرز النقاط العلمية:\n${p.highlights.map((h) => `• ${h}`).join('\n')}` : '',
      p.cautions ? `تنبيهات: ${p.cautions}` : '',
      p.objection ? `اعتراض شائع: ${p.objection}` : '',
      p.response ? `رد علمي هادئ: ${p.response}` : '',
      c.pdf ? `المرجع: ${c.pdf}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  };

  const formatRefText = (r: ClinicalRefItem) =>
    [
      `📌 ${r.name} (${r.drugClass})`,
      `الاختصاص: ${r.specialty}`,
      `الجرعة والتوقيت: ${r.dose}`,
      `نقاط علمية:\n${r.highlights.map((h) => `• ${h}`).join('\n')}`,
      `تنبيهات: ${r.cautions}`,
      `اعتراض شائع: ${r.objection}`,
      `رد علمي هادئ: ${r.response}`,
    ].join('\n');

  const formatProductText = (p: Product) => {
    const priceCurr = p.priceCurrency || data.settings.currency;
    return [
      `📦 ${p.name}${p.generic ? ` (${p.generic})` : ''}`,
      p.doses ? `الجرعة: ${p.doses}` : '',
      p.samplesPerDose ? `العينات للجرعة: ${p.samplesPerDose}` : '',
      p.price ? `السعر: ${formatMoney(p.price, priceCurr, loc)}` : '',
      p.bonus ? `البونص: ${p.bonus}` : '',
      p.deal ? `الديل: ${formatMoney(p.deal, p.dealCurrency, loc)}` : '',
      `المخزون المتاح: ${p.stock}`,
      p.expiry ? `تاريخ النفاذ: ${p.expiry}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  };

  const cardToSlide = (c: LibraryCard): PresenterSlide => {
    const parsed = parseStructuredCard(c);
    return {
      id: c.id,
      title: c.title,
      subtitle: parsed.subtitle || (isEn ? 'Detailing Card' : 'بطاقتي العلمية'),
      dose: c.dose,
      highlights: parsed.highlights,
      cautions: parsed.cautions,
      objection: parsed.objection,
      response: parsed.response,
      referenceUrl: c.pdf,
    };
  };

  const refToSlide = (r: ClinicalRefItem): PresenterSlide => ({
    id: r.id,
    title: r.name,
    subtitle: `${r.drugClass} · ${r.specialty}`,
    dose: r.dose,
    highlights: r.highlights,
    cautions: r.cautions,
    objection: r.objection,
    response: r.response,
  });

  const productToSlide = (p: Product): PresenterSlide => {
    const card = buildStructuredCardFromProduct(p);
    return cardToSlide(card);
  };

  const runPubmedSearch = async (searchTerm: string, directUrl = '') => {
    const q = searchTerm.trim() || 'Empagliflozin';
    if (!isOnline) {
      setStatus(
        isEn
          ? 'Offline — showing local clinical references.'
          : 'بدون إنترنت — عرض المراجع المحلية المحفوظة.'
      );
      const ql = q.toLowerCase();
      const hits = OFFLINE_REFS.filter(
        (r) => r.name.toLowerCase().includes(ql) || r.drugClass.toLowerCase().includes(ql)
      );
      setStudies(
        (hits.length ? hits : OFFLINE_REFS.slice(0, 3)).map((r) => ({
          drug: r.name,
          studyTitle: `${r.name} — ${r.drugClass}`,
          journal: 'مرجع محلي أوفلاين',
          abstract: r.highlights.join(' '),
          url: '',
        }))
      );
      return;
    }

    setLoading(true);
    setStatus(isEn ? 'Searching PubMed...' : 'جارٍ جلب الدراسات من PubMed...');
    try {
      let ids: string[] = [];
      if (directUrl.trim()) {
        const m =
          directUrl.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/i) || directUrl.match(/\b(\d{7,9})\b/);
        if (m) ids = [m[1]];
      }

      if (!ids.length) {
        const sr = await fetch(
          `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=6&sort=date&term=${encodeURIComponent(q)}`
        );
        const sd = await sr.json();
        ids = sd?.esearchresult?.idlist || [];
      }

      if (!ids.length) {
        setStatus(isEn ? 'No studies found.' : 'لم تُعثر على دراسات مطابقة.');
        setStudies([]);
        return;
      }

      const xr = await fetch(
        `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&retmode=xml&id=${ids.join(',')}`
      );
      const doc = new DOMParser().parseFromString(await xr.text(), 'application/xml');
      const parsed: StudyItem[] = Array.from(doc.querySelectorAll('PubmedArticle')).map((art) => {
        const pmid = art.querySelector('PMID')?.textContent?.trim() || '';
        const title = art.querySelector('ArticleTitle')?.textContent?.trim() || 'Study';
        const journal = art.querySelector('Journal > Title')?.textContent?.trim() || '';
        const year = art.querySelector('PubDate > Year')?.textContent?.trim() || '';
        const abs = Array.from(art.querySelectorAll('AbstractText'))
          .map((el) => el.textContent?.trim() || '')
          .filter(Boolean)
          .join(' ');
        return {
          drug: q,
          studyTitle: title,
          journal: [journal, year].filter(Boolean).join(' · '),
          abstract: abs || 'لا يتوفر نص ملخص مفتوح لهذه الدراسة.',
          url: pmid ? `https://pubmed.ncbi.nlm.nih.gov/${pmid}/` : directUrl.trim(),
        };
      });
      setStudies(parsed);
      setStatus(
        isEn ? `Fetched ${parsed.length} studies.` : `تم جلب ${parsed.length} دراسة مع الملخصات.`
      );
    } catch {
      setStatus(
        isEn
          ? 'Could not reach PubMed — check connection.'
          : 'تعذر الاتصال بـ PubMed — تحقق من الإنترنت.'
      );
    } finally {
      setLoading(false);
    }
  };

  // Priority topics for PubMed: registered products FIRST
  const pubmedTopics = useMemo(() => {
    const prodTopics = data.products
      .map((p) => (p.generic || p.name || '').trim())
      .filter(Boolean);
    const seen = new Set<string>();
    const out: { label: string; isRegistered: boolean }[] = [];
    prodTopics.forEach((t) => {
      const k = t.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push({ label: t, isRegistered: true });
      }
    });
    DEFAULT_PUBMED_TOPICS.forEach((t) => {
      const k = t.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push({ label: t, isRegistered: false });
      }
    });
    return out;
  }, [data.products]);

  const refSpecialties = useMemo(() => {
    const s = new Set<string>();
    OFFLINE_REFS.forEach((r) => {
      r.specialty.split('/').forEach((sp) => s.add(sp.trim()));
    });
    return Array.from(s);
  }, []);

  // Clinical Guide sorted with REGISTERED PRODUCTS FIRST
  const filteredRefs = useMemo(() => {
    const list = OFFLINE_REFS.filter((r) => {
      if (refSpecialty && !r.specialty.includes(refSpecialty)) return false;
      return matchesSmartSearch(
        [r.name, r.drugClass, r.specialty, r.dose, r.highlights.join(' '), r.objection, r.response],
        refSearch
      );
    });
    return list.sort((a, b) => {
      const aHit = findMatchingProduct(`${a.name} ${a.drugClass}`, data.products) ? 1 : 0;
      const bHit = findMatchingProduct(`${b.name} ${b.drugClass}`, data.products) ? 1 : 0;
      return bHit - aHit;
    });
  }, [refSearch, refSpecialty, data.products]);

  // Personal Cards sorted with REGISTERED PRODUCTS FIRST
  const filteredCards = useMemo(() => {
    const list = data.library.filter((c) =>
      matchesSmartSearch([c.title, c.dose, c.key, c.inter], libSearch)
    );
    return list.sort((a, b) => {
      const aHit = findMatchingProduct(a.title, data.products) ? 1 : 0;
      const bHit = findMatchingProduct(b.title, data.products) ? 1 : 0;
      if (bHit !== aHit) return bHit - aHit;
      return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
    });
  }, [data.library, libSearch, data.products]);

  const filteredProducts = useMemo(
    () =>
      data.products.filter((p) =>
        matchesSmartSearch([p.name, p.generic, p.doses, p.bonus], prodSearch)
      ),
    [data.products, prodSearch]
  );

  const activeSlide = presenterSlides[presenterIdx] || null;

  return (
    <div className="space-y-4">
      {/* Executive Header Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-[#073a37] text-white p-5 sm:p-6 ring-1 ring-[#c29b4d]/40 shadow-lg shadow-teal-950/15">
        <img
          src={libraryBanner}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-75"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-l from-[#063330]/94 via-[#084540]/82 to-[#0a4f4a]/55"
        />
        <div className="relative z-10 flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-xl">
            <div className="flex items-center gap-2">
              <span className="w-6 h-[1px] bg-[#d6b267]" aria-hidden="true" />
              <span className="text-[11px] font-medium text-[#f0d89e] tracking-wide">
                {isEn ? 'Unified Clinical Detailing Toolkit' : 'حقيبة التفصيل العلمي الموحّدة'}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
              {isEn ? 'Scientific Library' : 'المكتبة العلمية الذكية'}
            </h2>
            <p className="text-xs sm:text-sm text-teal-100/90 leading-relaxed">
              {isEn
                ? 'Priority to your registered products, auto-generated detailing cards, unified layout for PubMed summaries, and offline guides.'
                : 'أولوية تلقائية لأصنافك المسجلة، وتوليد بطاقات تلقائي بنفس ترتيب وتصميم الدليل والاعتراضات.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm">
            <div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#f0d89e]">
                {data.products.length}
              </div>
              <div className="text-[11px] text-teal-100/80">
                {isEn ? 'Registered' : 'أصنافك المسجلة'}
              </div>
            </div>
            <div className="w-[1px] h-8 bg-white/20" aria-hidden="true" />
            <div>
              <div className="text-xl font-bold font-mono tabular-nums text-white">
                {data.library.length}
              </div>
              <div className="text-[11px] text-teal-100/80">
                {isEn ? 'My cards' : 'بطاقة خاصة'}
              </div>
            </div>
            <div className="w-[1px] h-8 bg-white/20" aria-hidden="true" />
            <div>
              <div className="text-xl font-bold font-mono tabular-nums text-white">
                {OFFLINE_REFS.length}
              </div>
              <div className="text-[11px] text-teal-100/80">
                {isEn ? 'Guides' : 'دليل مرجعي'}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Auto-generate banner when user has registered products without detailing cards */}
      {missingProductCards.length > 0 && (
        <div className="luxury-card rounded-2xl bg-gradient-to-l from-[#c29b4d]/15 via-white/95 to-teal-50/70 dark:from-[#c29b4d]/15 dark:via-slate-900 dark:to-teal-950/35 border border-[#c29b4d]/45 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs text-slate-800 dark:text-slate-100">
            <Wand2 className="w-4 h-4 text-[#9a762b] dark:text-[#e2c278] shrink-0" />
            <span>
              {isEn
                ? `${missingProductCards.length} registered products don't have detailing cards yet.`
                : `لديك ${missingProductCards.length} صنف مسجل بدون بطاقة علمية جاهزة في مكتبتك.`}
            </span>
          </div>
          <button
            type="button"
            onClick={handleAutoGenerateCards}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-xl bg-gradient-to-l from-teal-700 to-teal-800 text-white text-xs font-semibold shadow-xs shrink-0"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>{isEn ? 'Auto-generate cards' : 'توليد بطاقات تلقائية الآن'}</span>
          </button>
        </div>
      )}

      {/* 4 Clean Sub-tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 p-1 rounded-2xl bg-slate-200/75 dark:bg-slate-800/85 gap-1">
        {(
          [
            ['reference', isEn ? 'Clinical Guide' : 'الدليل والاعتراضات', FlaskConical],
            ['cards', isEn ? 'My Cards' : 'بطاقاتي العلمية', BookOpen],
            ['products', isEn ? 'My Products' : 'ملخص أصنافي', Package],
            ['pubmed', isEn ? 'PubMed' : 'بحث PubMed', Search],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`min-h-[42px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all ${
              subTab === id
                ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs ring-1 ring-[#c29b4d]/40'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: Curated Offline Pharmacology & Objection Handling (Registered products FIRST) */}
      {subTab === 'reference' && (
        <section className="space-y-4">
          <div className="luxury-card rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
                <input
                  type="search"
                  value={refSearch}
                  onChange={(e) => setRefSearch(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Search drug, class, or objection...'
                      : 'ابحث باسم المادة العلمية أو الفئة أو اعتراض الطبيب...'
                  }
                  className="w-full min-h-[42px] pr-9 pl-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (filteredRefs.length === 0) return;
                  setPresenterSlides(filteredRefs.map(refToSlide));
                  setPresenterIdx(0);
                }}
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-gradient-to-l from-teal-700 to-teal-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 shadow-xs"
              >
                <Presentation className="w-4 h-4" />
                <span>{isEn ? 'Present Deck' : 'وضع العرض للطبيب'}</span>
              </button>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setRefSpecialty('')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                  refSpecialty === ''
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {isEn ? 'All specialties' : 'كل الاختصاصات'}
              </button>
              {refSpecialties.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setRefSpecialty(sp === refSpecialty ? '' : sp)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                    refSpecialty === sp
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {sp}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Registered products appear first automatically. Educational reference — always follow the approved leaflet.'
                : 'الأصناف المطابقة لمحفظتك تظهر في الأعلى أولاً تلقائياً · محتوى تدريبي جاهز بدون نت.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredRefs.map((r, idx) => {
              const matchedProd = findMatchingProduct(`${r.name} ${r.drugClass}`, data.products);
              return (
                <article
                  key={r.id}
                  className={`luxury-card relative overflow-hidden rounded-2xl bg-white/95 dark:bg-slate-900/95 border p-4 sm:p-5 flex flex-col justify-between gap-3.5 ${
                    matchedProd
                      ? 'border-[#c29b4d]/75 ring-1 ring-[#c29b4d]/30'
                      : 'border-slate-200/90 dark:border-slate-800/90'
                  }`}
                >
                  <div className="h-[2px] -mx-4 sm:-mx-5 -mt-4 sm:-mt-5 mb-1 gold-rule opacity-75" aria-hidden="true" />
                  <CardMolecularWatermark className="w-32 h-22 absolute -bottom-2 -left-2 text-teal-700/[0.06] dark:text-teal-300/[0.06]" />

                  <div className="relative z-10 space-y-2.5">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-bold text-teal-900 dark:text-teal-300">
                          {r.name}
                        </h3>
                        {matchedProd && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#8a6a28] dark:text-[#e2c278] shrink-0">
                            <Star className="w-3 h-3 fill-current" />
                            <span>{isEn ? 'My product' : 'صنفك المسجل'}</span>
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                        {r.drugClass} · {r.specialty}
                        {matchedProd ? ` · ${matchedProd.name}` : ''}
                      </p>
                    </div>

                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      <strong className="text-slate-900 dark:text-white">
                        {isEn ? 'Dosing: ' : 'الجرعة والتوقيت: '}
                      </strong>
                      {matchedProd?.doses || r.dose}
                    </p>

                    <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300 leading-relaxed list-disc pr-4">
                      {r.highlights.map((h, i) => (
                        <li key={i}>{h}</li>
                      ))}
                    </ul>

                    <p className="text-[11px] text-amber-800 dark:text-amber-300/90 bg-amber-50/75 dark:bg-amber-950/30 border-r-2 border-amber-500 pr-2.5 pl-2 py-1.5 rounded-l-lg leading-relaxed">
                      <strong>{isEn ? 'Cautions: ' : 'تنبيهات: '}</strong>
                      {r.cautions}
                    </p>

                    <div className="rounded-xl bg-teal-50/60 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-800/50 p-3 space-y-1">
                      <p className="text-[11px] font-semibold text-teal-900 dark:text-teal-300">
                        {isEn ? 'Doctor objection: ' : 'اعتراض شائع: '}
                        <span className="font-normal text-slate-700 dark:text-slate-200">
                          {r.objection}
                        </span>
                      </p>
                      <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                        <strong className="text-[#8a6a28] dark:text-[#e2c278]">
                          {isEn ? 'Scientific reply: ' : 'رد علمي هادئ: '}
                        </strong>
                        {r.response}
                      </p>
                    </div>
                  </div>

                  <div className="relative z-10 flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setPresenterSlides(filteredRefs.map(refToSlide));
                        setPresenterIdx(idx);
                      }}
                      className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                    >
                      <Presentation className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Present' : 'عرض أمام الطبيب'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openNewCardEditor({
                          title: matchedProd ? `${matchedProd.name} (${r.name})` : r.name,
                          subtitle: `${r.drugClass} · ${r.specialty}`,
                          dose: matchedProd?.doses || r.dose,
                          highlights: r.highlights,
                          cautions: r.cautions,
                          objection: r.objection,
                          response: r.response,
                        })
                      }
                      className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:border-teal-600/50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Save' : 'حفظ ببطاقاتي'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyText(formatRefText(r))}
                      className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 ms-auto"
                      title={isEn ? 'Copy' : 'نسخ'}
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 2: Personal Offline Detailing Cards — EXACT SAME LAYOUT & ORDER AS CLINICAL GUIDE */}
      {subTab === 'cards' && (
        <section className="space-y-4">
          <div className="luxury-card rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {isEn ? 'My Detailing Cards' : 'بطاقاتي العلمية (نفس تصميم الدليل)'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isEn
                    ? 'Cards matching your registered products are prioritized at the top.'
                    : 'كل بطاقة مضافة (من PubMed أو تلقائياً أو يدوياً) تظهر بنفس ترتيب بطاقات الدليل والاعتراضات.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {data.products.length > 0 && (
                  <button
                    type="button"
                    onClick={handleAutoGenerateCards}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-[#c29b4d]/60 bg-[#c29b4d]/10 text-[#8a6a28] dark:text-[#e2c278] text-xs font-semibold"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Auto-generate' : 'توليد تلقائي'}</span>
                  </button>
                )}
                {filteredCards.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPrintOpen(true)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Print PDF' : 'طباعة PDF'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openNewCardEditor()}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  <span>{isEn ? 'New Card' : 'بطاقة جديدة'}</span>
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
              <input
                type="search"
                value={libSearch}
                onChange={(e) => setLibSearch(e.target.value)}
                placeholder={isEn ? 'Search your cards...' : 'بحث ذكي في بطاقاتك...'}
                className="w-full min-h-[42px] pr-9 pl-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
          </div>

          {filteredCards.length === 0 ? (
            <div className="luxury-card py-12 px-4 text-center text-sm text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl bg-white/80 dark:bg-slate-900/70 space-y-3">
              <BookOpen className="w-7 h-7 mx-auto opacity-50" />
              <p>
                {data.library.length === 0
                  ? isEn
                    ? 'No cards saved yet.'
                    : 'لا توجد بطاقات بعد — ولّدها تلقائياً من أصنافك أو احفظ من PubMed أو الدليل.'
                  : isEn
                    ? 'No matching cards.'
                    : 'لا توجد نتائج مطابقة.'}
              </p>
              {data.library.length === 0 && (
                <div className="flex flex-wrap justify-center gap-2">
                  {data.products.length > 0 && (
                    <button
                      type="button"
                      onClick={handleAutoGenerateCards}
                      className="min-h-[38px] px-4 rounded-xl bg-teal-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Auto-generate from products' : 'توليد بطاقات تلقائية لأصنافي'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openNewCardEditor()}
                    className="min-h-[38px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                  >
                    {isEn ? 'Add manual card' : 'إنشاء بطاقة يدوياً'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubTab('pubmed')}
                    className="min-h-[38px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                  >
                    {isEn ? 'Search PubMed' : 'بحث في PubMed'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredCards.map((c, idx) => {
                const parsed = parseStructuredCard(c);
                const matchedProd = findMatchingProduct(c.title, data.products);
                return (
                  <article
                    key={c.id}
                    className={`luxury-card relative overflow-hidden rounded-2xl bg-white/95 dark:bg-slate-900/95 border p-4 sm:p-5 flex flex-col justify-between gap-3.5 ${
                      matchedProd
                        ? 'border-[#c29b4d]/75 ring-1 ring-[#c29b4d]/30'
                        : 'border-slate-200/90 dark:border-slate-800/90'
                    }`}
                  >
                    <div className="h-[2px] -mx-4 sm:-mx-5 -mt-4 sm:-mt-5 mb-1 gold-rule opacity-75" aria-hidden="true" />
                    <CardMolecularWatermark className="w-32 h-22 absolute -bottom-2 -left-2 text-teal-700/[0.06] dark:text-teal-300/[0.06]" />

                    {/* EXACT SAME ORDER & STYLE AS CLINICAL GUIDE */}
                    <div className="relative z-10 space-y-2.5">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-base font-bold text-teal-900 dark:text-teal-300 leading-snug">
                            {c.title}
                          </h3>
                          <div className="flex items-center gap-1 shrink-0">
                            {matchedProd && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#8a6a28] dark:text-[#e2c278] me-1">
                                <Star className="w-3 h-3 fill-current" />
                                <span>{isEn ? 'My product' : 'صنفك'}</span>
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditCardEditor(c)}
                              className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                              aria-label={isEn ? 'Edit' : 'تعديل'}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteId(c.id)}
                              className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              aria-label={isEn ? 'Delete' : 'حذف'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        {parsed.subtitle && (
                          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                            {parsed.subtitle}
                          </p>
                        )}
                      </div>

                      {c.dose && (
                        <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                          <strong className="text-slate-900 dark:text-white">
                            {isEn ? 'Dosing: ' : 'الجرعة والتوقيت: '}
                          </strong>
                          {c.dose}
                        </p>
                      )}

                      {parsed.highlights.length > 0 && (
                        <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300 leading-relaxed list-disc pr-4">
                          {parsed.highlights.map((h, i) => (
                            <li key={i}>{h}</li>
                          ))}
                        </ul>
                      )}

                      {parsed.cautions && (
                        <p className="text-[11px] text-amber-800 dark:text-amber-300/90 bg-amber-50/75 dark:bg-amber-950/30 border-r-2 border-amber-500 pr-2.5 pl-2 py-1.5 rounded-l-lg leading-relaxed">
                          <strong>{isEn ? 'Cautions / Ref: ' : 'تنبيهات: '}</strong>
                          {parsed.cautions}
                        </p>
                      )}

                      {(parsed.objection || parsed.response) && (
                        <div className="rounded-xl bg-teal-50/60 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-800/50 p-3 space-y-1">
                          {parsed.objection && (
                            <p className="text-[11px] font-semibold text-teal-900 dark:text-teal-300">
                              {isEn ? 'Doctor objection: ' : 'اعتراض شائع: '}
                              <span className="font-normal text-slate-700 dark:text-slate-200">
                                {parsed.objection}
                              </span>
                            </p>
                          )}
                          {parsed.response && (
                            <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                              <strong className="text-[#8a6a28] dark:text-[#e2c278]">
                                {isEn ? 'Scientific reply: ' : 'رد علمي هادئ: '}
                              </strong>
                              {parsed.response}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="relative z-10 flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setPresenterSlides(filteredCards.map(cardToSlide));
                          setPresenterIdx(idx);
                        }}
                        className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                      >
                        <Presentation className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Present' : 'عرض أمام الطبيب'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyText(formatCardText(c))}
                        className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                        title={isEn ? 'Copy' : 'نسخ'}
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <a
                        href={getWhatsAppUrl(formatCardText(c), '')}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-lg bg-emerald-700 text-white"
                        title="WhatsApp"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                      </a>
                      {c.pdf && /^https?:\/\//i.test(c.pdf) && (
                        <a
                          href={c.pdf}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline ms-auto"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Ref' : 'المرجع'}</span>
                        </a>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: Linked Company Products */}
      {subTab === 'products' && (
        <section className="luxury-card rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isEn ? 'My Portfolio Quick Sheets' : 'ملخص أصنافي الجاهز للعرض'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isEn
                  ? 'Synced automatically with your registered products.'
                  : 'مرتبط تلقائياً بأصنافك مع إمكانية توليد بطاقات علمية تلقائية لكل صنف.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {missingProductCards.length > 0 && (
                <button
                  type="button"
                  onClick={handleAutoGenerateCards}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-[#c29b4d]/60 bg-[#c29b4d]/10 text-[#8a6a28] dark:text-[#e2c278] text-xs font-semibold"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Auto-generate cards' : 'توليد بطاقات تلقائية'}</span>
                </button>
              )}
              {filteredProducts.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPresenterSlides(filteredProducts.map(productToSlide));
                    setPresenterIdx(0);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                >
                  <Presentation className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Present all' : 'عرض الكل'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
            <input
              type="search"
              value={prodSearch}
              onChange={(e) => setProdSearch(e.target.value)}
              placeholder={isEn ? 'Search your products...' : 'ابحث في أصنافك المسجلة...'}
              className="w-full min-h-[42px] pr-9 pl-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          {filteredProducts.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl space-y-2">
              <Package className="w-7 h-7 mx-auto opacity-50" />
              <p>
                {data.products.length === 0
                  ? isEn
                    ? 'Add your products in the Plan tab to view them here.'
                    : 'أضف أصناف شركتك في قسم الخطة لتظهر هنا تلقائياً كبطاقات جاهزة.'
                  : isEn
                    ? 'No matching products.'
                    : 'لا توجد أصناف مطابقة للبحث.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredProducts.map((p, idx) => {
                const priceCurr = p.priceCurrency || data.settings.currency;
                return (
                  <div
                    key={p.id}
                    className="rounded-xl border border-[#c29b4d]/45 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div>
                        <h3 className="text-sm font-bold text-teal-900 dark:text-teal-300">
                          {p.name}
                        </h3>
                        {p.generic && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {p.generic}
                          </p>
                        )}
                      </div>
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs pt-1 border-t border-slate-100 dark:border-slate-800">
                        <div>
                          <dt className="text-[10px] text-slate-500 dark:text-slate-400">
                            {isEn ? 'Price' : 'السعر'}
                          </dt>
                          <dd className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                            {p.price ? formatMoney(p.price, priceCurr, loc) : '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] text-slate-500 dark:text-slate-400">
                            {isEn ? 'Stock' : 'المخزون'}
                          </dt>
                          <dd className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                            {p.stock}
                          </dd>
                        </div>
                        {p.bonus && (
                          <div>
                            <dt className="text-[10px] text-slate-500 dark:text-slate-400">
                              {isEn ? 'Bonus' : 'البونص'}
                            </dt>
                            <dd className="font-medium text-teal-700 dark:text-teal-400">
                              {p.bonus}
                            </dd>
                          </div>
                        )}
                        {p.deal ? (
                          <div>
                            <dt className="text-[10px] text-slate-500 dark:text-slate-400">
                              {isEn ? 'Deal' : 'الديل'}
                            </dt>
                            <dd className="font-mono font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                              {formatMoney(p.deal, p.dealCurrency, loc)}
                            </dd>
                          </div>
                        ) : null}
                      </dl>
                      {p.doses && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          <strong>{isEn ? 'Dose: ' : 'الجرعة: '}</strong>
                          {p.doses}
                        </p>
                      )}
                      {p.expiry && (
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {isEn ? 'Expiry: ' : 'النفاذ: '}
                          {p.expiry}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setPresenterSlides(filteredProducts.map(productToSlide));
                          setPresenterIdx(idx);
                        }}
                        className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                      >
                        <Presentation className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Present' : 'عرض'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          upsertLibraryCard(buildStructuredCardFromProduct(p));
                          setSubTab('cards');
                          showToast(
                            isEn
                              ? 'Structured card created!'
                              : 'تمت إضافة بطاقة علمية تلقائية بنفس تصميم الدليل!'
                          );
                        }}
                        className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        <Wand2 className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Auto Card' : 'توليد بطاقة'}</span>
                      </button>
                      <a
                        href={getWhatsAppUrl(formatProductText(p), '')}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded-lg bg-emerald-700 text-white ms-auto"
                        title="WhatsApp"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 4: Live PubMed Search — Registered Products FIRST & One-Tap Unified Summary Card */}
      {subTab === 'pubmed' && (
        <section className="luxury-card rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 p-4 sm:p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isEn ? 'PubMed Search & Study Lookup' : 'البحث العلمي المباشر في PubMed'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isOnline
                ? isEn
                  ? 'Registered products appear first. Added summary cards automatically match the Clinical Guide layout.'
                  : 'أصنافك المسجلة تظهر أولاً للبحث السريع — وأي بطاقة ملخص تُضاف تظهر تلقائياً بنفس ترتيب وتصميم الدليل والاعتراضات.'
                : isEn
                  ? 'Offline — local reference abstracts remain available.'
                  : 'أنت بدون إنترنت — عرض المراجع المحلية المحفوظة.'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {pubmedTopics.map((topic) => (
              <button
                key={topic.label}
                type="button"
                onClick={() => {
                  setQuery(topic.label);
                  void runPubmedSearch(topic.label, '');
                }}
                className={`inline-flex items-center gap-1 min-h-[32px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
                  topic.isRegistered
                    ? 'bg-[#c29b4d]/15 border border-[#c29b4d]/50 text-[#7d5f21] dark:text-[#e8ca85]'
                    : 'bg-slate-100 dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950/40 text-slate-700 dark:text-slate-200'
                }`}
              >
                {topic.isRegistered && <Star className="w-3 h-3 fill-current" />}
                <span>{topic.label}</span>
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runPubmedSearch(query, studyUrl);
            }}
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            <input
              type="text"
              dir="ltr"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Drug name or clinical keyword (e.g. Empagliflozin)"
              className="min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-left"
            />
            <input
              type="text"
              dir="ltr"
              value={studyUrl}
              onChange={(e) => setStudyUrl(e.target.value)}
              placeholder="PMID or PubMed URL (optional)"
              className="min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-left"
            />
            <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {loading
                    ? isEn
                      ? 'Fetching...'
                      : 'جارٍ الجلب...'
                    : isEn
                      ? 'Fetch Abstracts'
                      : 'جلب الملخصات'}
                </span>
              </button>
              <a
                href={
                  /^https?:\/\//i.test(studyUrl.trim())
                    ? studyUrl.trim()
                    : `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(query.trim() || 'Empagliflozin')}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>PubMed</span>
              </a>
              {status && <span className="text-xs text-slate-500 dark:text-slate-400">{status}</span>}
            </div>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {studies.map((st, idx) => {
              const matchedProd = findMatchingProduct(`${st.drug} ${st.studyTitle}`, data.products);
              const previewCard = buildStructuredCardFromStudy(st);
              const parsed = parseStructuredCard(previewCard);
              return (
                <article
                  key={idx}
                  className={`luxury-card relative overflow-hidden rounded-2xl bg-white/95 dark:bg-slate-900/95 border p-4 sm:p-5 flex flex-col justify-between gap-3.5 ${
                    matchedProd
                      ? 'border-[#c29b4d]/75 ring-1 ring-[#c29b4d]/30'
                      : 'border-slate-200/90 dark:border-slate-800/90'
                  }`}
                >
                  <div className="h-[2px] -mx-4 sm:-mx-5 -mt-4 sm:-mt-5 mb-1 gold-rule opacity-70" aria-hidden="true" />
                  <div className="space-y-2.5">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-bold text-teal-900 dark:text-teal-300 leading-snug">
                          {previewCard.title}
                        </h3>
                        {matchedProd && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#8a6a28] dark:text-[#e2c278] shrink-0">
                            <Star className="w-3 h-3 fill-current" />
                            <span>{isEn ? 'My product' : 'صنفك المسجل'}</span>
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                        {parsed.subtitle}
                      </p>
                    </div>
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-snug">
                      {st.studyTitle}
                    </p>
                    <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300 leading-relaxed list-disc pr-4">
                      {parsed.highlights.map((h, i) => (
                        <li key={i}>{h}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => handleSaveStudyDirect(st)}
                      className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Add summary card' : 'إضافة بطاقة ملخص'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewStudy(st)}
                      className="min-h-[36px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                    >
                      {isEn ? 'Read full' : 'قراءة الملخص'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Full-Screen Clinic Presenter Mode */}
      {activeSlide && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-6"
          onClick={() => setPresenterSlides([])}
        >
          <div
            className="w-full max-w-3xl max-h-[92vh] rounded-3xl overflow-hidden bg-white dark:bg-slate-900 shadow-2xl border border-[#c29b4d]/50 flex flex-col animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative overflow-hidden bg-gradient-to-l from-[#063330] via-[#0a4f4a] to-[#0f766e] text-white p-5 sm:p-6">
              <CardMolecularWatermark className="w-48 h-32 absolute -top-2 -left-4 text-white/15" />
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="space-y-1">
                  {activeSlide.subtitle && (
                    <p className="text-xs font-medium text-[#f0d89e]">{activeSlide.subtitle}</p>
                  )}
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                    {activeSlide.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setPresenterSlides([])}
                  className="min-w-[40px] min-h-[40px] rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center text-white shrink-0"
                  aria-label={isEn ? 'Close' : 'إغلاق'}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="h-[2px] -mx-5 sm:-mx-6 mt-5 -mb-5 sm:-mb-6 gold-rule opacity-90" />
            </div>

            <div className="overflow-y-auto flex-1 p-5 sm:p-7 space-y-5 text-slate-800 dark:text-slate-100">
              {activeSlide.dose && (
                <div className="space-y-1">
                  <h3 className="text-xs font-bold text-teal-800 dark:text-teal-400">
                    {isEn ? 'Dosage & Timing' : 'الجرعة والتوقيت'}
                  </h3>
                  <p className="text-base sm:text-lg font-medium leading-relaxed">
                    {activeSlide.dose}
                  </p>
                </div>
              )}

              {activeSlide.highlights.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-teal-800 dark:text-teal-400">
                    {isEn ? 'Key Clinical Highlights' : 'أبرز النقاط العلمية'}
                  </h3>
                  <ul className="space-y-2 text-sm sm:text-base leading-relaxed list-disc pr-5">
                    {activeSlide.highlights.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                </div>
              )}

              {activeSlide.cautions && (
                <div className="text-xs sm:text-sm text-amber-900 dark:text-amber-200 bg-amber-50/80 dark:bg-amber-950/35 border-r-2 border-amber-500 pr-3 pl-3 py-2.5 rounded-l-xl leading-relaxed">
                  <strong>{isEn ? 'Cautions: ' : 'تنبيهات: '}</strong>
                  {activeSlide.cautions}
                </div>
              )}

              {(activeSlide.objection || activeSlide.response) && (
                <div className="rounded-2xl bg-teal-50/75 dark:bg-teal-950/35 border border-[#c29b4d]/40 p-4 space-y-1.5">
                  {activeSlide.objection && (
                    <p className="text-xs font-semibold text-teal-900 dark:text-teal-300">
                      {isEn ? 'Doctor objection: ' : 'اعتراض شائع: '}
                      <span className="font-normal text-slate-700 dark:text-slate-200">
                        {activeSlide.objection}
                      </span>
                    </p>
                  )}
                  {activeSlide.response && (
                    <p className="text-sm sm:text-base leading-relaxed">
                      <strong className="text-[#8a6a28] dark:text-[#e2c278]">
                        {isEn ? 'Scientific reply: ' : 'رد علمي هادئ: '}
                      </strong>
                      {activeSlide.response}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={presenterIdx === 0}
                  onClick={() => setPresenterIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold disabled:opacity-40"
                >
                  <ChevronRight className="w-4 h-4" />
                  <span>{isEn ? 'Prev' : 'السابق'}</span>
                </button>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  {presenterIdx + 1} / {presenterSlides.length}
                </span>
                <button
                  type="button"
                  disabled={presenterIdx >= presenterSlides.length - 1}
                  onClick={() =>
                    setPresenterIdx((i) => Math.min(presenterSlides.length - 1, i + 1))
                  }
                  className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold disabled:opacity-40"
                >
                  <span>{isEn ? 'Next' : 'التالي'}</span>
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(
                      [
                        activeSlide.title,
                        activeSlide.dose ? `الجرعة: ${activeSlide.dose}` : '',
                        ...activeSlide.highlights.map((h) => `• ${h}`),
                        activeSlide.cautions || '',
                        activeSlide.objection ? `اعتراض: ${activeSlide.objection}` : '',
                        activeSlide.response ? `رد: ${activeSlide.response}` : '',
                      ]
                        .filter(Boolean)
                        .join('\n')
                    )
                  }
                  className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Copy' : 'نسخ'}</span>
                </button>
                {activeSlide.referenceUrl && /^https?:\/\//i.test(activeSlide.referenceUrl) && (
                  <a
                    href={activeSlide.referenceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-xl bg-teal-700 text-white text-xs font-semibold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Ref' : 'المرجع'}</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Structured Add / Edit Card Modal */}
      <Modal
        open={editorOpen}
        onClose={() => {
          setEditorOpen(false);
          setEditingCardId(null);
        }}
        title={
          editingCardId
            ? isEn
              ? 'Edit Detailing Card'
              : 'تعديل البطاقة العلمية'
            : isEn
              ? 'Add Structured Detailing Card'
              : 'إضافة بطاقة بنفس تنسيق الدليل'
        }
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveCard} className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {isEn ? 'Drug name & active ingredient *' : 'اسم الدواء والمادة الفعالة *'}
            </label>
            <input
              type="text"
              required
              value={lTitle}
              onChange={(e) => setLTitle(e.target.value)}
              placeholder="Empagliflozin 10mg"
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {isEn ? 'Drug class & specialty' : 'الفئة الدوائية والاختصاص'}
            </label>
            <input
              type="text"
              value={lMeta}
              onChange={(e) => setLMeta(e.target.value)}
              placeholder="SGLT2 Inhibitor · باطنية / قلبية"
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {isEn ? 'Dosage & timing' : 'الجرعة والتوقيت'}
            </label>
            <input
              type="text"
              value={lDose}
              onChange={(e) => setLDose(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {isEn ? 'Key clinical points (one per line)' : 'أبرز النقاط العلمية (نقطة في كل سطر)'}
            </label>
            <textarea
              rows={3}
              value={lKey}
              onChange={(e) => setLKey(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {isEn ? 'Cautions / reference' : 'التنبيهات والتحذيرات / المرجع'}
            </label>
            <textarea
              rows={2}
              value={lCautions}
              onChange={(e) => setLCautions(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-2.5">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Common doctor objection' : 'اعتراض شائع للطبيب'}
              </label>
              <input
                type="text"
                value={lObjection}
                onChange={(e) => setLObjection(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Calm scientific reply' : 'الرد العلمي الهادئ'}
              </label>
              <textarea
                rows={2}
                value={lResponse}
                onChange={(e) => setLResponse(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {isEn ? 'Reference URL (optional)' : 'رابط دراسة أو PDF (اختياري)'}
            </label>
            <input
              type="url"
              dir="ltr"
              value={lPdf}
              onChange={(e) => setLPdf(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-left"
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setEditorOpen(false);
                setEditingCardId(null);
              }}
              className="min-h-[40px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              {isEn ? 'Cancel' : 'إلغاء'}
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold"
            >
              {editingCardId
                ? isEn
                  ? 'Save Changes'
                  : 'حفظ التعديلات'
                : isEn
                  ? 'Save Card'
                  : 'حفظ البطاقة'}
            </button>
          </div>
        </form>
      </Modal>

      {/* PubMed Preview Modal */}
      <Modal
        open={Boolean(previewStudy)}
        onClose={() => setPreviewStudy(null)}
        title={previewStudy?.drug || ''}
        subtitle={previewStudy?.journal}
      >
        {previewStudy && (
          <div className="space-y-4">
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
              {previewStudy.studyTitle}
            </h4>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {previewStudy.abstract}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  const st = previewStudy;
                  setPreviewStudy(null);
                  handleSaveStudyDirect(st);
                }}
                className="min-h-[40px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
              >
                {isEn ? 'Add Summary Card' : 'إضافة بطاقة ملخص فوراً'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const st = previewStudy;
                  const card = buildStructuredCardFromStudy(st);
                  const parsed = parseStructuredCard(card);
                  setPreviewStudy(null);
                  openNewCardEditor({
                    title: card.title,
                    subtitle: parsed.subtitle,
                    dose: card.dose,
                    highlights: parsed.highlights,
                    cautions: parsed.cautions,
                    objection: parsed.objection,
                    response: parsed.response,
                    pdf: card.pdf,
                  });
                }}
                className="min-h-[40px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                {isEn ? 'Edit first' : 'تعديل قبل الحفظ'}
              </button>
              {previewStudy.url && (
                <a
                  href={previewStudy.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>PubMed</span>
                </a>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Print PDF Preview */}
      <PrintPreviewModal
        open={printOpen}
        title={isEn ? 'Offline Scientific Library' : 'بطاقات المكتبة العلمية'}
        subtitle={`${filteredCards.length} ${isEn ? 'cards' : 'بطاقة'}`}
        headers={[
          isEn ? 'Drug' : 'الدواء',
          isEn ? 'Dosage' : 'الجرعة',
          isEn ? 'Highlights' : 'النقاط العلمية',
          isEn ? 'Cautions & Objection' : 'التنبيهات والاعتراضات',
        ]}
        rows={filteredCards.map((c) => [c.title, c.dose || '', c.key || '', c.inter || ''])}
        onClose={() => setPrintOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteId)}
        message={isEn ? 'Move this card to trash?' : 'نقل هذه البطاقة إلى المحذوفات؟'}
        confirmLabel={isEn ? 'Move to Trash' : 'نقل للمحذوفات'}
        cancelLabel={isEn ? 'Cancel' : 'إلغاء'}
        onConfirm={() => {
          if (deleteId) deleteLibraryCard(deleteId);
          setDeleteId(null);
        }}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
};
