import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Ear,
  Keyboard,
  RefreshCw,
  Volume2,
  XCircle,
} from 'lucide-react';
import { VocabWord, VoiceName } from '../types/vocab';
import {
  speakEnglish,
  speakEnglishGraduated,
  stopCurrentSpeech,
} from '../utils/audioPlayer';
import { DictationCheckerBox } from './DictationCheckerBox';
import { SpeechSpeedControls } from './SpeechSpeedControls';

interface AudioQuizViewProps {
  words: VocabWord[];
  selectedVoice: VoiceName;
  onRateWord: (id: string, outcome: 'repeat' | 'review' | 'mastered') => void;
  onUpdateWord?: (id: string, patch: Partial<VocabWord>) => void;
  onGoToExtract: () => void;
}

interface QuizQuestion {
  target: VocabWord;
  options: VocabWord[];
}

function buildQuizQuestions(pool: VocabWord[]): QuizQuestion[] {
  // Prioritize words flagged for repetition at the front, then shuffle the rest
  const flagged = pool.filter((w) => w.needsRepetition);
  const others = pool.filter((w) => !w.needsRepetition).sort(() => Math.random() - 0.5);
  const selectedTargets = [...flagged, ...others].slice(0, 10);

  return selectedTargets.map((target) => {
    const distractors = pool
      .filter((w) => w.id !== target.id)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);
    const options = [target, ...distractors].sort(() => Math.random() - 0.5);
    return { target, options };
  });
}

