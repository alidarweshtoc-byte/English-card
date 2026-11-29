import { useMemo, useState } from 'react';
import {
  Check,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  Volume2,
} from 'lucide-react';
import {
  DifficultyLevel,
  POS_ARABIC_LABELS,
  SharedVocabWord,
  VocabWord,
  VoiceName,
} from '../types/vocab';
import { speakEnglish, speakEnglishGraduated } from '../utils/audioPlayer';
import { getAutoWordColorClasses } from '../utils/studyLevel';
import { SpeechSpeedControls } from './SpeechSpeedControls';
import { WordContextPanel } from './WordContextPanel';

interface SharedWordsViewProps {
  sharedWords: SharedVocabWord[];
  isLoading: boolean;
  isReclassifying?: boolean;
  existingWordsLower: Set<string>;
  selectedVoice: VoiceName;
  autoColorCards?: boolean;
  onRefresh: () => void;
  onReclassifyLevels?: () => void;
  onSaveToPersonalList: (items: SharedVocabWord[]) => number;
  onStudyAsFlashcards: (items: VocabWord[]) => void;
  onGoToExtract: () => void;
}

function toStudyVocabWord(item: SharedVocabWord): VocabWord {
  return {
    id: item.id,
    word: item.word,
    arabicMeaning: item.arabicMeaning,
    partOfSpeech: item.partOfSpeech,
    phonetic: item.phonetic,
    exampleEn: item.exampleEn,
    exampleAr: item.exampleAr,
    level: item.level,
    deck: 'كلمات المستخدمين المحفوظة',
    status: 'learning',
    reviewCount: 0,
    correctCount: 0,
    createdAt: item.createdAt,
  };
}

const LEVEL_SECTIONS: Array<{
  id: DifficultyLevel;
  title: string;
  subtitle: string;
  headerBg: string;
  badgeClass: string;
}> = [
  {
    id: 'advanced',
    title: 'المستوى المتقدم',
    subtitle: 'مفردات متقدمة وأكاديمية ومصطلحات دقيقة',
    headerBg: 'bg-indigo-50/70 border-indigo-200 dark:bg-indigo-950/35 dark:border-indigo-900/60',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  },
  {
    id: 'intermediate',
    title: 'المستوى المتوسط',
    subtitle: 'مفردات عملية للحوار والعمل والدراسة',
    headerBg: 'bg-blue-50/70 border-blue-200 dark:bg-sky-950/35 dark:border-sky-900/60',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  },
  {
    id: 'beginner',
    title: 'المستوى المبتدئ',
    subtitle: 'مفردات أساسية ومستخدمة يومياً',
    headerBg: 'bg-emerald-50/70 border-emerald-200 dark:bg-emerald-950/35 dark:border-emerald-900/60',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  },
];

const LEVEL_RANK: Record<DifficultyLevel, number> = {
  advanced: 0,
  intermediate: 1,
  beginner: 2,
};

const LEVEL_STRENGTH_LABELS: Record<DifficultyLevel, string> = {
  advanced: 'قوة عالية · متقدم (C1-C2)',
  intermediate: 'قوة متوسطة · متوسط (B1-B2)',
  beginner: 'قوة أساسية · مبتدئ (A1-A2)',
};

