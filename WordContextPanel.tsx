import { useState } from 'react';
import { BookMarked, ChevronDown, ChevronUp, MessageCircle, Sparkles } from 'lucide-react';
import { ExtractedWordCandidate } from '../types/vocab';
import { getWordUsageContext } from '../utils/wordContext';

interface WordContextPanelProps {
  word: Pick<
    ExtractedWordCandidate,
    'word' | 'arabicMeaning' | 'partOfSpeech' | 'level' | 'usageContext'
  >;
  defaultExpanded?: boolean;
}

export function WordContextPanel({ word, defaultExpanded = false }: WordContextPanelProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const ctx = getWordUsageContext(word);

  return (
    <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-800/80">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-sky-400 hover:text-blue-900 dark:hover:text-sky-300 transition-colors cursor-pointer"
      >
        <Sparkles className="h-3.5 w-3.5 shrink-0" />
        <span>الاستخدام في السياق والمرادفات والعبارات</span>
        {expanded ? (
          <ChevronUp className="h-3.5 w-3.5" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5" />
        )}
      </button>

      {expanded && (
        <div className="mt-2.5 grid grid-cols-1 gap-2 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-950/50 p-3 text-xs">
          <div className="flex flex-wrap items-baseline gap-1.5">
            <span className="inline-flex items-center gap-1 font-bold text-slate-800 dark:text-slate-200">
              <BookMarked className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>مرادف شائع:</span>
            </span>
            <span dir="ltr" className="font-en font-semibold text-indigo-700 dark:text-indigo-300">
              {ctx.synonym}
            </span>
          </div>

          <div className="flex flex-wrap items-baseline gap-1.5">
            <span className="font-bold text-slate-800 dark:text-slate-200">
              تركيب / عبارة شائعة:
            </span>
            <span dir="ltr" className="font-en font-bold text-slate-900 dark:text-white">
              {ctx.collocation}
            </span>
            <span className="text-slate-500 dark:text-slate-400">({ctx.collocationAr})</span>
          </div>

          <div className="flex items-start gap-1.5 text-slate-700 dark:text-slate-300 leading-relaxed">
            <MessageCircle className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <p>
              <span className="font-bold text-slate-800 dark:text-slate-200">موقف يومي: </span>
              {ctx.dailySituationAr}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