export function AudioQuizView({
  words,
  selectedVoice,
  onRateWord,
  onUpdateWord,
  onGoToExtract,
}: AudioQuizViewProps) {
  const [quizMode, setQuizMode] = useState<'choice' | 'dictation'>(() =>
    words.length >= 4 ? 'choice' : 'dictation'
  );
  const [listenOnly, setListenOnly] = useState(false);
  const [speechRate, setSpeechRate] = useState(1.0);
  const [graduatedStepRate, setGraduatedStepRate] = useState<number | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[]>(() =>
    words.length >= 1 ? buildQuizQuestions(words) : []
  );
  const [qIndex, setQIndex] = useState(0);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [dictationChecked, setDictationChecked] = useState<boolean>(false);
  const [dictationPassed, setDictationPassed] = useState<boolean>(false);
  const [score, setScore] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const startNewQuiz = useCallback(
    (nextMode?: 'choice' | 'dictation') => {
      const targetMode = nextMode ?? quizMode;
      if (targetMode === 'choice' && words.length < 4) {
        setQuestions([]);
        return;
      }
      if (words.length < 1) {
        setQuestions([]);
        return;
      }
      setQuestions(buildQuizQuestions(words));
      setQIndex(0);
      setPickedId(null);
      setDictationChecked(false);
      setDictationPassed(false);
      setScore(0);
    },
    [words, quizMode]
  );

  useEffect(() => {
    return () => stopCurrentSpeech();
  }, []);

  const currentQ = questions[qIndex];
  const isFinished = questions.length > 0 && qIndex >= questions.length;

  const playTarget = useCallback(
    (wordText: string, overrideRate?: number) => {
      void speakEnglish({
        text: wordText,
        voice: selectedVoice,
        rate: overrideRate ?? speechRate,
        onStart: () => setIsSpeaking(true),
        onEnd: () => setIsSpeaking(false),
        onError: () => setIsSpeaking(false),
      });
    },
    [selectedVoice, speechRate]
  );

  const playTargetGraduated = useCallback(
    (wordText: string) => {
      void speakEnglishGraduated({
        text: wordText,
        voice: selectedVoice,
        onStepChange: (r) => setGraduatedStepRate(r),
        onStart: () => setIsSpeaking(true),
        onEnd: () => {
          setIsSpeaking(false);
          setGraduatedStepRate(null);
        },
        onError: () => {
          setIsSpeaking(false);
          setGraduatedStepRate(null);
        },
      });
    },
    [selectedVoice]
  );

  useEffect(() => {
    if (quizMode === 'choice' && currentQ && !isFinished) {
      const timer = window.setTimeout(() => {
        playTarget(currentQ.target.word);
      }, 250);
      return () => window.clearTimeout(timer);
    }
  }, [quizMode, currentQ, isFinished, playTarget]);

  function handleSelectOption(optionId: string) {
    if (pickedId !== null || !currentQ) return;
    setPickedId(optionId);
    const isCorrect = optionId === currentQ.target.id;
    if (isCorrect) {
      setScore((s) => s + 1);
      onRateWord(currentQ.target.id, 'mastered');
    } else {
      onRateWord(currentQ.target.id, 'repeat');
      onUpdateWord?.(currentQ.target.id, {
        status: 'learning',
        needsRepetition: true,
      });
    }
  }

  function handleNext() {
    stopCurrentSpeech();
    setPickedId(null);
    setDictationChecked(false);
    setDictationPassed(false);
    setQIndex((i) => i + 1);
  }

  if (words.length === 0) {
    return (
      <section className="mx-auto max-w-[800px] px-4 py-14 text-center">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">اختبار السمع والإملاء السمعي</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            أضف بعض الكلمات أولاً للبدء في اختبار السمع أو الإملاء السمعي.
          </p>
          <button
            type="button"
            onClick={onGoToExtract}
            className="mt-5 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer"
          >
            إضافة كلمات جديدة
          </button>
        </div>
      </section>
    );
  }

  if (quizMode === 'choice' && words.length < 4) {
    return (
      <section className="mx-auto max-w-[800px] px-4 py-14 text-center">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 space-y-4">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">تحدي السمع والمعاني</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            يحتاج وضع الاختيار من متعدد إلى 4 كلمات على الأقل، بينما يمكنك استخدام وضع{' '}
            <strong>الإملاء السمعي</strong> الآن بأي عدد من الكلمات.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setQuizMode('dictation');
                startNewQuiz('dictation');
              }}
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer"
            >
              بدء الإملاء السمعي الآن
            </button>
            <button
              type="button"
              onClick={onGoToExtract}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-5 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              إضافة كلمات جديدة
            </button>
          </div>
        </div>
      </section>
    );
  }

  const totalQ = questions.length;

  return (
    <section className="mx-auto max-w-[820px] px-4 py-8 sm:px-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            اختبار السمع والإملاء السمعي
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {quizMode === 'dictation'
              ? 'استمع للكلمة أو المثال الإنجليزي بالسرعة المناسبة واكتب التهجئة لفحصها وحفظ الأخطاء للتكرار.'
              : 'استمع لنطق الكلمة الإنجليزية بسرعة بطيئة أو سريعة أو متدرجة واختر المعنى الصحيح.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          {/* Mode Switcher: Multiple Choice vs Audio Dictation */}
          <div className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => {
                setQuizMode('choice');
                startNewQuiz('choice');
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                quizMode === 'choice'
                  ? 'bg-white dark:bg-slate-950 text-blue-700 dark:text-sky-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Ear className="h-3.5 w-3.5" />
              <span>اختيار المعنى</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setQuizMode('dictation');
                startNewQuiz('dictation');
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                quizMode === 'dictation'
                  ? 'bg-white dark:bg-slate-950 text-blue-700 dark:text-sky-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Keyboard className="h-3.5 w-3.5" />
              <span>الإملاء السمعي</span>
            </button>
          </div>

          {quizMode === 'choice' && (
            <button
              type="button"
              onClick={() => setListenOnly((v) => !v)}
              aria-pressed={listenOnly}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                listenOnly
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Ear className="h-3.5 w-3.5" />
              <span>{listenOnly ? 'سمع فقط: مفعل' : 'تحدي السمع فقط'}</span>
            </button>
          )}
        </div>
      </div>

      {isFinished ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-10 text-center">
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">انتهى الاختبار!</h2>
          <p className="mt-2 text-base text-slate-600 dark:text-slate-400 tabular-nums">
            نتيجتك: <span className="font-bold text-blue-700 dark:text-blue-400">{score}</span> من{' '}
            <span className="font-bold text-slate-900 dark:text-white">{totalQ}</span> إجابة صحيحة
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            تم حفظ الكلمات التي أخطأت فيها تلقائياً في قائمة «تحتاج تكراراً» لمراجعتها لاحقاً.
          </p>
          <button
            type="button"
            onClick={() => startNewQuiz()}
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
            <span>بدء اختبار جديد</span>
          </button>
        </div>
      ) : (
        currentQ && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between text-xs sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
              <div className="flex items-center gap-2">
                <span>
                  السؤال {qIndex + 1} من {totalQ}
                </span>
                {currentQ.target.needsRepetition && (
                  <span className="rounded-md bg-rose-100 dark:bg-rose-950/60 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                    من قائمة تحتاج تكراراً
                  </span>
                )}
              </div>
              <span className="font-semibold text-slate-800 dark:text-slate-200">النقاط: {score}</span>
            </div>

            {quizMode === 'dictation' ? (
              <div className="space-y-4">
                <DictationCheckerBox
                  card={currentQ.target}
                  selectedVoice={selectedVoice}
                  onResult={(res) => {
                    if (!dictationChecked) {
                      setDictationChecked(true);
                      if (res.isCorrect) {
                        setDictationPassed(true);
                        setScore((s) => s + 1);
                        onRateWord(currentQ.target.id, 'mastered');
                        onUpdateWord?.(currentQ.target.id, { needsRepetition: false });
                      } else {
                        setDictationPassed(false);
                        onRateWord(currentQ.target.id, 'repeat');
                        onUpdateWord?.(currentQ.target.id, {
                          status: 'learning',
                          needsRepetition: true,
                          dictationMistakes: (currentQ.target.dictationMistakes ?? 0) + 1,
                        });
                      }
                    } else if (!res.isCorrect) {
                      onUpdateWord?.(currentQ.target.id, {
                        status: 'learning',
                        needsRepetition: true,
                      });
                    }
                  }}
                />

                {dictationChecked && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-slate-100 dark:border-slate-800 pt-4">
                    <div className="text-xs sm:text-sm">
                      <span
                        className={`font-bold ${
                          dictationPassed
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {dictationPassed
                          ? 'إملاء متقن! تم تحديث تقدم الكلمة.'
                          : `التهجئة الصحيحة: ${currentQ.target.word} — تمت إضافتها لقائمة تحتاج تكراراً.`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleNext}
                      className="flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:hover:bg-blue-700 transition-colors cursor-pointer shrink-0"
                    >
                      <span>{qIndex + 1 >= totalQ ? 'عرض النتيجة' : 'الكلمة التالية'}</span>
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* Word & Audio Prompt */}
                <div className="flex flex-col items-center text-center py-2">
                  {!listenOnly || pickedId !== null ? (
                    <>
                      <h2
                        dir="ltr"
                        className="font-en text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white"
                      >
                        {currentQ.target.word}
                      </h2>
                      {currentQ.target.phonetic && (
                        <p dir="ltr" className="mt-1.5 font-mono text-sm text-slate-500 dark:text-slate-400">
                          {currentQ.target.phonetic}
                        </p>
                      )}
                    </>
                  ) : (
                    <div className="py-2">
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                        استمع جيداً للكلمة واختر معناها الصحيح
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        سيظهر الإملاء بعد اختيار الإجابة
                      </p>
                    </div>
                  )}

                  <div className="mt-5 flex flex-col items-center gap-3">
                    <button
                      type="button"
                      onClick={() => playTarget(currentQ.target.word)}
                      className={`flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                        isSpeaking && graduatedStepRate === null
                          ? 'bg-blue-700 text-white'
                          : 'bg-blue-600 text-white hover:bg-blue-700'
                      }`}
                    >
                      <Volume2 className="h-4 w-4" />
                      <span>
                        {isSpeaking && graduatedStepRate === null
                          ? 'جارٍ النطق...'
                          : `استماع للكلمة (${speechRate}x)`}
                      </span>
                    </button>

                    <SpeechSpeedControls
                      compact
                      rate={speechRate}
                      onChangeRate={(r) => {
                        setSpeechRate(r);
                        playTarget(currentQ.target.word, r);
                      }}
                      onPlayGraduated={() => playTargetGraduated(currentQ.target.word)}
                      isGraduatedPlaying={isSpeaking && graduatedStepRate !== null}
                      graduatedStepRate={graduatedStepRate}
                    />
                  </div>
                </div>

                {/* 4 Arabic Choices */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {currentQ.options.map((opt) => {
                    const isSelected = pickedId === opt.id;
                    const isCorrect = opt.id === currentQ.target.id;
                    const revealed = pickedId !== null;

                    let cardStyle =
                      'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-rose-400 hover:border-blue-400 dark:hover:border-blue-500 hover:bg-blue-50/30 dark:hover:bg-blue-950/30';
                    if (revealed) {
                      if (isCorrect) {
                        cardStyle =
                          'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-950 dark:text-emerald-200';
                      } else if (isSelected && !isCorrect) {
                        cardStyle =
                          'border-red-400 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-300';
                      } else {
                        cardStyle =
                          'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-400 dark:text-slate-600';
                      }
                    }

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={revealed}
                        onClick={() => handleSelectOption(opt.id)}
                        className={`flex items-center justify-between gap-3 rounded-xl border p-4 text-start text-sm font-semibold transition-colors cursor-pointer disabled:cursor-default ${cardStyle}`}
                      >
                        <span>{opt.arabicMeaning}</span>
                        {revealed && isCorrect && (
                          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        )}
                        {revealed && isSelected && !isCorrect && (
                          <XCircle className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Next Step Feedback */}
                {pickedId !== null && (
                  <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-slate-100 dark:border-slate-800 pt-5">
                    <div className="text-sm">
                      {pickedId === currentQ.target.id ? (
                        <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                          إجابة صحيحة! أحسنت.
                        </span>
                      ) : (
                        <span className="font-semibold text-red-800 dark:text-rose-400">
                          المعنى الصحيح هو: {currentQ.target.arabicMeaning}
                        </span>
                      )}
                      {currentQ.target.exampleEn && (
                        <p dir="ltr" className="mt-1 font-en text-xs text-slate-600 dark:text-slate-400 text-left">
                          {currentQ.target.exampleEn}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleNext}
                      className="flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:hover:bg-blue-700 transition-colors cursor-pointer shrink-0"
                    >
                      <span>{qIndex + 1 >= totalQ ? 'عرض النتيجة' : 'السؤال التالي'}</span>
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )
      )}
    </section>
  );
}