export function SharedWordsView({
  sharedWords,
  isLoading,
  isReclassifying = false,
  existingWordsLower,
  selectedVoice,
  autoColorCards = true,
  onRefresh,
  onReclassifyLevels,
  onSaveToPersonalList,
  onStudyAsFlashcards,
  onGoToExtract,
}: SharedWordsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<'all' | DifficultyLevel>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [speechRate, setSpeechRate] = useState(1.0);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [graduatedStepRate, setGraduatedStepRate] = useState<number | null>(null);
  const [savedBannerMsg, setSavedBannerMsg] = useState<string | null>(null);

  const searchFilteredWords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sharedWords
      .filter((w) => {
        if (!q) return true;
        return (
          w.word.toLowerCase().includes(q) ||
          w.arabicMeaning.toLowerCase().includes(q) ||
          w.exampleEn.toLowerCase().includes(q) ||
          w.addedBy.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const rankDiff = (LEVEL_RANK[a.level] ?? 1) - (LEVEL_RANK[b.level] ?? 1);
        if (rankDiff !== 0) return rankDiff;
        return b.updatedAt - a.updatedAt;
      });
  }, [sharedWords, searchQuery]);

  const filteredWords = useMemo(() => {
    if (levelFilter === 'all') return searchFilteredWords;
    return searchFilteredWords.filter((w) => w.level === levelFilter);
  }, [searchFilteredWords, levelFilter]);

  const levelCounts = useMemo(() => {
    const counts: Record<DifficultyLevel, number> = {
      advanced: 0,
      intermediate: 0,
      beginner: 0,
    };
    for (const w of searchFilteredWords) {
      if (w.level in counts) {
        counts[w.level] += 1;
      }
    }
    return counts;
  }, [searchFilteredWords]);

  const groupedSections = useMemo(() => {
    return LEVEL_SECTIONS.filter((sec) => levelFilter === 'all' || levelFilter === sec.id)
      .map((sec) => ({
        ...sec,
        items: filteredWords.filter((w) => w.level === sec.id),
      }))
      .filter((sec) => sec.items.length > 0);
  }, [filteredWords, levelFilter]);

  const selectedSharedItems = useMemo(() => {
    if (selectedIds.size === 0) return [];
    return searchFilteredWords.filter((w) => selectedIds.has(w.id));
  }, [searchFilteredWords, selectedIds]);

  function handleLaunchFlashcards() {
    const source = selectedSharedItems.length > 0 ? selectedSharedItems : filteredWords;
    if (source.length === 0) return;
    onStudyAsFlashcards(source.map(toStudyVocabWord));
  }

  function handleBulkSaveToMine() {
    const source = selectedSharedItems.length > 0 ? selectedSharedItems : filteredWords;
    if (source.length === 0) return;
    const added = onSaveToPersonalList(source);
    setSavedBannerMsg(
      added > 0
        ? `تمت إضافة ${added} كلمة جديدة إلى قائمتك الشخصية.`
        : 'جميع الكلمات المحددة موجودة مسبقاً في قائمتك الشخصية.'
    );
  }

  function handleSingleSave(item: SharedVocabWord) {
    const added = onSaveToPersonalList([item]);
    setSavedBannerMsg(
      added > 0
        ? `تم حفظ "${item.word}" في قائمتك الشخصية.`
        : `"${item.word}" موجودة مسبقاً في قائمتك الشخصية.`
    );
  }

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6">
      {/* Header & Primary Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              كلمات المستخدمين المحفوظة
            </h1>
            <span className="rounded-md bg-blue-50 dark:bg-sky-950/50 border border-blue-200 dark:border-sky-800 px-2.5 py-0.5 text-xs font-semibold text-blue-800 dark:text-sky-300 tabular-nums">
              {sharedWords.length} كلمة
            </span>
          </div>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            تُجمع هنا تلقائياً الكلمات الإنجليزية الصحيحة المخزنة عبر جميع الإيميلات المسجلة في
            التطبيق — وتبقى متاحة للجميع حتى بعد تسجيل خروج أصحابها للتعلم عبر البطاقات
            التعليمية.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onReclassifyLevels && sharedWords.length > 0 && (
            <button
              type="button"
              onClick={onReclassifyLevels}
              disabled={isReclassifying}
              className="flex items-center gap-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/40 px-3.5 py-2 text-xs sm:text-sm font-semibold text-indigo-800 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <Sparkles className={`h-4 w-4 ${isReclassifying ? 'animate-pulse' : ''}`} />
              <span>{isReclassifying ? 'جارٍ تقييم قوة الكلمات...' : 'تحديد المستوى حسب قوة الكلمة'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>

          <button
            type="button"
            disabled={filteredWords.length === 0 && selectedSharedItems.length === 0}
            onClick={handleBulkSaveToMine}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>
              {selectedSharedItems.length > 0
                ? `حفظ المحدد لقائمتي (${selectedSharedItems.length})`
                : `حفظ الكل لقائمتي (${filteredWords.length})`}
            </span>
          </button>

          <button
            type="button"
            disabled={filteredWords.length === 0 && selectedSharedItems.length === 0}
            onClick={handleLaunchFlashcards}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Layers className="h-4 w-4" />
            <span>
              {selectedSharedItems.length > 0
                ? `تحويل المحدد لبطاقات تعليمية (${selectedSharedItems.length})`
                : `تحويل لبطاقات تعليمية (${filteredWords.length})`}
            </span>
          </button>
        </div>
      </div>

      {savedBannerMsg && (
        <div
          role="status"
          className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/35 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200"
        >
          <span className="flex items-center gap-2 font-medium">
            <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            {savedBannerMsg}
          </span>
          <button
            type="button"
            onClick={() => setSavedBannerMsg(null)}
            className="text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      )}

      {/* Search, Level Filter, Selection & Audio Speed Bar */}
      <div className="mb-5 space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث في كلمات المستخدمين أو المعنى العربي..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 py-2 pe-3 ps-9 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-600 focus:bg-white dark:focus:bg-slate-950 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              {(
                [
                  { id: 'all', label: `الكل (${searchFilteredWords.length})` },
                  { id: 'advanced', label: `متقدم (${levelCounts.advanced})` },
                  { id: 'intermediate', label: `متوسط (${levelCounts.intermediate})` },
                  { id: 'beginner', label: `مبتدئ (${levelCounts.beginner})` },
                ] as const
              ).map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => setLevelFilter(lvl.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                    levelFilter === lvl.id
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>

            {filteredWords.length > 0 && (
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set(filteredWords.map((w) => w.id)))}
                  className="font-medium text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  تحديد الكل
                </button>
                {selectedIds.size > 0 && (
                  <>
                    <span className="text-slate-300 dark:text-slate-700">|</span>
                    <button
                      type="button"
                      onClick={() => setSelectedIds(new Set())}
                      className="font-medium text-slate-600 dark:text-slate-400 hover:underline cursor-pointer"
                    >
                      إلغاء التحديد ({selectedIds.size})
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            سرعة النطق وتدرجها:
          </span>
          <SpeechSpeedControls
            compact
            rate={speechRate}
            onChangeRate={setSpeechRate}
          />
        </div>
      </div>

      {/* Content */}
      {isLoading && sharedWords.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-16 px-6 text-center">
          <Loader2 className="h-7 w-7 animate-spin text-blue-600 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">جارٍ تحميل كلمات المستخدمين المحفوظة...</p>
        </div>
      ) : sharedWords.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-16 px-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
            <Users className="h-5 w-5" />
          </div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            لا توجد كلمات مشتركة محفوظة بعد
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            عندما تضيف أو تستخرج أي كلمات إنجليزية صحيحة وتحفظها، ستظهر هنا تلقائياً ليستفيد
            منها جميع المستخدمين.
          </p>
          <button
            type="button"
            onClick={onGoToExtract}
            className="mt-5 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer"
          >
            أضف أول كلمة الآن
          </button>
        </div>
      ) : filteredWords.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-12 px-6 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            لا توجد كلمات مطابقة للبحث أو الفلتر الحالي.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedSections.map((section) => {
            const allSectionSelected =
              section.items.length > 0 && section.items.every((w) => selectedIds.has(w.id));

            return (
              <div
                key={section.id}
                className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
              >
                {/* Level Section Header */}
                <div
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b px-4 py-3.5 sm:px-6 ${section.headerBg}`}
                >
                  <div>
                    <div className="flex items-center gap-2.5">
                      <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                        {section.title}
                      </h2>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-xs font-semibold tabular-nums ${section.badgeClass}`}
                      >
                        {section.items.length} كلمة
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{section.subtitle}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (allSectionSelected) {
                            section.items.forEach((w) => next.delete(w.id));
                          } else {
                            section.items.forEach((w) => next.add(w.id));
                          }
                          return next;
                        });
                      }}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {allSectionSelected ? 'إلغاء تحديد القسم' : 'تحديد القسم'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onStudyAsFlashcards(section.items.map(toStudyVocabWord))}
                      className="flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      <span>بطاقات {section.title}</span>
                    </button>
                  </div>
                </div>

                {/* Words inside this level */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {section.items.map((item) => {
                    const alreadyInMine = existingWordsLower.has(item.word.trim().toLowerCase());
                    const isChecked = selectedIds.has(item.id);
                    const colors = getAutoWordColorClasses(autoColorCards, item.level, 'learning');

                    return (
                      <div
                        key={item.id}
                        className="p-4 sm:px-6 sm:py-5 hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                          <div className="flex items-start gap-3 flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => {
                                setSelectedIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(item.id)) next.delete(item.id);
                                  else next.add(item.id);
                                  return next;
                                });
                              }}
                              aria-label={`تحديد كلمة ${item.word}`}
                              className="mt-1.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600 cursor-pointer shrink-0"
                            />

                            <div className="flex-1 min-w-0">
                              <div className="flex flex-wrap items-baseline gap-2.5">
                                <span
                                  dir="ltr"
                                  className={`font-en text-xl font-bold ${colors.wordClass}`}
                                >
                                  {item.word}
                                </span>
                                {item.phonetic && (
                                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400" dir="ltr">
                                    {item.phonetic}
                                  </span>
                                )}
                                <span className="text-xs text-slate-500 dark:text-slate-400">
                                  {POS_ARABIC_LABELS[item.partOfSpeech]} ·{' '}
                                  <span className="font-medium text-slate-700 dark:text-slate-300">
                                    {LEVEL_STRENGTH_LABELS[item.level]}
                                  </span>
                                </span>
                                <span className="text-xs text-slate-400 dark:text-slate-500">
                                  · أضافها: <span className="text-slate-600 dark:text-slate-300">{item.addedBy}</span>
                                </span>
                                {item.saveCount > 1 && (
                                  <span className="text-[11px] text-blue-700 dark:text-sky-400 font-medium tabular-nums">
                                    · حُفظت {item.saveCount} مرات
                                  </span>
                                )}
                              </div>

                              <p className={`mt-1.5 text-base font-bold ${colors.meaningClass}`}>
                                {item.arabicMeaning}
                              </p>

                              {item.exampleEn && (
                                <div className="mt-2 space-y-0.5 text-xs">
                                  <p dir="ltr" className={`font-en text-left ${colors.exampleEnClass}`}>
                                    {item.exampleEn}
                                  </p>
                                  {item.exampleAr && (
                                    <p className={colors.exampleArClass}>{item.exampleAr}</p>
                                  )}
                                </div>
                              )}

                              <WordContextPanel word={item} />
                            </div>
                          </div>

                          {/* Row Actions */}
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                speakEnglish({
                                  text: item.word,
                                  voice: selectedVoice,
                                  rate: speechRate,
                                  onStart: () => setSpeakingId(item.id),
                                  onEnd: () => setSpeakingId(null),
                                  onError: () => setSpeakingId(null),
                                })
                              }
                              aria-label={`نطق كلمة ${item.word}`}
                              className={`flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                                speakingId === item.id
                                  ? 'border-blue-600 bg-blue-50 dark:bg-sky-950/50 text-blue-700 dark:text-sky-300'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                              }`}
                            >
                              <Volume2 className="h-3.5 w-3.5" />
                              <span>نطق ({speechRate}x)</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                speakEnglishGraduated({
                                  text: item.word,
                                  voice: selectedVoice,
                                  onStepChange: (r) => setGraduatedStepRate(r),
                                  onStart: () => setSpeakingId(item.id),
                                  onEnd: () => {
                                    setSpeakingId(null);
                                    setGraduatedStepRate(null);
                                  },
                                  onError: () => {
                                    setSpeakingId(null);
                                    setGraduatedStepRate(null);
                                  },
                                })
                              }
                              title="استماع متدرج: بطيء ← متوسط ← سريع"
                              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:border-indigo-400 transition-colors cursor-pointer"
                            >
                              {speakingId === item.id && graduatedStepRate
                                ? `تدرج ${graduatedStepRate}x`
                                : 'تدرج'}
                            </button>

                            {alreadyInMine ? (
                              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                <Check className="h-3.5 w-3.5" />
                                <span>في قائمتك</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleSingleSave(item)}
                                className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-blue-300 hover:bg-blue-50/60 dark:hover:bg-sky-950/40 hover:text-blue-800 dark:hover:text-sky-300 transition-colors cursor-pointer"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                <span>حفظ لقائمتي</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => onStudyAsFlashcards([toStudyVocabWord(item)])}
                              className="flex items-center gap-1 rounded-lg border border-blue-200 dark:border-sky-800/70 bg-blue-50/70 dark:bg-sky-950/40 px-3 py-1.5 text-xs font-semibold text-blue-800 dark:text-sky-300 hover:bg-blue-100 dark:hover:bg-sky-900/50 transition-colors cursor-pointer"
                            >
                              <Layers className="h-3.5 w-3.5" />
                              <span>بطاقة</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
