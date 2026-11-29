import { Settings } from 'lucide-react';
import { AppTab, StudyLevelInfo, UserAccount } from '../types/vocab';
import appIconUrl from '../assets/images/english_card_icon_1795418458246.jpg';
import { UserAvatar } from './UserAvatar';
import { PWAInstallButton } from './PWAInstallBanner';

interface HeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  totalWords: number;
  sharedWordsCount: number;
  currentUser: UserAccount | null;
  displayName: string;
  displayAvatar?: string;
  studyStats: StudyLevelInfo;
  onOpenAccountModal: () => void;
  onOpenSettings: () => void;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string }> = [
  { id: 'extract', label: 'إضافة كلمات' },
  { id: 'dictionary', label: 'القاموس والترجمة' },
  { id: 'list', label: 'المفردات' },
  { id: 'shared', label: 'مكتبة المستخدمين' },
  { id: 'flashcards', label: 'البطاقات' },
  { id: 'practice', label: 'التمارين' },
  { id: 'leaderboard', label: 'المتصدرون' },
];

export function Header({
  activeTab,
  onSelectTab,
  totalWords,
  sharedWordsCount,
  currentUser,
  displayName,
  displayAvatar,
  studyStats,
  onOpenAccountModal,
  onOpenSettings,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm transition-colors">
      <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Zone 1: Brand wordmark + icon */}
        <button
          type="button"
          onClick={() => onSelectTab('extract')}
          dir="ltr"
          className="flex items-center gap-2.5 font-en text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600"
        >
          <img
            src={appIconUrl}
            alt="English Card"
            referrerPolicy="no-referrer"
            className="h-8 w-8 rounded-lg object-cover shadow-xs"
          />
          <span>English Card</span>
        </button>

        {/* Zone 2: Bold, cleanly aligned single-line navigation links */}
        <nav
          aria-label="التنقل الرئيسي"
          className="hidden lg:flex items-center gap-1 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-800/60 p-1 text-xs xl:text-sm"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative rounded-lg px-2 xl:px-2.5 py-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  isActive
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-sky-400 font-extrabold shadow-xs'
                    : 'text-slate-700 dark:text-slate-200 font-bold hover:bg-white/70 dark:hover:bg-slate-900/50 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <span>{item.label}</span>
                {item.id === 'list' && totalWords > 0 && (
                  <span className="ms-1 text-xs font-semibold text-slate-400 dark:text-slate-400 tabular-nums">
                    ({totalWords})
                  </span>
                )}
                {item.id === 'shared' && sharedWordsCount > 0 && (
                  <span className="ms-1 text-xs font-semibold text-slate-400 dark:text-slate-400 tabular-nums">
                    ({sharedWordsCount})
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: PWA Install + Dedicated "الضبط" Button + Account Button */}
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="الضبط والإعدادات"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Settings className="h-4 w-4 text-blue-600 dark:text-sky-400 shrink-0" />
            <span>الضبط</span>
          </button>

          <button
            type="button"
            onClick={onOpenAccountModal}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-bold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <UserAvatar
              username={displayName}
              avatarDataUrl={displayAvatar}
              levelNumber={studyStats.levelNumber}
              size="sm"
            />
            <span className="max-w-[115px] truncate">
              {currentUser ? currentUser.username : 'تسجيل الدخول'}
            </span>
            <span className="hidden sm:inline text-[11px] font-semibold text-blue-100 tabular-nums">
              · م{studyStats.levelNumber}
            </span>
          </button>
        </div>
      </div>

      {/* Compact mobile & tablet navigation row with bolder menu labels */}
      <nav
        aria-label="تنقل الشاشات الصغيرة"
        className="flex lg:hidden items-center border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3 py-2 overflow-x-auto gap-1.5"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`px-3 py-1.5 text-xs rounded-lg whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                isActive
                  ? 'bg-blue-600 text-white font-extrabold shadow-xs'
                  : 'border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 font-bold hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </header>
  );
}
