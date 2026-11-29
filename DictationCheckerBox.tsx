import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Gauge,
  Keyboard,
  Volume2,
} from 'lucide-react';
import { DictationEvaluationResult, evaluateDictationSpelling } from '../utils/dictationSpellCheck';
import { VocabWord, VoiceName } from '../types/vocab';
import { speakEnglish, speakEnglishGraduated } from '../utils/audioPlayer';
import { SpeechSpeedControls } from './SpeechSpeedControls';

interface DictationCheckerBoxProps {
  card: VocabWord;
  selectedVoice: VoiceName;
  onResult?: (result: DictationEvaluationResult, promptTarget: 'word' | 'example') => void;
  compact?: boolean;
}

export function DictationCheckerBox({
  card,
  selectedVoice,
  onResult,
  compact = false,
}: DictationCheckerBoxProps) {
  const [promptType, setPromptType] = useState<'word' | 'example'>('word');
  const [typedText, setTypedText] = useState('');
  const [speechRate, setSpeechRate] = useState(1.0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [graduatedStepRate, setGraduatedStepRate] = useState<number | null>(null);
  const [evaluation, setEvaluation] = useState<DictationEvaluationResult | null>(null);
  const [showArabicHint, setShowArabicHint] = useState(true);

  const hasExample = Boolean(card.exampleEn && card.exampleEn.trim().length > 0);
  const targetText =
    promptType === 'example' && hasExample ? card.exampleEn.trim() : card.word.trim();

  useEffect(() => {
    setTypedText('');
    setEvaluation(null);
    if (!hasExample && promptType === 'example') {
      setPromptType('word');
    }
  }, [card.id, hasExample, promptType]);

  function playPrompt(overrideRate?: number) {
    void speakEnglish({
      text: targetText,
      voice: selectedVoice,
      rate: overrideRate ?? speechRate,
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
      onError: () => setIsSpeaking(false),
    });
  }

  function playGraduated() {
    void speakEnglishGraduated({
      text: targetText,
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
  }

  function handleCheckSpelling(e: React.FormEvent) {
    e.preventDefault();
    if (!typedText.trim()) return;
    const res = evaluateDictationSpelling(targetText, typedText);
    setEvaluation(res);
    onResult?.(res, promptType);
  }

  return (
    <div
      className={`rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/80 ${
        compact ? 'p-3.5 space-y-3' : 'p-5 space-y-4'
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header & Target Toggle (Word vs English Example) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
          <Keyboard className="h-4 w-4 text-blue-600 dark:text-sky-400 shrink-0" />
          <span>الإملاء السمعي</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasExample && (
            <div className="inline-flex items-center rounded-lg bg-slate-200/70 dark:bg-slate-800 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setPromptType('word');
                  setTypedText('');
                  setEvaluation(null);
                }}
                className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                  promptType === 'word'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                الكلمة
              </button>
              <button
                type="button"
                onClick={() => {
                  setPromptType('example');
                  setTypedText('');
                  setEvaluation(null);
                }}
                className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                  promptType === 'example'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                المثال الإنجليزي
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowArabicHint((v) => !v)}
            className="text-[11px] font-medium text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
          >
            {showArabicHint ? 'إخفاء التلميح' : 'إظهار المعنى كتلميح'}
          </button>
        </div>
      </div>

      {showArabicHint && (
        <p className="text-xs text-slate-600 dark:text-slate-300">
          المعنى:{' '}
          <span className="font-bold text-red-700 dark:text-rose-400">
            {promptType === 'example' && card.exampleAr ? card.exampleAr : card.arabicMeaning}
          </span>
        </p>
      )}

      {/* Audio Listen Controls + Slow Button + Stepped/Graduated Speed */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => playPrompt()}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white transition-colors cursor-pointer ${
              isSpeaking && graduatedStepRate === null
                ? 'bg-blue-700'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span>
              {isSpeaking && graduatedStepRate === null
                ? 'جارٍ النطق...'
                : promptType === 'example'
                  ? 'استماع للمثال'
                  : 'استماع للكلمة'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => playPrompt(0.72)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
          >
            <Gauge className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
            <span>نطق بطيء</span>
          </button>
        </div>

        <SpeechSpeedControls
          compact
          rate={speechRate}
          onChangeRate={(nextRate) => {
            setSpeechRate(nextRate);
            playPrompt(nextRate);
          }}
          onPlayGraduated={playGraduated}
          isGraduatedPlaying={isSpeaking && graduatedStepRate !== null}
          graduatedStepRate={graduatedStepRate}
        />
      </div>

      {/* Dictation Input & Immediate Spell Check */}
      <form onSubmit={handleCheckSpelling} className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          dir="ltr"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={typedText}
          onChange={(e) => setTypedText(e.target.value)}
          placeholder={
            promptType === 'example'
              ? 'اكتب الجملة الإنجليزية التي سمعتها...'
              : 'اكتب الكلمة الإنجليزية التي سمعتها...'
          }
          className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-en text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!typedText.trim()}
          className="rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
        >
          فحص التهجئة
        </button>
      </form>

      {/* Character-by-Character Highlighted Result */}
      {evaluation && (
        <div
          className={`rounded-xl border p-3.5 space-y-2.5 ${
            evaluation.isCorrect
              ? 'border-emerald-300 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/35'
              : 'border-rose-300 dark:border-rose-800/70 bg-rose-50/80 dark:bg-rose-950/35'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 font-bold">
              {evaluation.isCorrect ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-emerald-800 dark:text-emerald-300">
                    ممتاز! التهجئة صحيحة 100%
                  </span>
                </>
              ) : (
                <>
                  <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                  <span className="text-rose-800 dark:text-rose-300">
                    تحتاج تصحيحاً (دقة {evaluation.accuracyPercent}%) — حُفظت في قائمة تحتاج تكراراً
                  </span>
                </>
              )}
            </div>
            {!evaluation.isCorrect && (
              <span className="text-[11px] font-medium text-rose-700 dark:text-rose-300">
                ناقص: {evaluation.missingCount} · خطأ: {evaluation.wrongCount + evaluation.extraCount}
              </span>
            )}
          </div>

          {/* Highlighted Spelling Diff */}
          <div className="rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-950 px-3 py-2.5">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">
              مقارنة الحروف (الأخضر صحيح · الأحمر خطأ · المخطّط/المميز ناقص):
            </p>
            <div dir="ltr" className="font-en text-base sm:text-lg font-bold tracking-wide flex flex-wrap gap-0.5">
              {evaluation.segments.map((seg, idx) => {
                if (seg.kind === 'correct') {
                  return (
                    <span
                      key={idx}
                      className="rounded px-0.5 text-emerald-700 dark:text-emerald-400"
                    >
                      {seg.expectedChar === ' ' ? '\u00A0' : seg.expectedChar}
                    </span>
                  );
                }
                if (seg.kind === 'missing') {
                  return (
                    <span
                      key={idx}
                      title="حرف ناقص"
                      className="rounded border-b-2 border-amber-500 bg-amber-100/85 dark:bg-amber-900/60 px-1 text-amber-900 dark:text-amber-200"
                    >
                      {seg.expectedChar === ' ' ? '␣' : seg.expectedChar}
                    </span>
                  );
                }
                if (seg.kind === 'wrong') {
                  return (
                    <span
                      key={idx}
                      title={`كتبت "${seg.typedChar}" والصحيح "${seg.expectedChar}"`}
                      className="inline-flex items-baseline gap-0.5 rounded bg-rose-100 dark:bg-rose-900/60 px-1 text-rose-800 dark:text-rose-200"
                    >
                      <span className="line-through opacity-65 text-xs">{seg.typedChar}</span>
                      <span>{seg.expectedChar}</span>
                    </span>
                  );
                }
                return (
                  <span
                    key={idx}
                    title="حرف زائد"
                    className="rounded bg-rose-200/70 dark:bg-rose-950 px-1 text-rose-700 dark:text-rose-400 line-through"
                  >
                    {seg.typedChar}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
