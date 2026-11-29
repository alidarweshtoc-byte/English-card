import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  PlusSquare,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PWAInstallGuideModal: React.FC<PWAInstallGuideModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { isInstallable, isInstalled, isIOS, isEmbeddedIframe, install } = usePWAInstall();
  const [selectedGuideTab, setSelectedGuideTab] = useState<'android' | 'ios'>(() =>
    isIOS ? 'ios' : 'android'
  );
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    setSelectedGuideTab(isIOS ? 'ios' : 'android');
  }, [isIOS]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const appUrl =
    typeof window !== 'undefined' ? window.location.origin : '';

  async function handleCopyAppUrl() {
    if (!appUrl) return;
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-install-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/pwa-192x192.png"
              alt="English Card"
              className="h-9 w-9 rounded-xl object-cover shadow-xs"
            />
            <div>
              <h3
                id="pwa-install-modal-title"
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                تحويل الصفحة إلى تطبيق أندرويد وآيفون
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                يعمل كتطبيق مستقل مع أيقونة على الشاشة الرئيسية ودعم عدم الاتصال
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة التثبيت"
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[78vh] overflow-y-auto">
          {isInstalled ? (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>التطبيق مثبت بالفعل ويعمل حالياً بوضع التطبيق المستقل!</span>
            </div>
          ) : isInstallable ? (
            <div className="rounded-xl border border-blue-200 dark:border-sky-800/70 bg-blue-50/70 dark:bg-sky-950/35 p-4 space-y-3">
              <p className="text-xs font-medium text-blue-950 dark:text-sky-100 leading-relaxed">
                جهازك يدعم التثبيت الفوري بنقرة واحدة لتحويل الموقع إلى تطبيق كامل على الشاشة الرئيسية:
              </p>
              <button
                type="button"
                onClick={async () => {
                  const accepted = await install();
                  if (accepted) onClose();
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700 transition-colors cursor-pointer"
              >
                <Download className="h-4 w-4" />
                <span>تثبيت التطبيق الآن على الجهاز</span>
              </button>
            </div>
          ) : null}

          {isEmbeddedIframe && appUrl && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/30 p-3.5 space-y-2">
              <p className="text-xs text-amber-950 dark:text-amber-200 leading-relaxed">
                أنت تفتح الصفحة حالياً داخل إطار معاينة. لتثبيت التطبيق على أندرويد أو آيفون، انسخ الرابط وافتحه مباشرة في متصفح <strong>Chrome</strong> (أندرويد) أو <strong>Safari</strong> (آيفون):
              </p>
              <div className="flex items-center gap-2">
                <p
                  dir="ltr"
                  className="flex-1 truncate rounded-lg border border-amber-200 dark:border-amber-800/70 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-slate-700 dark:text-slate-300 text-left"
                >
                  {appUrl}
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopyAppUrl()}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-900 hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400 dark:text-emerald-600" />
                      <span>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>نسخ الرابط</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Platform Switcher: Android vs iPhone */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => setSelectedGuideTab('android')}
              className={`rounded-lg py-2 text-xs font-bold transition-colors cursor-pointer ${
                selectedGuideTab === 'android'
                  ? 'bg-white dark:bg-slate-950 text-blue-700 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              أندرويد (Android)
            </button>
            <button
              type="button"
              onClick={() => setSelectedGuideTab('ios')}
              className={`rounded-lg py-2 text-xs font-bold transition-colors cursor-pointer ${
                selectedGuideTab === 'ios'
                  ? 'bg-white dark:bg-slate-950 text-blue-700 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              آيفون وآيباد (iOS)
            </button>
          </div>

          {selectedGuideTab === 'android' ? (
            <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              <li className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold text-white">
                  1
                </span>
                <span>
                  افتح رابط التطبيق في متصفح <strong>Google Chrome</strong> أو <strong>Samsung Internet</strong> على هاتفك الأندرويد.
                </span>
              </li>
              <li className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold text-white">
                  2
                </span>
                <span>
                  اضغط على زر القائمة <strong>⋮</strong> (الثلاث نقاط أعلى المتصفح) أو سيظهر لك زر <strong>تثبيت التطبيق</strong> مباشرة.
                </span>
              </li>
              <li className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold text-white">
                  3
                </span>
                <span>
                  اختر <strong>تثبيت التطبيق (Install App)</strong> أو <strong>الإضافة إلى الشاشة الرئيسية</strong> — سيُثبت التطبيق بأيقونة <strong>EnglishCard</strong> ويعمل بوضع ملء الشاشة.
                </span>
              </li>
            </ol>
          ) : (
            <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              <li className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold text-white">
                  1
                </span>
                <span>
                  افتح رابط التطبيق في متصفح <strong>Safari</strong> على جهاز الآيفون أو الآيباد.
                </span>
              </li>
              <li className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold text-white">
                  2
                </span>
                <span className="flex flex-wrap items-center gap-1">
                  اضغط على أيقونة المشاركة
                  <Share className="inline h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
                  في شريط Safari السفلي.
                </span>
              </li>
              <li className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold text-white">
                  3
                </span>
                <span className="flex flex-wrap items-center gap-1">
                  مرّر للأسفل واختر
                  <PlusSquare className="inline h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
                  <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong> ثم اضغط <strong>إضافة</strong>.
                </span>
              </li>
            </ol>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            {appUrl && !isEmbeddedIframe ? (
              <button
                type="button"
                onClick={() => void handleCopyAppUrl()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <ExternalLink className="h-3.5 w-3.5" />}
                <span>{copiedUrl ? 'تم نسخ رابط التطبيق' : 'نسخ رابط التثبيت للهاتف'}</span>
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-slate-100 dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  // Suppress button when already running as an installed standalone mobile/desktop app
  if (isInstalled) {
    return null;
  }

  async function handleClick() {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setIsGuideOpen(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label="تثبيت التطبيق على أندرويد وآيفون"
        title="تثبيت التطبيق على أندرويد وآيفون"
        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 sm:px-3 py-2 text-xs sm:text-sm font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        {isInstallable ? (
          <Download className="h-4 w-4 shrink-0" />
        ) : (
          <Smartphone className="h-4 w-4 shrink-0" />
        )}
        <span className="hidden sm:inline">
          {isIOS ? 'تثبيت للآيفون' : 'تثبيت التطبيق'}
        </span>
      </button>

      <PWAInstallGuideModal
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
      />
    </>
  );
};

export const InstallMobileAppSettingsSection: React.FC = () => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Smartphone className="h-4 w-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              تثبيت التطبيق على أندرويد وآيفون (PWA)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isInstalled
                ? 'التطبيق مثبت بالفعل على جهازك ويعمل بوضع التطبيق المستقل مع حفظ الكلمات دون اتصال.'
                : 'حوّل هذه الصفحة إلى تطبيق هاتف مستقل على أندرويد وآيفون بأيقونة خاصة وعمل دون إنترنت.'}
            </p>
          </div>
        </div>

        {!isInstalled && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isInstallable && (
              <button
                type="button"
                onClick={() => void install()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 transition-colors cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>تثبيت مباشر</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsGuideOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <Smartphone className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
              <span>خطوات التثبيت لأندرويد وآيفون</span>
            </button>
          </div>
        )}
      </div>

      <PWAInstallGuideModal
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
      />
    </section>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 start-4 z-40 flex items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>وضع عدم الاتصال — تُستخدم بياناتك وكلماتك المحفوظة محلياً</span>
    </div>
  );
};
