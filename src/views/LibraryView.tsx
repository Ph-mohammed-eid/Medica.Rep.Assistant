import React, { useState } from 'react';
import { BookOpen, ExternalLink, Plus, Search, Trash2 } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { makeId, matchesSmartSearch } from '../lib/utils';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';

interface StudyItem {
  drug: string;
  studyTitle: string;
  journal: string;
  abstract: string;
  url: string;
}

const OFFLINE_REFS: StudyItem[] = [
  {
    drug: 'Empagliflozin',
    studyTitle: 'Empagliflozin Cardiovascular and Renal Protection',
    journal: 'مرجع محلي أوفلاين',
    abstract:
      'تُظهر الدراسات السريرية الكبرى أن Empagliflozin يقلّل خطر الاستشفاء بسبب فشل القلب ويبطئ تراجع وظائف الكلى لدى مرضى السكري من النوع الثاني.',
    url: '',
  },
  {
    drug: 'Rosuvastatin',
    studyTitle: 'Rosuvastatin Efficacy in LDL-C Reduction',
    journal: 'مرجع محلي أوفلاين',
    abstract:
      'يوفر Rosuvastatin خفضاً قوياً لكوليسترول LDL-C بجرعات منخفضة مع عمر نصف طويل يدعم مرونة الجرعة اليومية.',
    url: '',
  },
  {
    drug: 'Esomeprazole',
    studyTitle: 'Esomeprazole Timing and Acid Suppression',
    journal: 'مرجع محلي أوفلاين',
    abstract:
      'أفضل فعالية تتحقق عند إعطاء Esomeprazole قبل الوجبة الرئيسية بـ 30–60 دقيقة لتثبيط المضخات النشطة.',
    url: '',
  },
];

type LibrarySubTab = 'cards' | 'pubmed';

