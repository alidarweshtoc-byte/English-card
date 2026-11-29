import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Gauge,
  Loader2,
  PenLine,
  RefreshCw,
  Send,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  SentenceComposeEvaluation,
  VocabWord,
  VoiceName,
} from '../types/vocab';
import { speakEnglish, stopCurrentSpeech } from '../utils/audioPlayer';

interface ComposeSentenceExerciseProps {
  words: VocabWord[];
  selectedVoice: VoiceName;
  onRateWord: (id: string, outcome: 'repeat' | 'review' | 'mastered') => void;
  onGoToExtract: () => void;
}

function pickRandomWords(pool: VocabWord[], count: number): VocabWord[] {
  if (pool.length === 0) return [];
  const learning = pool.filter((w) => w.status === 'learning');
  const mastered = pool.filter((w) => w.status === 'mastered');

  const shuffle = (arr: VocabWord[]) => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const prioritized = [...shuffle(learning), ...shuffle(mastered)];
  const chosen: VocabWord[] = [];
  const seen = new Set<string>();
  for (const item of prioritized) {
    const key = item.word.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    chosen.push(item);
    if (chosen.length >= count) break;
  }
  return chosen;
}

export function ComposeSentenceExercise({
  words,
  selectedVoice,
  onRateWord,
  onGoToExtract,
}: ComposeSentenceExerciseProps) {
  const [wordCount, setWordCount] = useState<2 | 3>(2);
  const [targetWords, setTargetWords] = useState<VocabWord[]>(() =>
    pickRandomWords(words, 2)
  );
  const [userSentence, setUserSentence] = useState('');
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState<SentenceComposeEvaluation | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);

  const drawNewWords = useCallback(
    (nextCount: 2 | 3 = wordCount) => {
      stopCurrentSpeech();
      setTargetWords(pickRandomWords(words, nextCount));
      setUserSentence('');
      setEvaluation(null);
      setErrorMsg(null);
    },
    [wordCount, words]
  );

  // Sync initial words when user adds words while starting empty
  useEffect(() => {
    if (words.length >= 2 && targetWords.length === 0) {
      setTargetWords(pickRandomWords(words, wordCount));
    }
  }, [words, targetWords.length, wordCount]);

  useEffect(() => {
    return () => {
      stopCurrentSpeech();
    };
  }, []);

  const detectedTargetMatches = useMemo(() => {
    const lowerSentence = userSentence.toLowerCase();
    return targetWords.map((tw) => {
      const token = tw.word.trim().toLowerCase();
      const firstToken = token.split(/\s+/)[0] || token;
      const stem = firstToken.length > 4 ? firstToken.slice(0, -1) : firstToken;
      const matched =
        Boolean(lowerSentence.trim()) &&
        (lowerSentence.includes(token) || (stem.length >= 3 && lowerSentence.includes(stem)));
      return { id: tw.id, word: tw.word, matched };
    });
  }, [targetWords, userSentence]);

  async function handleEvaluate(e: React.FormEvent) {
    e.preventDefault();
    const cleanSentence = userSentence.trim();
    if (cleanSentence.length < 3 || isEvaluating || targetWords.length === 0) return;

    setErrorMsg(null);
    setEvaluation(null);
    setIsEvaluating(true);
    try {
      const res = await fetch('/api/evaluate-user-sentence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userSentence: cleanSentence,
          targetWords: targetWords.map((w) => ({
            word: w.word,
            arabicMeaning: w.arabicMeaning,
            partOfSpeech: w.partOfSpeech,
          })),
        }),
      });
      const data = (await res.json()) as Partial<SentenceComposeEvaluation> & {
        error?: string;
      };
      if (!res.ok || !data.naturalAmericanSentence) {
        throw new Error(data.error || 'تعذر تقييم الجملة حالياً.');
      }

      const result: SentenceComposeEvaluation = {
        isValid: Boolean(data.isValid),
        score: typeof data.score === 'number' ? data.score : 75,
        usedWords: Array.isArray(data.usedWords) ? data.usedWords : [],
        missingWords: Array.isArray(data.missingWords) ? data.missingWords : [],
        grammarIssuesAr: data.grammarIssuesAr || '',
        naturalAmericanSentence: data.naturalAmericanSentence,
        naturalAmericanAr: data.naturalAmericanAr || '',
        tipAr: data.tipAr || '',
      };
      setEvaluation(result);

      if (result.isValid) {
        for (const tw of targetWords) {
          onRateWord(tw.id, 'review');
        }
      }

      // Speak the natural American suggestion automatically after evaluation
      void speakEnglish({
        text: result.naturalAmericanSentence,
        voice: selectedVoice,
        dialect: 'us',
        onStart: () => setSpeakingKey('american'),
        onEnd: () => setSpeakingKey(null),
        onError: () => setSpeakingKey(null),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تقييم الجملة حالياً.');
    } finally {
      setIsEvaluating(false);
    }
  }

  if (words.length < 2) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-12 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 dark:bg-sky-950/50 text-blue-600 dark:text-sky-400">
          <PenLine className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          كوّن جملة من كلماتك
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          يحتاج هذا التمرين إلى كلمتين محفوظتين على الأقل لتركيب جملة إنجليزية منهما.
        </p>
        <button
          type="button"
          onClick={onGoToExtract}
          className="mt-5 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer"
        >
          إضافة كلمات جديدة
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <PenLine className="h-5 w-5 text-blue-600 dark:text-sky-400" />
              <span>كوّن جملة من كلماتك</span>
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              استخدم الكلمات التالية في جملة إنجليزية واحدة من كتابتك، وسيقيّمها المعلم الذكي ويقترح صياغة أمريكية طبيعية مع نطقها.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => {
                  setWordCount(2);
                  drawNewWords(2);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  wordCount === 2
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                كلمتان (2)
              </button>
              {words.length >= 3 && (
                <button
                  type="button"
                  onClick={() => {
                    setWordCount(3);
                    drawNewWords(3);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    wordCount === 3
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  3 كلمات
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => drawNewWords(wordCount)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>تبديل الكلمات</span>
            </button>
          </div>
        </div>

        {/* Target Vocabulary Cards */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {targetWords.map((item) => {
            const matchInfo = detectedTargetMatches.find((m) => m.id === item.id);
            const isMatched = Boolean(matchInfo?.matched);
            return (
              <div
                key={item.id}
                className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 transition-colors ${
                  isMatched
                    ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/60 dark:bg-emerald-950/30'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      dir="ltr"
                      className="font-en text-base font-extrabold text-slate-900 dark:text-white truncate"
                    >
                      {item.word}
                    </span>
                    {isMatched && (
                      <CheckCircle2
                        className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                        aria-label="مستخدمة في الجملة"
                      />
                    )}
                  </div>
                  <p className="mt-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300 truncate">
                    {item.arabicMeaning}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void speakEnglish({
                      text: item.word,
                      voice: selectedVoice,
                      dialect: 'us',
                      onStart: () => setSpeakingKey(item.id),
                      onEnd: () => setSpeakingKey(null),
                      onError: () => setSpeakingKey(null),
                    })
                  }
                  aria-label={`نطق كلمة ${item.word}`}
                  className={`shrink-0 rounded-lg border p-2 transition-colors cursor-pointer ${
                    speakingKey === item.id
                      ? 'border-blue-600 bg-blue-50 dark:bg-sky-950/60 text-blue-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-blue-700'
                  }`}
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>

        {/* User Sentence Input Form */}
        <form onSubmit={handleEvaluate} className="mt-5 space-y-3">
          <div>
            <label
              htmlFor="compose-sentence-input"
              className="block text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
            >
              اكتب جملتك بالإنجليزية مستخدماً الكلمات أعلاه:
            </label>
            <textarea
              id="compose-sentence-input"
              dir="ltr"
              rows={3}
              maxLength={420}
              value={userSentence}
              onChange={(e) => setUserSentence(e.target.value)}
              placeholder={`Example: Write one clear sentence using ${targetWords.map((w) => w.word).join(', ')}...`}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-3 text-sm sm:text-base font-en text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-600 focus:outline-none text-left"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              الكلمات المستخدمة حتى الآن:{' '}
              {detectedTargetMatches.filter((m) => m.matched).length} من {targetWords.length}
            </span>

            <button
              type="submit"
              disabled={isEvaluating || userSentence.trim().length < 3}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isEvaluating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>{isEvaluating ? 'جارٍ تقييم الجملة...' : 'تقييم الجملة بالمعلم الذكي'}</span>
            </button>
          </div>
        </form>

        {errorMsg && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs sm:text-sm text-rose-800 dark:text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* AI Tutor Evaluation + Natural American Suggestion */}
      {evaluation && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-2.5">
              {evaluation.isValid ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
              )}
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {evaluation.isValid ? 'جملة صحيحة ومفهومة' : 'تحتاج إلى بعض التعديل'}
              </h3>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                · التقييم: {evaluation.score}%
              </span>
            </div>

            <button
              type="button"
              onClick={() => drawNewWords(wordCount)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>تحدٍ جديد بكلمات أخرى</span>
            </button>
          </div>

          {/* Arabic Coaching Feedback */}
          <div className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            <p className="font-medium text-slate-900 dark:text-slate-100">
              {evaluation.grammarIssuesAr}
            </p>
            {evaluation.missingWords.length > 0 && (
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                كلمات لم تُستخدم في جملتك:{' '}
                <span dir="ltr" className="font-en">
                  {evaluation.missingWords.join(', ')}
                </span>
              </p>
            )}
            {evaluation.tipAr && (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                نصيحة المعلم: {evaluation.tipAr}
              </p>
            )}
          </div>

          {/* Natural American Phrasing + Audio Playback */}
          <div className="rounded-xl border border-blue-200/80 dark:border-sky-800/60 bg-blue-50/50 dark:bg-sky-950/25 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-blue-800 dark:text-sky-300">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>صياغة أمريكية طبيعية مقترحة (US English)</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void speakEnglish({
                      text: evaluation.naturalAmericanSentence,
                      voice: selectedVoice,
                      dialect: 'us',
                      rate: 1.0,
                      onStart: () => setSpeakingKey('american'),
                      onEnd: () => setSpeakingKey(null),
                      onError: () => setSpeakingKey(null),
                    })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    speakingKey === 'american'
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-blue-200 dark:border-sky-700 bg-white dark:bg-slate-900 text-blue-700 dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>نطق الصياغة الأمريكية</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    void speakEnglish({
                      text: evaluation.naturalAmericanSentence,
                      voice: selectedVoice,
                      dialect: 'us',
                      rate: 0.72,
                      onStart: () => setSpeakingKey('american-slow'),
                      onEnd: () => setSpeakingKey(null),
                      onError: () => setSpeakingKey(null),
                    })
                  }
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    speakingKey === 'american-slow'
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Gauge className="h-3.5 w-3.5" />
                  <span>بطيء</span>
                </button>
              </div>
            </div>

            <p
              dir="ltr"
              className="font-en text-base sm:text-lg font-bold text-slate-950 dark:text-white text-left leading-relaxed"
            >
              “{evaluation.naturalAmericanSentence}”
            </p>
            {evaluation.naturalAmericanAr && (
              <p className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300">
                {evaluation.naturalAmericanAr}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
