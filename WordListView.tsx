import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Layers,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  LEVEL_ARABIC_LABELS,
  MasteryStatus,
  POS_ARABIC_LABELS,
  PartOfSpeech,
  VocabWord,
  VoiceName,
} from '../types/vocab';
import { speakEnglish, speakEnglishGraduated } from '../utils/audioPlayer';
import { getAutoWordColorClasses } from '../utils/studyLevel';
import { SpeechSpeedControls } from './SpeechSpeedControls';
import { WordContextPanel } from './WordContextPanel';

interface WordListViewProps {
  words: VocabWord[];
  decks: string[];
  selectedVoice: VoiceName;
  autoColorCards?: boolean;
  onUpdateWord: (id: string, patch: Partial<VocabWord>) => void;
  onDeleteWord: (id: string) => void;
  onAddManualWord: (word: Omit<VocabWord, 'id' | 'reviewCount' | 'correctCount' | 'createdAt'>) => void;
  onPracticeDeck: (deckFilter: string, selectedWordIds?: string[]) => void;
  onGoToExtract: () => void;
}

export function WordListView({
  words,
  decks,
  selectedVoice,
  autoColorCards = true,
  onUpdateWord,
  onDeleteWord,
  onAddManualWord,
  onPracticeDeck,
  onGoToExtract,
}: WordListViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [deckFilter, setDeckFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | MasteryStatus | 'repeat_list'>('all');
  const [speechRate, setSpeechRate] = useState(1.0);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [graduatedStepRate, setGraduatedStepRate] = useState<number | null>(null);
  const [isClassifyingStrength, setIsClassifyingStrength] = useState(false);
  const [classifyError, setClassifyError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Editing row state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editArabic, setEditArabic] = useState('');
  const [editExampleEn, setEditExampleEn] = useState('');

  // Quick manual add state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newWord, setNewWord] = useState('');
  const [newArabic, setNewArabic] = useState('');
  const [newPos, setNewPos] = useState<PartOfSpeech>('noun');
  const [newDeck, setNewDeck] = useState('مفردات جديدة');
  const [newExampleEn, setNewExampleEn] = useState('');

  const filteredWords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return words.filter((w) => {
      if (deckFilter !== 'all' && w.deck !== deckFilter) return false;
      if (statusFilter === 'repeat_list') {
        if (!w.needsRepetition && w.status !== 'learning') return false;
      } else if (statusFilter !== 'all' && w.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        w.word.toLowerCase().includes(q) ||
        w.arabicMeaning.toLowerCase().includes(q) ||
        w.exampleEn.toLowerCase().includes(q)
      );
    });
  }, [words, searchQuery, deckFilter, statusFilter]);

  const masteredCount = useMemo(
    () => words.filter((w) => w.status === 'mastered').length,
    [words]
  );

  const repeatFlaggedCount = useMemo(
    () => words.filter((w) => w.needsRepetition).length,
    [words]
  );

  function startEdit(item: VocabWord) {
    setEditingId(item.id);
    setEditArabic(item.arabicMeaning);
    setEditExampleEn(item.exampleEn);
  }

  function saveEdit(id: string) {
    if (!editArabic.trim()) return;
    onUpdateWord(id, {
      arabicMeaning: editArabic.trim(),
      exampleEn: editExampleEn.trim(),
    });
    setEditingId(null);
  }

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!newWord.trim() || !newArabic.trim()) return;
    const cleanWord = newWord.trim();
    const estimatedLevel =
      cleanWord.length >= 10 || cleanWord.split(/\s+/).length >= 3
        ? 'advanced'
        : cleanWord.length <= 4
          ? 'beginner'
          : 'intermediate';
    onAddManualWord({
      word: cleanWord,
      arabicMeaning: newArabic.trim(),
      partOfSpeech: newPos,
      phonetic: '',
      exampleEn: newExampleEn.trim(),
      exampleAr: '',
      level: estimatedLevel,
      deck: newDeck.trim() || 'مفردات عامة',
      status: 'learning',
    });
    setNewWord('');
    setNewArabic('');
    setNewExampleEn('');
    setShowAddForm(false);
  }

  async function handleClassifyPersonalWords() {
    if (isClassifyingStrength || words.length === 0) return;
    setIsClassifyingStrength(true);
    setClassifyError(null);
    try {
      for (let offset = 0; offset < words.length; offset += 60) {
        const batch = words.slice(offset, offset + 60);
        const res = await fetch('/api/words/classify-strength', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            words: batch.map((w) => ({
              id: w.id,
              word: w.word,
              arabicMeaning: w.arabicMeaning,
            })),
          }),
        });
        if (!res.ok) {
          throw new Error('تعذر تحديد المستوى حسب قوة الكلمة.');
        }
        const data = (await res.json()) as {
          classifications?: Array<{ id: string; level: VocabWord['level'] }>;
        };
        for (const c of data.classifications ?? []) {
          onUpdateWord(c.id, { level: c.level });
        }
      }
    } catch (err) {
      setClassifyError(err instanceof Error ? err.message : 'تعذر تصنيف قوة الكلمات.');
    } finally {
      setIsClassifyingStrength(false);
    }
  }

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6">
      {/* Header & Primary Action */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            قائمة المفردات المحفوظة
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 tabular-nums">
            الإجمالي {words.length} كلمة · متقنة {masteredCount} · قيد التكرار{' '}
            {words.length - masteredCount}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {words.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClassifyPersonalWords()}
              disabled={isClassifyingStrength}
              className="flex items-center gap-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/40 px-3.5 py-2 text-xs sm:text-sm font-semibold text-indigo-800 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <Sparkles className={`h-4 w-4 ${isClassifyingStrength ? 'animate-pulse' : ''}`} />
              <span>
                {isClassifyingStrength ? 'جارٍ تقييم قوة الكلمات...' : 'تحديد المستوى حسب قوة الكلمة'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>إضافة كلمة يدوياً</span>
          </button>

          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer whitespace-nowrap"
            >
              إلغاء التحديد ({selectedIds.size})
            </button>
          )}

          <button
            type="button"
            disabled={filteredWords.length === 0 && selectedIds.size === 0}
            onClick={() => {
              if (selectedIds.size > 0) {
                onPracticeDeck('all', Array.from(selectedIds));
              } else {
                onPracticeDeck(deckFilter);
              }
            }}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Layers className="h-4 w-4" />
            <span>
              {selectedIds.size > 0
                ? `تحويل المحدد إلى بطاقات (${selectedIds.size})`
                : `تحويل القائمة إلى بطاقات (${filteredWords.length})`}
            </span>
          </button>
        </div>
      </div>

      {/* Inline Manual Add Form */}
      {showAddForm && (
        <form
          onSubmit={handleManualSubmit}
          className="mb-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
        >
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">إضافة مفردة جديدة يدوياً</h2>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              aria-label="إغلاق النموذج"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                الكلمة بالإنجليزية
              </label>
              <input
                type="text"
                dir="ltr"
                required
                value={newWord}
                onChange={(e) => setNewWord(e.target.value)}
                placeholder="e.g. momentum"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-en text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                المعنى بالعربية
              </label>
              <input
                type="text"
                required
                value={newArabic}
                onChange={(e) => setNewArabic(e.target.value)}
                placeholder="مثال: زخم / قوة دافعة"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">النوع</label>
              <select
                value={newPos}
                onChange={(e) => setNewPos(e.target.value as PartOfSpeech)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
              >
                <option value="noun">اسم (noun)</option>
                <option value="verb">فعل (verb)</option>
                <option value="adjective">صفة (adjective)</option>
                <option value="adverb">ظرف (adverb)</option>
                <option value="phrase">عبارة (phrase)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">المجموعة</label>
              <input
                type="text"
                value={newDeck}
                onChange={(e) => setNewDeck(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>
          <div className="mt-3 flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                مثال إنجليزي (اختياري)
              </label>
              <input
                type="text"
                dir="ltr"
                value={newExampleEn}
                onChange={(e) => setNewExampleEn(e.target.value)}
                placeholder="The project gained momentum after the first release."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-en text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 dark:bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors cursor-pointer whitespace-nowrap"
            >
              إضافة للقائمة
            </button>
          </div>
        </form>
      )}

      {/* Search, Filters & Speech Speed Toolbar */}
      <div className="mb-5 space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث عن كلمة إنجليزية أو معنى عربي..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 py-2 pe-3 ps-9 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-600 focus:bg-white dark:focus:bg-slate-950 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="تصفية حسب المجموعة"
              value={deckFilter}
              onChange={(e) => setDeckFilter(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-700 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
            >
              <option value="all">كل المجموعات ({words.length})</option>
              {decks.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'learning', label: 'قيد التعلم' },
                  {
                    id: 'repeat_list',
                    label:
                      repeatFlaggedCount > 0
                        ? `تحتاج تكراراً (${repeatFlaggedCount})`
                        : 'تحتاج تكراراً',
                  },
                  { id: 'mastered', label: 'تم إتقانها' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            سرعة النطق وتدرجها للكلمات:
          </span>
          <SpeechSpeedControls
            compact
            rate={speechRate}
            onChangeRate={setSpeechRate}
          />
        </div>
      </div>

      {classifyError && (
        <div className="mb-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
          {classifyError}
        </div>
      )}

      {/* Vocabulary List */}
      {words.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-16 px-6 text-center">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">قائمتك فارغة حالياً</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            ابدأ بإضافة كلمات من نص أو صورة أو ملف لتظهر هنا وتتحول إلى بطاقات تعليمية.
          </p>
          <button
            type="button"
            onClick={onGoToExtract}
            className="mt-5 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer"
          >
            استخراج كلمات بالذكاء الاصطناعي
          </button>
        </div>
      ) : filteredWords.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-12 px-6 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            لا توجد كلمات مطابقة للبحث أو الفلتر الحالي.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredWords.map((item) => {
            const isEditing = editingId === item.id;
            const isMastered = item.status === 'mastered';
            const colors = getAutoWordColorClasses(autoColorCards, item.level, item.status);

            return (
              <div
                key={item.id}
                className={`rounded-xl border p-4 sm:px-6 sm:py-5 transition-colors ${colors.cardSurfaceClass}`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(item.id)}
                      onChange={() => {
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(item.id)) next.delete(item.id);
                          else next.add(item.id);
                          return next;
                        });
                      }}
                      aria-label={`تحديد ${item.word} للتحويل إلى بطاقة`}
                      className="mt-1.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600 cursor-pointer shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                    {/* Top Line: English Word + Unboxed Metadata */}
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span dir="ltr" className={`font-en text-xl font-bold ${colors.wordClass}`}>
                        {item.word}
                      </span>
                      {item.phonetic && (
                        <span dir="ltr" className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {item.phonetic}
                        </span>
                      )}
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {POS_ARABIC_LABELS[item.partOfSpeech]} · {LEVEL_ARABIC_LABELS[item.level]} ·{' '}
                        {item.deck}
                      </span>
                      {item.needsRepetition && (
                        <span className="rounded-md bg-rose-100 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                          تحتاج تكراراً (إملاء)
                        </span>
                      )}
                    </div>

                    {/* Meaning & Example or Edit Inputs */}
                    {isEditing ? (
                      <div className="mt-3 space-y-2 max-w-xl">
                        <input
                          type="text"
                          value={editArabic}
                          onChange={(e) => setEditArabic(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-sm font-medium text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
                        />
                        <input
                          type="text"
                          dir="ltr"
                          value={editExampleEn}
                          onChange={(e) => setEditExampleEn(e.target.value)}
                          placeholder="English example sentence..."
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-en text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => saveEdit(item.id)}
                            className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                          >
                            حفظ التعديل
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className={`mt-1.5 text-base font-bold ${colors.meaningClass}`}>
                          {item.arabicMeaning}
                        </p>
                        {item.exampleEn && (
                          <div className="mt-2 text-xs space-y-0.5">
                            <p dir="ltr" className={`font-en text-left ${colors.exampleEnClass}`}>
                              {item.exampleEn}
                            </p>
                            {item.exampleAr && <p className={colors.exampleArClass}>{item.exampleAr}</p>}
                          </div>
                        )}
                        <WordContextPanel word={item} />
                      </>
                    )}
                    </div>
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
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
                      aria-label={`استماع لنطق ${item.word}`}
                      className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        speakingId === item.id
                          ? 'border-blue-600 bg-blue-50 dark:bg-sky-950/50 text-blue-700 dark:text-sky-300'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      <Volume2 className="h-4 w-4" />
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
                      title="نطق متدرج: بطيء ← متوسط ← سريع"
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:border-indigo-400 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {speakingId === item.id && graduatedStepRate
                        ? `تدرج ${graduatedStepRate}x`
                        : 'تدرج'}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateWord(item.id, {
                          status: isMastered ? 'learning' : 'mastered',
                        })
                      }
                      className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        isMastered
                          ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                          : 'border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                      }`}
                    >
                      {isMastered ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>متقنة</span>
                        </>
                      ) : (
                        <>
                          <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                          <span>قيد التكرار</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      aria-label={`تعديل ${item.word}`}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteWord(item.id)}
                      aria-label={`حذف ${item.word}`}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 text-slate-500 dark:text-slate-400 hover:border-red-200 dark:hover:border-red-800 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

    </section>
  );
}