export const LibraryView: React.FC = () => {
  const { data, isOnline, upsertLibraryCard, deleteLibraryCard, showToast } = useWorkspace();
  const isEn = data.settings.lang === 'en';

  const [subTab, setSubTab] = useState<LibrarySubTab>('cards');
  const [addModalOpen, setAddModalOpen] = useState(false);

  const [query, setQuery] = useState('Empagliflozin');
  const [studyUrl, setStudyUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [studies, setStudies] = useState<StudyItem[]>(OFFLINE_REFS);
  const [previewStudy, setPreviewStudy] = useState<StudyItem | null>(null);

  const [libSearch, setLibSearch] = useState('');
  const [lTitle, setLTitle] = useState('');
  const [lDose, setLDose] = useState('');
  const [lKey, setLKey] = useState('');
  const [lInter, setLInter] = useState('');
  const [lPdf, setLPdf] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const handlePubmedSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim() || 'Empagliflozin';
    if (!isOnline) {
      setStatus(
        isEn
          ? 'Offline — showing saved local references.'
          : 'أنت بدون إنترنت — عرض المراجع المحلية المحفوظة.'
      );
      const ql = q.toLowerCase();
      const hits = OFFLINE_REFS.filter((r) => r.drug.toLowerCase().includes(ql));
      setStudies(hits.length ? hits : OFFLINE_REFS);
      return;
    }

    setLoading(true);
    setStatus(isEn ? 'Searching PubMed...' : 'جارٍ البحث في PubMed...');
    try {
      let ids: string[] = [];
      if (studyUrl.trim()) {
        const m =
          studyUrl.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/i) || studyUrl.match(/\b(\d{7,9})\b/);
        if (m) ids = [m[1]];
      }

      if (!ids.length) {
        const sr = await fetch(
          `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=3&sort=date&term=${encodeURIComponent(q)}`
        );
        const sd = await sr.json();
        ids = sd?.esearchresult?.idlist || [];
      }

      if (!ids.length) {
        setStatus(isEn ? 'No studies found — showing local refs.' : 'لا توجد نتائج — عرض المراجع المحلية.');
        setStudies(OFFLINE_REFS);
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
          url: pmid ? `https://pubmed.ncbi.nlm.nih.gov/${pmid}/` : studyUrl.trim(),
        };
      });
      setStudies(parsed.length ? parsed : OFFLINE_REFS);
      setStatus(
        isEn
          ? `Fetched ${parsed.length} studies.`
          : `تم جلب ${parsed.length} دراسة مع الملخصات.`
      );
    } catch {
      setStatus(
        isEn
          ? 'Could not reach PubMed — showing local refs.'
          : 'تعذر الاتصال بـ PubMed — عرض المراجع المحلية.'
      );
      setStudies(OFFLINE_REFS);
    } finally {
      setLoading(false);
    }
  };

  const createCardFromStudy = (st: StudyItem) => {
    upsertLibraryCard({
      id: makeId('lib'),
      title: st.drug || 'مرجع دوائي',
      dose: 'حسب النشرة الدوائية والإرشادات المعتمدة',
      key: st.abstract.slice(0, 500),
      inter: `${st.studyTitle}${st.journal ? ` — ${st.journal}` : ''}`,
      pdf: st.url,
    });
    showToast(isEn ? 'Card added to offline library.' : 'تمت إضافة البطاقة للمكتبة الأوفلاين.');
  };

  const handleSaveManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!lTitle.trim()) return;
    upsertLibraryCard({
      id: makeId('lib'),
      title: lTitle.trim(),
      dose: lDose.trim(),
      key: lKey.trim(),
      inter: lInter.trim(),
      pdf: lPdf.trim(),
    });
    setLTitle('');
    setLDose('');
    setLKey('');
    setLInter('');
    setLPdf('');
    setAddModalOpen(false);
    showToast(isEn ? 'Card saved.' : 'تم حفظ البطاقة العلمية.');
  };

  const filteredCards = data.library.filter((c) =>
    matchesSmartSearch([c.title, c.dose, c.key, c.inter], libSearch)
  );

  return (
    <div className="space-y-4">
      {/* Sub-tabs: Offline Cards FIRST for fast clinic access */}
      <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80 gap-1">
        <button
          type="button"
          onClick={() => setSubTab('cards')}
          className={`min-h-[42px] px-3 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
            subTab === 'cards'
              ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          {isEn ? 'Offline Cards' : 'بطاقاتي العلمية'}{' '}
          <span className="font-mono text-[11px] opacity-75">({data.library.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('pubmed')}
          className={`min-h-[42px] px-3 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
            subTab === 'pubmed'
              ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          {isEn ? 'PubMed Search' : 'البحث في PubMed'}
        </button>
      </div>

      {/* Tab 1: Saved Offline Library */}
      {subTab === 'cards' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isEn ? 'Offline Detailing Cards' : 'المكتبة العلمية للأصناف'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isEn ? 'Available offline inside any clinic.' : 'متوفرة فوراً بدون إنترنت أثناء الزيارات.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold"
            >
              <Plus className="w-4 h-4" />
              <span>{isEn ? 'New Card' : 'بطاقة جديدة'}</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
            <input
              type="search"
              value={libSearch}
              onChange={(e) => setLibSearch(e.target.value)}
              placeholder={isEn ? 'Smart search library...' : 'بحث ذكي باسم الدواء أو المادة أو الجرعة...'}
              className="w-full min-h-[42px] pr-9 pl-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          {filteredCards.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl space-y-3">
              <BookOpen className="w-7 h-7 mx-auto opacity-50" />
              <p>
                {data.library.length === 0
                  ? isEn
                    ? 'No saved cards yet.'
                    : 'لا توجد بطاقات محفوظة بعد.'
                  : isEn
                    ? 'No matching cards.'
                    : 'لا توجد نتائج مطابقة.'}
              </p>
              {data.library.length === 0 && (
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAddModalOpen(true)}
                    className="min-h-[40px] px-4 rounded-xl bg-teal-700 text-white text-xs font-semibold"
                  >
                    {isEn ? 'Add manual card' : 'إضافة بطاقة يدوياً'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubTab('pubmed')}
                    className="min-h-[40px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                  >
                    {isEn ? 'Search PubMed' : 'جلب من PubMed'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredCards.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-teal-800 dark:text-teal-300">{c.title}</h3>
                      <button
                        type="button"
                        onClick={() => setDeleteId(c.id)}
                        className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0"
                        aria-label="حذف"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    {c.dose && (
                      <p className="text-xs text-slate-700 dark:text-slate-300">
                        <strong>{isEn ? 'Dose:' : 'الجرعة:'}</strong> {c.dose}
                      </p>
                    )}
                    {c.key && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {c.key}
                      </p>
                    )}
                    {c.inter && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {c.inter}
                      </p>
                    )}
                  </div>
                  {c.pdf && /^https?:\/\//i.test(c.pdf) && (
                    <a
                      href={c.pdf}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline pt-2 border-t border-slate-100 dark:border-slate-800"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Open reference' : 'فتح المرجع'}</span>
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tab 2: PubMed Search */}
      {subTab === 'pubmed' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isEn ? 'PubMed Search & Study Lookup' : 'البحث العلمي في PubMed'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isOnline
                ? isEn
                  ? 'Online — fetch real abstracts and save cards for offline clinic use.'
                  : 'متصل بالإنترنت — اجلب الملخصات واحفظها كبطاقات للعمل بدون نت.'
                : isEn
                  ? 'Offline — local reference abstracts remain available.'
                  : 'أنت بدون إنترنت — المراجع المحلية المحفوظة متاحة فوراً.'}
            </p>
          </div>

          <form onSubmit={handlePubmedSearch} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Empagliflozin"
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <input
              type="url"
              value={studyUrl}
              onChange={(e) => setStudyUrl(e.target.value)}
              placeholder="https://pubmed.ncbi.nlm.nih.gov/12345678/"
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
            <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold"
              >
                <Search className="w-4 h-4" />
                <span>
                  {loading
                    ? isEn
                      ? 'Loading...'
                      : 'جارٍ الجلب...'
                    : isEn
                      ? 'Fetch abstracts'
                      : 'جلب الملخصات'}
                </span>
              </button>
              <a
                href={
                  studyUrl.trim() ||
                  `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(query.trim() || 'Empagliflozin')}`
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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {studies.map((st, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                    {st.drug}
                  </span>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                    {st.studyTitle}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{st.journal}</p>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setPreviewStudy(st)}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    {isEn ? 'Preview' : 'معاينة'}
                  </button>
                  <button
                    type="button"
                    onClick={() => createCardFromStudy(st)}
                    className="min-h-[38px] px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                  >
                    {isEn ? 'Save card' : 'حفظ كبطاقة'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Add Card Modal */}
      <Modal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title={isEn ? 'Add Scientific Card' : 'إضافة بطاقة دواء جديدة'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveManual} className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {isEn ? 'Drug & active ingredient *' : 'اسم الدواء والمادة الفعالة *'}
            </label>
            <input
              type="text"
              required
              value={lTitle}
              onChange={(e) => setLTitle(e.target.value)}
              placeholder="Empagliflozin 10mg"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {isEn ? 'Dosage & timing' : 'الجرعة وطريقة الاستخدام'}
            </label>
            <input
              type="text"
              value={lDose}
              onChange={(e) => setLDose(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {isEn ? 'Key clinical highlights' : 'أبرز النقاط العلمية'}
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
              {isEn ? 'Interactions / reference' : 'التداخلات والتحذيرات / المرجع'}
            </label>
            <textarea
              rows={2}
              value={lInter}
              onChange={(e) => setLInter(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {isEn ? 'Reference URL (optional)' : 'رابط دراسة أو PDF (اختياري)'}
            </label>
            <input
              type="url"
              value={lPdf}
              onChange={(e) => setLPdf(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              {isEn ? 'Cancel' : 'إلغاء'}
            </button>
            <button
              type="submit"
              className="min-h-[42px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold"
            >
              {isEn ? 'Save Card' : 'حفظ البطاقة'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!previewStudy}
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
                  createCardFromStudy(previewStudy);
                  setPreviewStudy(null);
                }}
                className="min-h-[42px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
              >
                {isEn ? 'Save as offline card' : 'إنشاء بطاقة أوفلاين'}
              </button>
              {previewStudy.url && (
                <a
                  href={previewStudy.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>PubMed</span>
                </a>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteId}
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
