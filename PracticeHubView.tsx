import React from 'react';
import {
  BookOpenCheck,
  CalendarCheck2,
  Ear,
  Grid2x2,
  Keyboard,
  ListOrdered,
  MessageSquareText,
  Mic,
  PenLine,
  Target,
} from 'lucide-react';
import {
  ChatMessage,
  ChatMode,
  DailyChallengeProgress,
  ExtractedWordCandidate,
  PracticeSubTab,
  VocabWord,
  VoiceName,
} from '../types/vocab';
import { DailyChallengeView } from './DailyChallengeView';
import {
  MatchingExercise,
  PronunciationExercise,
  SentenceBuilderExercise,
} from './ExercisesView';
import { AudioQuizView } from './AudioQuizView';
import { ListeningDictationExercise } from './ListeningDictationExercise';
import { AiTutorChat } from './AiTutorChat';
import { ReadingPracticeView } from './ReadingPracticeView';
import { GuessAndLearnView } from './GuessAndLearnView';
import { ComposeSentenceExercise } from './ComposeSentenceExercise';

interface PracticeHubViewProps {
  subTab: PracticeSubTab;
  onChangeSubTab: (tab: PracticeSubTab) => void;
  words: VocabWord[];
  existingWordsLower: Set<string>;
  selectedVoice: VoiceName;
  dailyProgress: DailyChallengeProgress;
  onCompleteDaily: (dateKey: string) => void;
  onSaveNewWords: (candidates: ExtractedWordCandidate[], deckName: string) => number;
  onRateWord: (id: string, outcome: 'repeat' | 'review' | 'mastered') => void;
  onUpdateWord: (id: string, patch: Partial<VocabWord>) => void;
  onGoToExtract: () => void;
  chatMessages: ChatMessage[];
  onChangeChatMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  chatMode: ChatMode;
  onChangeChatMode: (mode: ChatMode) => void;
}

const SUB_TABS: Array<{
  id: PracticeSubTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'daily', label: 'التحديات اليومية', icon: CalendarCheck2 },
  { id: 'compose', label: 'كوّن جملة من كلماتك', icon: PenLine },
  { id: 'reading', label: 'القراءة والنطق', icon: BookOpenCheck },
  { id: 'guess', label: 'خمن وتعلم', icon: Target },
  { id: 'dictation', label: 'الاستماع والكتابة', icon: Keyboard },
  { id: 'matching', label: 'مطابقة الكلمات', icon: Grid2x2 },
  { id: 'sentences', label: 'ترتيب الجمل', icon: ListOrdered },
  { id: 'pronunciation', label: 'تمارين النطق', icon: Mic },
  { id: 'quiz', label: 'اختبار السمع', icon: Ear },
  { id: 'chat', label: 'المعلم الذكي الصوتي', icon: MessageSquareText },
];

export function PracticeHubView({
  subTab,
  onChangeSubTab,
  words,
  existingWordsLower,
  selectedVoice,
  dailyProgress,
  onCompleteDaily,
  onSaveNewWords,
  onRateWord,
  onUpdateWord,
  onGoToExtract,
  chatMessages,
  onChangeChatMessages,
  chatMode,
  onChangeChatMode,
}: PracticeHubViewProps) {
  return (
    <section className="mx-auto max-w-[1100px] px-4 py-8 sm:px-6">
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          التمارين التفاعلية والتحديات اليومية
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          درّب ذاكرتك وسمعك ونطقك عبر تمارين عملية قصيرة وتحديات يومية متجددة.
        </p>
      </div>

      {/* Sub-navigation Segmented Control */}
      <div
        role="tablist"
        aria-label="أنواع التمارين التفاعلية"
        className="mb-6 flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5"
      >
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChangeSubTab(tab.id)}
              className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm transition-all cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-blue-600 text-white font-extrabold shadow-xs'
                  : 'text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Exercise Module */}
      {subTab === 'daily' && (
        <DailyChallengeView
          words={words}
          existingWordsLower={existingWordsLower}
          selectedVoice={selectedVoice}
          progress={dailyProgress}
          onCompleteToday={onCompleteDaily}
          onSaveNewWords={onSaveNewWords}
        />
      )}

      {subTab === 'compose' && (
        <ComposeSentenceExercise
          words={words}
          selectedVoice={selectedVoice}
          onRateWord={onRateWord}
          onGoToExtract={onGoToExtract}
        />
      )}

      {subTab === 'reading' && (
        <ReadingPracticeView words={words} selectedVoice={selectedVoice} />
      )}

      {subTab === 'guess' && (
        <GuessAndLearnView
          words={words}
          selectedVoice={selectedVoice}
          onRateWord={onRateWord}
          onUpdateWord={onUpdateWord}
          onGoToExtract={onGoToExtract}
        />
      )}

      {subTab === 'dictation' && (
        <ListeningDictationExercise
          words={words}
          selectedVoice={selectedVoice}
          onRateWord={onRateWord}
          onUpdateWord={onUpdateWord}
          onGoToExtract={onGoToExtract}
        />
      )}

      {subTab === 'matching' && (
        <MatchingExercise
          words={words}
          selectedVoice={selectedVoice}
          onGoToExtract={onGoToExtract}
        />
      )}

      {subTab === 'sentences' && (
        <SentenceBuilderExercise words={words} selectedVoice={selectedVoice} />
      )}

      {subTab === 'pronunciation' && (
        <PronunciationExercise
          words={words}
          selectedVoice={selectedVoice}
          onRateWord={onRateWord}
        />
      )}

      {subTab === 'quiz' && (
        <AudioQuizView
          words={words}
          selectedVoice={selectedVoice}
          onRateWord={onRateWord}
          onUpdateWord={onUpdateWord}
          onGoToExtract={onGoToExtract}
        />
      )}

      {subTab === 'chat' && (
        <AiTutorChat
          messages={chatMessages}
          onChangeMessages={onChangeChatMessages}
          chatMode={chatMode}
          onChangeChatMode={onChangeChatMode}
          words={words}
          selectedVoice={selectedVoice}
        />
      )}
    </section>
  );
}
