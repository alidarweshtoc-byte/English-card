import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
  Type as TypeIcon,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  StudyLevelInfo,
  SyncedUserData,
  UserAccount,
} from '../types/vocab';
import { SavedAccountRegistryItem } from '../utils/accountStorage';
import { formatFileSize } from '../utils/fileCompressor';
import { UserAvatar } from './UserAvatar';

export const LAST_LOGIN_EMAIL_KEY = 'mufradat_last_email_v1';

function loadRememberedEmail(): string {
  try {
    return localStorage.getItem(LAST_LOGIN_EMAIL_KEY) || '';
  } catch {
    return '';
  }
}

function saveRememberedEmail(email: string) {
  const clean = email.trim().toLowerCase();
  if (!clean) return;
  try {
    localStorage.setItem(LAST_LOGIN_EMAIL_KEY, clean);
  } catch {
    // ignore storage errors
  }
}

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserAccount | null;
  displayName: string;
  displayAvatar?: string;
  studyStats: StudyLevelInfo;
  currentGuestData: SyncedUserData;
  subscribersCount: number | null;
  savedAccounts?: SavedAccountRegistryItem[];
  onAuthSuccess: (params: {
    user: UserAccount;
    token: string;
    data: SyncedUserData;
    subscribersCount?: number;
    mergeGuestWords?: boolean;
  }) => void;
  onEmailAuth?: (params: {
    mode: 'login' | 'register';
    email: string;
    password: string;
    mergeGuestWords: boolean;
    importCurrentWords: boolean;
    guestData: SyncedUserData;
  }) => Promise<{
    closeModal: boolean;
    needsEmailVerification?: boolean;
    verificationEmailSent?: boolean;
    cloudError?: string;
    operationNotAllowed?: boolean;
  }>;
  onVerifyEmailAndSync?: () => Promise<{
    verified: boolean;
    synced: boolean;
    error?: string;
  }>;
  onResendVerificationEmail?: () => Promise<{ sent: boolean; error?: string }>;
  onLinkAccountWithPassword?: (password: string) => Promise<{
    synced: boolean;
    needsEmailVerification?: boolean;
    verificationEmailSent?: boolean;
    error?: string;
  }>;
  onSendCloudPasswordReset?: (email: string) => Promise<{ ok: boolean; error?: string }>;
  onGoogleSignIn?: (mergeGuestWords: boolean, loginHint?: string) => Promise<void>;
  onSwitchAccount?: (account: SavedAccountRegistryItem) => Promise<void>;
  onManualCloudSyncNow?: () => Promise<{
    synced: boolean;
    offline?: boolean;
    error?: string;
    lastSyncAtMs?: number;
  }>;
  isCloudSynced?: boolean;
  isPendingEmailVerification?: boolean;
  cloudSyncError?: string | null;
  lastCloudSyncAtMs?: number | null;
  onLogout: () => Promise<void>;
  onDeleteSavedFile?: (id: string) => void;
  onOpenSettings?: () => void;
}

