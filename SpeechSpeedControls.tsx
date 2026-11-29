import { Gauge, Minus, Plus, TrendingUp } from 'lucide-react';
import { getSpeechRateLabelAr, SPEECH_RATE_STEPS } from '../utils/audioPlayer';

interface SpeechSpeedControlsProps {
  rate: number;
  onChangeRate: (nextRate: number) => void;
  onPlayGraduated?: () => void;
  isGraduatedPlaying?: boolean;
  graduatedStepRate?: number | null;
  compact?: boolean;
}

export function SpeechSpeedControls({
  rate,
  onChangeRate,
  onPlayGraduated,
  isGraduatedPlaying = false,
  graduatedStepRate = null,
  compact = false,
}: SpeechSpeedControlsProps) {
  const currentIdx = SPEECH_RATE_STEPS.findIndex((s) => Math.abs(s - rate) < 0.04);
  const resolvedIdx = currentIdx >= 0 ? currentIdx : 2;

  function stepDown() {
    const nextIdx = Math.max(0, resolvedIdx - 1);
    onChangeRate(SPEECH_RATE_STEPS[nextIdx]);
  }

  function stepUp() {
    const nextIdx = Math.min(SPEECH_RATE_STEPS.length - 1, resolvedIdx + 1);
    onChangeRate(SPEECH_RATE_STEPS[nextIdx]);
  }

  const quickButtons = [
    { label: 'بطيء', value: 0.75 },
    { label: 'عادي', value: 1.0 },
    { label: 'سريع', value: 1.25 },
  ];

  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 ${
        compact ? 'text-[11px]' : 'text-xs'
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Slow / Normal / Fast Quick Presets */}
      <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 p-0.5">
        {quickButtons.map((btn) => {
          const active = Math.abs(rate - btn.value) < 0.06;
          return (
            <button
              key={btn.value}
              type="button"
              onClick={() => onChangeRate(btn.value)}
              className={`rounded-md px-2 py-1 font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-white dark:bg-slate-950 text-blue-700 dark:text-sky-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {btn.label}
            </button>
          );
        })}
      </div>

      {/* Stepped +/- Graduation */}
      <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5">
        <button
          type="button"
          onClick={stepDown}
          disabled={resolvedIdx <= 0}
          aria-label="إبطاء النطق خطوة"
          className="rounded p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
        >
          <Minus className="h-3 w-3" />
        </button>
        <span
          dir="ltr"
          title={getSpeechRateLabelAr(rate)}
          className="inline-flex items-center gap-1 px-1 font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums"
        >
          <Gauge className="h-3 w-3 text-blue-600 dark:text-sky-400" />
          <span>{rate.toFixed(rate % 1 === 0 ? 1 : 2).replace(/0$/, '')}x</span>
        </span>
        <button
          type="button"
          onClick={stepUp}
          disabled={resolvedIdx >= SPEECH_RATE_STEPS.length - 1}
          aria-label="تسريع النطق خطوة"
          className="rounded p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
        >
          <Plus className="h-3 w-3" />
        </button>
      </div>

      {/* Graduated Slow -> Medium -> Fast Sequence Button */}
      {onPlayGraduated && (
        <button
          type="button"
          onClick={onPlayGraduated}
          title="استماع متدرج من البطيء إلى السريع"
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            isGraduatedPlaying
              ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300'
          }`}
        >
          <TrendingUp className="h-3.5 w-3.5" />
          <span>
            {isGraduatedPlaying && graduatedStepRate
              ? `تدرج (${graduatedStepRate}x)...`
              : 'تدرج بطيء ← سريع'}
          </span>
        </button>
      )}
    </div>
  );
}