export function AccountModal({
  isOpen,
  onClose,
  currentUser,
  displayName,
  displayAvatar,
  studyStats,
  currentGuestData,
  subscribersCount,
  savedAccounts = [],
  onAuthSuccess,
  onEmailAuth,
  onVerifyEmailAndSync,
  onResendVerificationEmail,
  onLinkAccountWithPassword,
  onSendCloudPasswordReset,
  onGoogleSignIn,
  onSwitchAccount,
  onManualCloudSyncNow,
  isCloudSynced = false,
  isPendingEmailVerification = false,
  cloudSyncError = null,
  lastCloudSyncAtMs = null,
  onLogout,
  onDeleteSavedFile,
  onOpenSettings,
}: AccountModalProps) {
  const [authTab, setAuthTab] = useState<'login' | 'register' | 'forgot'>('login');
  const [email, setEmail] = useState<string>(() => loadRememberedEmail());
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [importCurrentWords, setImportCurrentWords] = useState(true);
  const [mergeGuestOnLogin, setMergeGuestOnLogin] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  const [isSyncingNow, setIsSyncingNow] = useState(false);
  const [isVerifyingEmail, setIsVerifyingEmail] = useState(false);
  const [isResendingVerification, setIsResendingVerification] = useState(false);
  const [linkPassword, setLinkPassword] = useState('');
  const [isLinkingPassword, setIsLinkingPassword] = useState(false);
  const [switchingAccountId, setSwitchingAccountId] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedFileId, setExpandedFileId] = useState<string | null>(null);

  // Forgot-password OTP state
  const [forgotStep, setForgotStep] = useState<'request' | 'verify'>('request');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [forgotNotice, setForgotNotice] = useState<string | null>(null);
  const [resendCooldownSec, setResendCooldownSec] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    if (!email) {
      const remembered = loadRememberedEmail();
      if (remembered) setEmail(remembered);
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose, email]);

  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldownSec]);

  if (!isOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSyncNotice(null);
    setIsSubmitting(true);

    try {
      const cleanEmail = email.trim();

      if (onEmailAuth) {
        const result = await onEmailAuth({
          mode: authTab === 'register' ? 'register' : 'login',
          email: cleanEmail,
          password,
          mergeGuestWords: authTab === 'login' ? mergeGuestOnLogin : false,
          importCurrentWords,
          guestData: currentGuestData,
        });

        saveRememberedEmail(cleanEmail);
        setPassword('');
        setShowPassword(false);

        if (result.closeModal) {
          onClose();
          return;
        }
        if (result.needsEmailVerification) {
          setSyncNotice(
            result.verificationEmailSent
              ? `تم تسجيل الحساب بنجاح وإرسال رابط تفعيل السحابة إلى (${cleanEmail}). افتح بريدك واضغط على الرابط ثم اضغط «تحققت من البريد — مزامنة السحابة الآن».`
              : `تم تسجيل الحساب في السحابة، وبقي فقط تأكيد رابط التفعيل المرسل إلى (${cleanEmail}) ثم الضغط على «تحققت من البريد — مزامنة السحابة الآن».`
          );
          return;
        }
        if (result.cloudError) {
          setErrorMsg(result.cloudError);
        }
        return;
      }

      const endpoint = authTab === 'register' ? '/api/auth/register' : '/api/auth/login';
      const bodyPayload =
        authTab === 'register'
          ? {
              email: cleanEmail,
              password,
              initialData: importCurrentWords ? currentGuestData : undefined,
            }
          : {
              email: cleanEmail,
              password,
            };

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify(bodyPayload),
      });

      const data = (await response.json()) as {
        user?: UserAccount;
        token?: string;
        data?: SyncedUserData;
        subscribersCount?: number;
        error?: string;
      };

      if (!response.ok || !data.user || !data.token || !data.data) {
        throw new Error(data.error || 'تعذر إتمام العملية.');
      }

      if (data.user.email) {
        saveRememberedEmail(data.user.email);
      }

      onAuthSuccess({
        user: data.user,
        token: data.token,
        data: data.data,
        subscribersCount: data.subscribersCount,
        mergeGuestWords: authTab === 'login' ? mergeGuestOnLogin : false,
      });
      setPassword('');
      setShowPassword(false);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ غير متوقع.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function requestResetCode(cleanEmail: string) {
    setErrorMsg(null);
    setForgotNotice(null);
    setIsSubmitting(true);
    try {
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({ email: cleanEmail }),
      });

      const data = (await response.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
        retryAfterSeconds?: number;
      };

      if (!response.ok) {
        if (response.status === 503 && onSendCloudPasswordReset) {
          const fbReset = await onSendCloudPasswordReset(cleanEmail);
          if (fbReset.ok) {
            saveRememberedEmail(cleanEmail);
            setForgotNotice(
              `تم إرسال رابط إعادة تعيين كلمة المرور من سحابة Firebase إلى (${cleanEmail}). افحص بريدك الإلكتروني.`
            );
            setResendCooldownSec(60);
            return;
          }
        }
        if (typeof data.retryAfterSeconds === 'number' && data.retryAfterSeconds > 0) {
          setResendCooldownSec(data.retryAfterSeconds);
        }
        throw new Error(data.error || 'تعذر إرسال كود التفعيل حالياً.');
      }

      saveRememberedEmail(cleanEmail);
      setForgotNotice(
        data.message ||
          'تم إرسال كود التفعيل المكون من 6 أرقام إلى بريدك الإلكتروني المسجل.'
      );
      setForgotStep('verify');
      setResendCooldownSec(60);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ غير متوقع.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanEmail = email.trim();

    if (forgotStep === 'request') {
      await requestResetCode(cleanEmail);
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({
          email: cleanEmail,
          code: resetCode.trim(),
          newPassword,
        }),
      });

      const data = (await response.json()) as {
        user?: UserAccount;
        token?: string;
        data?: SyncedUserData;
        subscribersCount?: number;
        error?: string;
      };

      if (!response.ok || !data.user || !data.token || !data.data) {
        throw new Error(data.error || 'تعذر التحقق من الكود وتحديث كلمة المرور.');
      }

      if (data.user.email) {
        saveRememberedEmail(data.user.email);
      }

      onAuthSuccess({
        user: data.user,
        token: data.token,
        data: data.data,
        subscribersCount: data.subscribersCount,
      });

      setResetCode('');
      setNewPassword('');
      setShowNewPassword(false);
      setForgotNotice(null);
      setForgotStep('request');
      setAuthTab('login');
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ غير متوقع.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleGoogleClick(
    shouldMergeGuest: boolean,
    opts?: { loginHint?: string; closeOnSuccess?: boolean }
  ) {
    if (!onGoogleSignIn || isGoogleSubmitting || isSubmitting) return;
    setErrorMsg(null);
    setSyncNotice(null);
    setIsGoogleSubmitting(true);
    try {
      await onGoogleSignIn(shouldMergeGuest, opts?.loginHint);
      if (opts?.closeOnSuccess !== false) {
        onClose();
      } else {
        setSyncNotice('تم حفظ بيانات حسابك على سحابة Firebase Firestore وتحديث المتصدرين بنجاح.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل الدخول عبر حساب Google.');
    } finally {
      setIsGoogleSubmitting(false);
    }
  }

  async function handleManualSyncClick() {
    if (!onManualCloudSyncNow || isSyncingNow) return;
    setErrorMsg(null);
    setSyncNotice(null);
    setIsSyncingNow(true);
    try {
      const res = await onManualCloudSyncNow();
      if (res.offline) {
        setErrorMsg(
          res.error || 'أنت غير متصل بالإنترنت حالياً. لن يتم الحفظ في السحابة حتى يعود الاتصال.'
        );
      } else if (res.synced) {
        setSyncNotice(
          `تمت مزامنة ${currentGuestData.words.length} كلمة و${studyStats.xp} XP في قاعدة بيانات Firestore وتحديث قائمة المتصدرين بنجاح.`
        );
      } else {
        setErrorMsg(
          res.error || 'تعذر إتمام المزامنة مع السحابة حالياً. أعد تسجيل الدخول عبر Google.'
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر المزامنة مع السحابة.');
    } finally {
      setIsSyncingNow(false);
    }
  }

  async function handleVerifyEmailClick() {
    if (!onVerifyEmailAndSync || isVerifyingEmail) return;
    setErrorMsg(null);
    setSyncNotice(null);
    setIsVerifyingEmail(true);
    try {
      const res = await onVerifyEmailAndSync();
      if (res.verified && res.synced) {
        setSyncNotice('تم تأكيد البريد وربط الحساب وحفظ بياناته في سحابة Firestore بنجاح!');
      } else {
        setErrorMsg(res.error || 'لم يتم تأكيد البريد الإلكتروني بعد.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر التحقق من البريد.');
    } finally {
      setIsVerifyingEmail(false);
    }
  }

  async function handleResendVerificationClick() {
    if (!onResendVerificationEmail || isResendingVerification) return;
    setErrorMsg(null);
    setSyncNotice(null);
    setIsResendingVerification(true);
    try {
      const res = await onResendVerificationEmail();
      if (res.sent) {
        setSyncNotice(
          `تم إعادة إرسال رابط التفعيل إلى (${currentUser?.email || ''}). افحص صندوق الوارد أو الرسائل غير المرغوب فيها (Spam).`
        );
      } else {
        setErrorMsg(res.error || 'تعذر إعادة إرسال رابط التفعيل.');
      }
    } finally {
      setIsResendingVerification(false);
    }
  }

  async function handleLinkPasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!onLinkAccountWithPassword || isLinkingPassword) return;
    setErrorMsg(null);
    setSyncNotice(null);
    setIsLinkingPassword(true);
    try {
      const res = await onLinkAccountWithPassword(linkPassword);
      if (res.synced) {
        setLinkPassword('');
        setSyncNotice('تم ربط هذا الحساب ومزامنته في سحابة Firestore بنجاح!');
      } else if (res.needsEmailVerification) {
        setLinkPassword('');
        setSyncNotice(
          res.verificationEmailSent
            ? `تم إنشاء الحساب على السحابة وإرسال رابط التفعيل إلى (${currentUser?.email || ''}). اضغط على الرابط ثم اضغط «تحققت من البريد — مزامنة السحابة الآن».`
            : 'تم الربط الأولي — افتح بريدك لتأكيد رابط التفعيل ثم اضغط «تحققت من البريد — مزامنة السحابة الآن».'
        );
      } else if (res.error) {
        setErrorMsg(res.error);
      }
    } finally {
      setIsLinkingPassword(false);
    }
  }

  async function handleSwitchAccountClick(account: SavedAccountRegistryItem): Promise<boolean> {
    if (!onSwitchAccount || switchingAccountId) return false;
    setErrorMsg(null);
    setSyncNotice(null);
    setSwitchingAccountId(account.id);
    try {
      await onSwitchAccount(account);
      setSyncNotice(`تم التبديل إلى حساب «${account.username}» واسترجاع بياناته بنجاح.`);
      return true;
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'تعذر التبديل والمزامنة مع السحابة.'
      );
      return false;
    } finally {
      setSwitchingAccountId(null);
    }
  }

  const formatSyncTime = (ms?: number | null): string | null => {
    if (!ms || !Number.isFinite(ms)) return null;
    try {
      return new Date(ms).toLocaleString('ar-EG', {
        dateStyle: 'short',
        timeStyle: 'short',
      });
    } catch {
      return null;
    }
  };

  const formattedLastSync = formatSyncTime(lastCloudSyncAtMs);
  const displayedError = errorMsg || cloudSyncError;

  const hasLocalGuestData =
    currentGuestData.words.length > 0 || (currentGuestData.savedFiles?.length ?? 0) > 0;

  const isSameSavedAccount = (item: SavedAccountRegistryItem): boolean => {
    if (!currentUser) return false;
    if (item.id === currentUser.id) return true;
    if (item.email && currentUser.email && item.email.toLowerCase() === currentUser.email.toLowerCase()) {
      return true;
    }
    return false;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl"
      >
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 id="account-modal-title" className="text-lg font-bold text-slate-900 dark:text-white">
              {currentUser
                ? 'حسابي الشخصي ومستواي الدراسي'
                : authTab === 'forgot'
                  ? 'استرجاع الحساب بكود التفعيل'
                  : 'تسجيل الدخول بالبريد الإلكتروني'}
            </h2>
            {subscribersCount !== null && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                عدد المشتركين في التطبيق: {subscribersCount}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الحساب"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {currentUser ? (
          <div className="mt-5 space-y-4 max-h-[75vh] overflow-y-auto pe-1">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <UserAvatar
                  username={displayName}
                  avatarDataUrl={displayAvatar}
                  levelNumber={studyStats.levelNumber}
                  size="lg"
                  showLevelBadge
                />
                <div className="min-w-0">
                  <p className="text-base font-bold text-slate-900 dark:text-white truncate" dir="auto">
                    {currentUser.username}
                  </p>
                  <p className="text-xs font-semibold text-blue-700 dark:text-sky-400 mt-0.5 tabular-nums">
                    المستوى {studyStats.levelNumber} · {studyStats.levelTitleAr} ({studyStats.xp} XP)
                  </p>
                  {currentUser.email && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5 font-en" dir="ltr">
                      {currentUser.email}
                    </p>
                  )}
                  <p
                    className={`text-xs flex items-center gap-1 mt-1 ${
                      isCloudSynced
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : isPendingEmailVerification
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {isCloudSynced ? (
                      <>
                        <Cloud className="h-3.5 w-3.5 shrink-0" />
                        <span>مزامنة سحابية نشطة عبر Firestore</span>
                      </>
                    ) : isPendingEmailVerification ? (
                      <>
                        <Mail className="h-3.5 w-3.5 shrink-0" />
                        <span>بانتظار تفعيل البريد لإتمام المزامنة السحابية</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>حساب محلي غير مربوط بالسحابة بعد</span>
                      </>
                    )}
                  </p>
                  {formattedLastSync && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      آخر مزامنة: {formattedLastSync}
                    </p>
                  )}
                </div>
              </div>

              {onOpenSettings && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  title="تعديل الصورة والاسم من الضبط"
                  className="shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-sky-400 cursor-pointer"
                >
                  <Settings className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Study Progress Bar */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 mb-1.5 tabular-nums">
                <span>التقدم للمستوى {studyStats.levelNumber + 1}</span>
                <span>{studyStats.progressPercent}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-blue-600 dark:bg-sky-500 transition-all duration-300"
                  style={{ width: `${studyStats.progressPercent}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-blue-100 dark:border-sky-900/50 bg-blue-50/70 dark:bg-sky-950/30 px-3.5 py-2.5 text-xs text-blue-900 dark:text-sky-200 leading-relaxed space-y-2.5">
              <p>
                تُحفظ ملفاتك وكلماتك وبيانات التطبيق ونقاطك على سحابة{' '}
                <span className="font-en font-semibold" dir="ltr">
                  {currentUser.email || currentUser.username}
                </span>{' '}
                بشكل دائم وتُزامن مع قائمة المتصدرين عند الاتصال بالإنترنت.
              </p>

              {isCloudSynced && onManualCloudSyncNow ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isSyncingNow}
                    onClick={() => void handleManualSyncClick()}
                    className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {isSyncingNow ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    <span>مزامنة الحساب الآن وتحديث المتصدرين</span>
                  </button>
                </div>
              ) : isPendingEmailVerification ? (
                <div className="space-y-2 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/90 dark:bg-amber-950/30 p-2.5 text-[11px] text-amber-900 dark:text-amber-200">
                  <p className="font-semibold">
                    افحص بريدك (<span dir="ltr" className="font-en">{currentUser.email}</span>) واضغط على رابط التفعيل المرسل من Firebase لتفعيل الحفظ السحابي والمشاركة في المتصدرين.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {onVerifyEmailAndSync && (
                      <button
                        type="button"
                        disabled={isVerifyingEmail}
                        onClick={() => void handleVerifyEmailClick()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                      >
                        {isVerifyingEmail ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        <span>تحققت من البريد — مزامنة السحابة الآن</span>
                      </button>
                    )}
                    {onResendVerificationEmail && (
                      <button
                        type="button"
                        disabled={isResendingVerification}
                        onClick={() => void handleResendVerificationClick()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {isResendingVerification ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Mail className="h-3.5 w-3.5" />
                        )}
                        <span>إعادة إرسال رابط التفعيل</span>
                      </button>
                    )}
                    {onGoogleSignIn && (
                      <button
                        type="button"
                        disabled={isGoogleSubmitting}
                        onClick={() =>
                          void handleGoogleClick(true, {
                            loginHint: currentUser.email,
                            closeOnSuccess: false,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 dark:border-sky-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-blue-800 dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {isGoogleSubmitting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Cloud className="h-3.5 w-3.5" />
                        )}
                        <span>أو المزامنة الفورية عبر Google</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {onLinkAccountWithPassword && currentUser.email && (
                    <form onSubmit={handleLinkPasswordSubmit} className="flex flex-wrap items-center gap-2">
                      <input
                        type="password"
                        required
                        minLength={6}
                        maxLength={128}
                        dir="ltr"
                        value={linkPassword}
                        onChange={(e) => setLinkPassword(e.target.value)}
                        placeholder="أدخل الرمز السري (6+ أحرف) للربط السحابي"
                        className="flex-1 min-w-[180px] rounded-lg border border-blue-200 dark:border-sky-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white font-en focus:border-blue-600 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={isLinkingPassword}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                      >
                        {isLinkingPassword ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Cloud className="h-3.5 w-3.5" />
                        )}
                        <span>ربط البريد بالسحابة</span>
                      </button>
                    </form>
                  )}

                  {onGoogleSignIn && (
                    <button
                      type="button"
                      disabled={isGoogleSubmitting}
                      onClick={() =>
                        void handleGoogleClick(true, {
                          loginHint: currentUser.email,
                          closeOnSuccess: false,
                        })
                      }
                      className="inline-flex items-center gap-2 rounded-lg border border-blue-200 dark:border-sky-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-blue-800 dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {isGoogleSubmitting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Cloud className="h-3.5 w-3.5" />
                      )}
                      <span>مزامنة الحساب عبر سحابة Google المجانية</span>
                    </button>
                  )}
                </div>
              )}

              {syncNotice && (
                <div className="flex items-start gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-2 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{syncNotice}</span>
                </div>
              )}

              {displayedError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/40 px-2.5 py-2 text-[11px] font-semibold text-red-800 dark:text-red-300">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                  <span>{displayedError}</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center tabular-nums">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">الكلمات</p>
                <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                  {currentGuestData.words.length}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">المتقنة</p>
                <p className="mt-1 text-base font-bold text-emerald-700 dark:text-emerald-400">
                  {studyStats.masteredCount}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">سلسلة الأيام</p>
                <p className="mt-1 text-base font-bold text-amber-700 dark:text-amber-400">
                  {currentGuestData.dailyProgress.streak}
                </p>
              </div>
            </div>

            {/* Saved Files / Extracted Sources History */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-3">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  الملفات والمصادر المحفوظة ({currentGuestData.savedFiles?.length ?? 0})
                </h3>
              </div>
              {!currentGuestData.savedFiles || currentGuestData.savedFiles.length === 0 ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  عند رفع ملف PDF أو صورة أو استخراج نص، سيُحفظ سجل الملف وملخصه تلقائياً هنا على
                  بريدك الإلكتروني.
                </p>
              ) : (
                <div className="space-y-2 max-h-44 overflow-y-auto pe-1">
                  {currentGuestData.savedFiles.map((fileItem) => (
                    <div
                      key={fileItem.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          {fileItem.mode === 'image' ? (
                            <ImageIcon className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                          ) : fileItem.mode === 'text' ? (
                            <TypeIcon className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          ) : (
                            <FileText className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-white truncate" dir="auto">
                              {fileItem.title}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                              {fileItem.wordsCount} كلمة
                              {fileItem.fileSizeBytes
                                ? ` · ${formatFileSize(fileItem.fileSizeBytes)}`
                                : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {fileItem.preservedLayoutText && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedFileId((prev) =>
                                  prev === fileItem.id ? null : fileItem.id
                                )
                              }
                              className="rounded px-1.5 py-0.5 text-[11px] font-medium text-blue-700 dark:text-sky-400 hover:bg-blue-50 dark:hover:bg-sky-950/40 cursor-pointer"
                            >
                              {expandedFileId === fileItem.id ? 'إخفاء' : 'معاينة'}
                            </button>
                          )}
                          {onDeleteSavedFile && (
                            <button
                              type="button"
                              onClick={() => onDeleteSavedFile(fileItem.id)}
                              aria-label={`حذف ${fileItem.title}`}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      {fileItem.sourceSummary && (
                        <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                          {fileItem.sourceSummary}
                        </p>
                      )}
                      {expandedFileId === fileItem.id && fileItem.preservedLayoutText && (
                        <pre
                          dir="auto"
                          className="mt-2 max-h-28 overflow-y-auto whitespace-pre-wrap break-words rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2 font-sans text-[11px] text-slate-700 dark:text-slate-300"
                        >
                          {fileItem.preservedLayoutText}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Account Switcher ("تبديل الحساب") */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
                  <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    تبديل الحساب ({savedAccounts.length})
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {onGoogleSignIn && (
                    <button
                      type="button"
                      disabled={isGoogleSubmitting}
                      onClick={() => void handleGoogleClick(false, { closeOnSuccess: false })}
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {isGoogleSubmitting ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Cloud className="h-3 w-3" />
                      )}
                      <span>إضافة حساب Google للسحابة</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await onLogout();
                      setAuthTab('login');
                      setEmail('');
                      setPassword('');
                      setSyncNotice(null);
                      setErrorMsg(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-blue-200 dark:border-sky-800 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-semibold text-blue-700 dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <UserPlus className="h-3 w-3" />
                    <span>تسجيل خروج وإضافة بريد جديد</span>
                  </button>
                </div>
              </div>

              {savedAccounts.length > 0 && (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pe-1">
                  {savedAccounts.map((acc) => {
                    const isCurrent = isSameSavedAccount(acc);
                    const isSwitching = switchingAccountId === acc.id;
                    return (
                      <div
                        key={`${acc.id}-${acc.email || acc.username}`}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                          isCurrent
                            ? 'border-blue-300 dark:border-sky-700 bg-blue-50/70 dark:bg-sky-950/30'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <UserAvatar
                            username={acc.username}
                            avatarDataUrl={acc.avatarDataUrl}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-slate-900 dark:text-white truncate">
                                {acc.username}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                  acc.fromCloud
                                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {acc.fromCloud
                                  ? acc.provider === 'google'
                                    ? 'سحابة Google'
                                    : 'مربوط بالسحابة'
                                  : 'محلي فقط'}
                              </span>
                            </div>
                            {acc.email && (
                              <p
                                dir="ltr"
                                className="font-en text-[11px] text-slate-500 dark:text-slate-400 truncate"
                              >
                                {acc.email}
                              </p>
                            )}
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {acc.wordsCount} كلمة · {acc.xp} XP · المستوى {acc.levelNumber}
                            </p>
                          </div>
                        </div>

                        {isCurrent ? (
                          <span className="shrink-0 rounded-md bg-blue-600/10 dark:bg-sky-500/20 px-2 py-1 text-[10px] font-bold text-blue-700 dark:text-sky-300">
                            نشط الآن
                          </span>
                        ) : (
                          onSwitchAccount && (
                            <button
                              type="button"
                              disabled={Boolean(switchingAccountId)}
                              onClick={() => void handleSwitchAccountClick(acc)}
                              className="shrink-0 inline-flex items-center gap-1 rounded-md bg-slate-900 dark:bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                            >
                              {isSwitching ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <LogIn className="h-3 w-3" />
                              )}
                              <span>تبديل</span>
                            </button>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={async () => {
                await onLogout();
                onClose();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-2.5 text-sm font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/50 transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>تسجيل الخروج (مع بقاء بياناتك محفوظة)</span>
            </button>
          </div>
        ) : authTab === 'forgot' ? (
          <div className="mt-5">
            <div className="mb-4 rounded-xl border border-blue-100 dark:border-sky-900/50 bg-blue-50/70 dark:bg-sky-950/30 px-3.5 py-2.5 text-xs text-blue-900 dark:text-sky-200 leading-relaxed flex items-start gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-blue-600 dark:text-sky-400" />
              <span>
                {forgotStep === 'request'
                  ? 'أدخل بريدك الإلكتروني المسجل وسنرسل لك كود تفعيل من 6 أرقام لتغيير كلمة المرور والاحتفاظ بكل كلماتك وملفاتك.'
                  : 'أدخل كود التفعيل المكون من 6 أرقام الذي وصلك على البريد ثم اختر كلمة مرور جديدة للدخول مباشرة.'}
              </span>
            </div>

            <form onSubmit={handleForgotSubmit} className="space-y-4">
              {forgotStep === 'request' ? (
                <div>
                  <label
                    htmlFor="forgot-email"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    البريد الإلكتروني المسجل
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      id="forgot-email"
                      type="email"
                      inputMode="email"
                      required
                      maxLength={254}
                      dir="ltr"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 ps-9 pe-3.5 py-2.5 text-sm text-slate-900 dark:text-white font-en focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-3 py-2 text-xs">
                    <span className="font-en font-medium text-slate-800 dark:text-slate-200 truncate" dir="ltr">
                      {email}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotStep('request');
                        setErrorMsg(null);
                        setForgotNotice(null);
                      }}
                      className="shrink-0 font-semibold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      تغيير البريد
                    </button>
                  </div>

                  {forgotNotice && (
                    <div className="flex items-start gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                      <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                      <span>{forgotNotice}</span>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="reset-otp-code"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      كود التفعيل المرسل إلى البريد (6 أرقام)
                    </label>
                    <input
                      id="reset-otp-code"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      required
                      maxLength={6}
                      dir="ltr"
                      autoComplete="one-time-code"
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-center text-lg font-bold tracking-[0.4em] text-slate-900 dark:text-white font-en focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="reset-new-password"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      كلمة المرور الجديدة (4 أحرف أو أرقام على الأقل)
                    </label>
                    <div className="relative">
                      <input
                        id="reset-new-password"
                        type={showNewPassword ? 'text' : 'password'}
                        required
                        minLength={4}
                        maxLength={128}
                        dir="ltr"
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="••••"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 ps-3.5 pe-10 py-2.5 text-sm text-slate-900 dark:text-white font-en focus:border-blue-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((prev) => !prev)}
                        aria-label={showNewPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                        className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      >
                        {showNewPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:bg-blue-400 transition-colors cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>جارٍ المعالجة...</span>
                  </>
                ) : forgotStep === 'request' ? (
                  <>
                    <Mail className="h-4 w-4" />
                    <span>إرسال كود التفعيل إلى البريد</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="h-4 w-4" />
                    <span>تأكيد الكود وتحديث كلمة المرور والدخول</span>
                  </>
                )}
              </button>

              {forgotStep === 'verify' && (
                <div className="flex items-center justify-center">
                  <button
                    type="button"
                    disabled={isSubmitting || resendCooldownSec > 0}
                    onClick={() => void requestResetCode(email.trim())}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-sky-400 hover:underline disabled:text-slate-400 disabled:no-underline cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>
                      {resendCooldownSec > 0
                        ? `إعادة إرسال الكود بعد ${resendCooldownSec} ثانية`
                        : 'إعادة إرسال كود التفعيل'}
                    </span>
                  </button>
                </div>
              )}

              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setErrorMsg(null);
                    setForgotNotice(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-sky-400 cursor-pointer"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                  <span>العودة إلى تسجيل الدخول</span>
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="mt-5">
            {savedAccounts.length > 0 && onSwitchAccount && (
              <div className="mb-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <Users className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
                  <span>تبديل الحساب — حساباتك المحفوظة على الجهاز ({savedAccounts.length})</span>
                </div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto pe-1">
                  {savedAccounts.map((acc) => (
                    <div
                      key={`${acc.id}-${acc.email || acc.username}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <UserAvatar
                          username={acc.username}
                          avatarDataUrl={acc.avatarDataUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-white truncate">
                            {acc.username}
                          </p>
                          {acc.email && (
                            <p
                              dir="ltr"
                              className="font-en text-[11px] text-slate-500 dark:text-slate-400 truncate"
                            >
                              {acc.email}
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(switchingAccountId)}
                        onClick={async () => {
                          const ok = await handleSwitchAccountClick(acc);
                          if (ok) onClose();
                        }}
                        className="shrink-0 inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                      >
                        {switchingAccountId === acc.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <LogIn className="h-3 w-3" />
                        )}
                        <span>دخول</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {onGoogleSignIn && (
              <div className="mb-4 space-y-3">
                <button
                  type="button"
                  disabled={isGoogleSubmitting || isSubmitting}
                  onClick={() => void handleGoogleClick(hasLocalGuestData)}
                  className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/80 disabled:opacity-60 transition-colors cursor-pointer shadow-xs"
                >
                  {isGoogleSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                  ) : (
                    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                  )}
                  <span>المتابعة والمزامنة السحابية عبر حساب Google</span>
                </button>

                <div className="relative flex items-center py-1">
                  <div className="grow border-t border-slate-200 dark:border-slate-800" />
                  <span className="shrink px-3 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                    أو باستخدام البريد الإلكتروني والرمز السري
                  </span>
                  <div className="grow border-t border-slate-200 dark:border-slate-800" />
                </div>
              </div>
            )}

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mb-4 leading-relaxed">
              سجّل دخولك أو أنشئ حساباً عبر <strong>البريد الإلكتروني</strong> مع{' '}
              <strong>الرمز السري</strong> (6 أحرف أو أرقام على الأقل) لربط حسابك تلقائياً بسحابة Firebase وحفظ كلماتك من أي جهاز.
            </p>

            {/* Tabs */}
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1 mb-5">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('login');
                  setErrorMsg(null);
                }}
                className={`rounded-md py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  authTab === 'login'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                تسجيل الدخول
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('register');
                  setErrorMsg(null);
                }}
                className={`rounded-md py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  authTab === 'register'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                حساب جديد
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  البريد الإلكتروني
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    id="auth-email"
                    type="email"
                    inputMode="email"
                    required
                    maxLength={254}
                    dir="ltr"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 ps-9 pe-3.5 py-2.5 text-sm text-slate-900 dark:text-white font-en focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {authTab === 'register'
                      ? 'الرمز السري (6 أحرف أو أرقام على الأقل)'
                      : 'الرمز السري'}
                  </label>
                  {authTab === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab('forgot');
                        setForgotStep('request');
                        setErrorMsg(null);
                        setForgotNotice(null);
                      }}
                      className="text-xs font-semibold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      نسيت كلمة السر؟
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={authTab === 'register' ? 6 : 4}
                    maxLength={128}
                    dir="ltr"
                    autoComplete={authTab === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={authTab === 'register' ? '••••••' : '••••'}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 ps-3.5 pe-10 py-2.5 text-sm text-slate-900 dark:text-white font-en focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  تبقى حساباتك وإيميلاتك مربوطة بالسحابة ومحفوظة دائماً عبر تحديثات التطبيق ويمكنك الدخول بها من أي جهاز.
                </p>
              </div>

              {authTab === 'register' && (
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={importCurrentWords}
                    onChange={(e) => setImportCurrentWords(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span>
                    نقل كلماتي ({currentGuestData.words.length}) والملفات (
                    {currentGuestData.savedFiles?.length ?? 0}) إلى الحساب الجديد
                  </span>
                </label>
              )}

              {authTab === 'login' && hasLocalGuestData && (
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={mergeGuestOnLogin}
                    onChange={(e) => setMergeGuestOnLogin(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span>
                    دمج كلمات هذا الجهاز غير المسجلة ({currentGuestData.words.length}) مع حسابي
                  </span>
                </label>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:bg-blue-400 transition-colors cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>جارٍ المعالجة...</span>
                  </>
                ) : authTab === 'register' ? (
                  <>
                    <UserPlus className="h-4 w-4" />
                    <span>إنشاء الحساب بالبريد والبدء</span>
                  </>
                ) : (
                  <>
                    <LogIn className="h-4 w-4" />
                    <span>دخول إلى حسابي</span>
                  </>
                )}
              </button>

              <div className="pt-1 text-center text-xs text-slate-500 dark:text-slate-400">
                {authTab === 'login' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('register');
                      setErrorMsg(null);
                    }}
                    className="font-semibold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    جديد هنا؟ أنشئ حساباً ببريدك الإلكتروني الآن
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('login');
                      setErrorMsg(null);
                    }}
                    className="font-semibold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    لديك حساب بالفعل؟ سجّل الدخول الآن
                  </button>
                )}
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
