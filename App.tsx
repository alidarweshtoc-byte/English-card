import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Bell, X } from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';
import { User as FirebaseUser, onAuthStateChanged } from 'firebase/auth';
import {
  AppTab,
  ChatMessage,
  ChatMode,
  DailyChallengeProgress,
  DirectChatPeer,
  ExtractedWordCandidate,
  PracticeSubTab,
  ReminderSettings,
  SavedSourceFile,
  SharedVocabWord,
  SyncedUserData,
  ThemeMode,
  UserAccount,
  VocabWord,
  VoiceName,
} from './types/vocab';
import { Header } from './components/Header';
import { ExtractorView } from './components/ExtractorView';
import { DictionaryTranslatorView } from './components/DictionaryTranslatorView';
import { WordListView } from './components/WordListView';
import { SharedWordsView } from './components/SharedWordsView';
import { FlashcardsView } from './components/FlashcardsView';
import { PracticeHubView } from './components/PracticeHubView';
import { LeaderboardView } from './components/LeaderboardView';
import { AccountModal, LAST_LOGIN_EMAIL_KEY } from './components/AccountModal';
import { SettingsModal } from './components/SettingsModal';
import { DirectMessagingView } from './components/DirectMessagingView';
import { OfflineIndicator } from './components/PWAInstallBanner';
import { auth, verifyFirestoreConnection } from './firebase';
import {
  fetchCloudLeaderboardEntries,
  fetchCloudUserProfile,
  fetchCloudUserProfileByEmail,
  firebaseUserToAccount,
  linkOrSignInWithEmailCloud,
  loadCachedCloudLeaderboard,
  reloadVerifiedFirebaseUser,
  resendVerificationEmailCloud,
  sendPasswordResetEmailCloud,
  signInWithGoogleCloud,
  signOutCloud,
  syncAccountAndLeaderboardToCloud,
} from './utils/cloudSync';
import { formatFirestoreErrorForUi } from './utils/firestoreErrors';
import { ensureOfflineDictionaryCached } from './utils/offlineDictionary';
import { subscribeUserDirectChats } from './utils/directMessaging';
import {
  AUTO_COLOR_STORAGE_KEY,
  GUEST_PROFILE_STORAGE_KEY,
  GuestProfile,
  REMINDER_STORAGE_KEY,
  THEME_STORAGE_KEY,
  computeStudyLevelStats,
  loadGuestProfile,
  loadInitialAutoColor,
  loadInitialReminderSettings,
  loadInitialTheme,
} from './utils/studyLevel';
import appIconUrl from './assets/images/english_card_icon_1795418458246.jpg';
import {
  DAILY_STORAGE_KEY,
  InitialAccountSessionState,
  SAVED_FILES_STORAGE_KEY,
  STORAGE_KEY,
  SavedAccountRegistryItem,
  VOICE_STORAGE_KEY,
  getEmailStorageKey,
  hasPendingAccountSync,
  hasPendingProfileSync,
  loadActiveAccountFromStorage,
  loadEmailLocalData,
  loadGuestDailyProgress,
  loadGuestSavedFiles,
  loadGuestVoice,
  loadGuestWords,
  loadSavedAccountsRegistry,
  resolveInitialSessionState,
  saveActiveAccountToStorage,
  saveEmailLocalData,
  setPendingAccountSync,
  setPendingProfileSync,
  upsertSavedAccountRegistry,
} from './utils/accountStorage';

export default function App() {
  const initialSessionRef = useRef<InitialAccountSessionState | null>(null);
  if (initialSessionRef.current === null) {
    initialSessionRef.current = resolveInitialSessionState();
  }
  const initialSession = initialSessionRef.current;

  const [words, setWords] = useState<VocabWord[]>(() => initialSession.words);
  const [savedFiles, setSavedFiles] = useState<SavedSourceFile[]>(
    () => initialSession.savedFiles
  );
  const [activeTab, setActiveTab] = useState<AppTab>('extract');
  const [practiceSubTab, setPracticeSubTab] = useState<PracticeSubTab>('daily');
  const [flashcardDeckFilter, setFlashcardDeckFilter] = useState<string>('all');
  const [customFlashcardIds, setCustomFlashcardIds] = useState<string[] | null>(null);
  const [sharedFlashcardWords, setSharedFlashcardWords] = useState<VocabWord[] | null>(null);
  const [selectedVoice, setSelectedVoice] = useState<VoiceName>(
    () => initialSession.selectedVoice
  );
  const [dailyProgress, setDailyProgress] = useState<DailyChallengeProgress>(
    () => initialSession.dailyProgress
  );

  // Community Shared Vocabulary ("كلمات المستخدمين المحفوظة")
  const [sharedWords, setSharedWords] = useState<SharedVocabWord[]>([]);
  const [isLoadingSharedWords, setIsLoadingSharedWords] = useState(false);
  const [isReclassifyingShared, setIsReclassifyingShared] = useState(false);

  // Account session state (restored immediately from localStorage first; token held in React memory)
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() => initialSession.user);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountRegistryItem[]>(() =>
    loadSavedAccountsRegistry()
  );
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [lastCloudSyncAtMs, setLastCloudSyncAtMs] = useState<number | null>(() => {
    if (!initialSession.user) return null;
    const match = loadSavedAccountsRegistry().find(
      (item) =>
        item.id === initialSession.user!.id ||
        (item.email &&
          initialSession.user!.email &&
          item.email.toLowerCase() === initialSession.user!.email.toLowerCase())
    );
    return match?.lastSyncAtMs ?? null;
  });
  const skipNextSyncRef = useRef(false);
  const skipNextCloudSyncRef = useRef(false);
  const hasMountedAccountLocalRef = useRef(false);
  const lastHandledCloudUidRef = useRef<string | null>(null);
  const isHandlingGoogleInteractiveRef = useRef(false);

  const isCloudSynced = Boolean(
    firebaseUser &&
      firebaseUser.emailVerified &&
      currentUser &&
      (!currentUser.email ||
        !firebaseUser.email ||
        firebaseUser.email.toLowerCase() === currentUser.email.toLowerCase())
  );

  const isPendingEmailVerification = Boolean(
    firebaseUser &&
      !firebaseUser.emailVerified &&
      currentUser &&
      (!currentUser.email ||
        !firebaseUser.email ||
        firebaseUser.email.toLowerCase() === currentUser.email.toLowerCase())
  );

  // Theme, Auto-Color Cards, Daily Study Reminders & Guest Profile
  const [theme, setTheme] = useState<ThemeMode>(loadInitialTheme);
  const [autoColorCards, setAutoColorCards] = useState<boolean>(loadInitialAutoColor);
  const [reminderSettings, setReminderSettings] = useState<ReminderSettings>(
    loadInitialReminderSettings
  );
  const [guestProfile, setGuestProfile] = useState<GuestProfile>(loadGuestProfile);
  const [activeReminderAlert, setActiveReminderAlert] = useState<{
    title: string;
    body: string;
  } | null>(null);

  // Free AI Tutor Chat state (used strictly inside Practice Hub)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatMode, setChatMode] = useState<ChatMode>('conversation');

  // User-to-User Chat & Voice Drawer state (supports ?room=CODE invite URLs)
  const [initialCommunityRoomId] = useState<string | null>(() => {
    try {
      const code = new URLSearchParams(window.location.search).get('room');
      return code ? code.trim() : null;
    } catch {
      return null;
    }
  });
  const [isCommunityDrawerOpen, setIsCommunityDrawerOpen] = useState<boolean>(() => {
    try {
      return Boolean(new URLSearchParams(window.location.search).get('room'));
    } catch {
      return false;
    }
  });
  const [selectedChatPeer, setSelectedChatPeer] = useState<DirectChatPeer | null>(null);
  const [unreadPeerUids, setUnreadPeerUids] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!isCloudSynced || !firebaseUser) {
      setUnreadPeerUids(new Set());
      return;
    }
    const uid = firebaseUser.uid;
    const unsub = subscribeUserDirectChats(
      uid,
      (threads) => {
        const nextSet = new Set<string>();
        for (const t of threads) {
          if (t.unreadForUid === uid) {
            const peerUid = t.participantA === uid ? t.participantB : t.participantA;
            if (peerUid) nextSet.add(peerUid);
          }
        }
        setUnreadPeerUids(nextSet);
      },
      () => undefined
    );
    return () => unsub();
  }, [isCloudSynced, firebaseUser]);

  // Registered application subscribers count (combines Express server + Firebase Firestore users)
  const [subscribersCount, setSubscribersCount] = useState<number | null>(() => {
    try {
      const cachedRaw = localStorage.getItem('mufradat_subscribers_count_v1');
      if (cachedRaw) {
        const parsed = Number(cachedRaw);
        if (Number.isFinite(parsed) && parsed >= 0) return parsed;
      }
      const cachedLb = loadCachedCloudLeaderboard();
      return cachedLb.length > 0 ? cachedLb.length : null;
    } catch {
      return null;
    }
  });

  const refreshSubscribersCount = useCallback(async () => {
    let firestoreError: string | null = null;
    try {
      const [statsRes, serverLbRes, cloudLbResult] = await Promise.all([
        fetch('/api/stats').catch(() => null),
        fetch('/api/leaderboard').catch(() => null),
        fetchCloudLeaderboardEntries(500).catch((err) => {
          firestoreError = formatFirestoreErrorForUi(
            err,
            'تعذر جلب بيانات المشتركين من Firestore.'
          );
          return null;
        }),
      ]);

      let serverStatsCount = 0;
      if (statsRes && statsRes.ok) {
        const payload = (await statsRes.json().catch(() => null)) as { subscribersCount?: number } | null;
        if (typeof payload?.subscribersCount === 'number') {
          serverStatsCount = payload.subscribersCount;
        }
      }

      const uniqueIds = new Set<string>();
      const uniqueEmails = new Set<string>();

      if (serverLbRes && serverLbRes.ok) {
        const lbPayload = (await serverLbRes.json().catch(() => null)) as {
          entries?: Array<{ id?: string; email?: string }>;
        } | null;
        if (Array.isArray(lbPayload?.entries)) {
          for (const entry of lbPayload.entries) {
            if (entry?.email) uniqueEmails.add(entry.email.trim().toLowerCase());
            if (entry?.id) uniqueIds.add(entry.id);
          }
        }
      }

      if (Array.isArray(cloudLbResult)) {
        setCloudSyncError(null);
        for (const entry of cloudLbResult) {
          if (entry?.email) uniqueEmails.add(entry.email.trim().toLowerCase());
          if (entry?.id) uniqueIds.add(entry.id);
        }
      } else {
        if (firestoreError) {
          setCloudSyncError(firestoreError);
        }
        const cachedCloud = loadCachedCloudLeaderboard();
        for (const entry of cachedCloud) {
          if (entry?.email) uniqueEmails.add(entry.email.trim().toLowerCase());
          if (entry?.id) uniqueIds.add(entry.id);
        }
      }

      const cloudLbCount = Array.isArray(cloudLbResult) ? cloudLbResult.length : 0;
      const totalCount = Math.max(
        uniqueEmails.size,
        uniqueIds.size,
        serverStatsCount,
        cloudLbCount
      );
      if (totalCount > 0 || statsRes?.ok || Array.isArray(cloudLbResult)) {
        setSubscribersCount(totalCount);
        try {
          localStorage.setItem('mufradat_subscribers_count_v1', String(totalCount));
        } catch {
          // ignore
        }
      }
    } catch (err) {
      setCloudSyncError(
        formatFirestoreErrorForUi(err, 'حدث خطأ أثناء تحديث بيانات المشتركين من Firestore.')
      );
    }
  }, []);

  const fetchSharedWords = () => {
    setIsLoadingSharedWords(true);
    fetch('/api/shared-words')
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { words?: SharedVocabWord[] } | null) => {
        if (Array.isArray(payload?.words)) {
          setSharedWords(payload.words);
        }
      })
      .catch(() => {
        // ignore transient shared-words error
      })
      .finally(() => {
        setIsLoadingSharedWords(false);
      });
  };

  const publishSharedWords = async (
    items: Array<
      Pick<
        ExtractedWordCandidate,
        'word' | 'arabicMeaning' | 'partOfSpeech' | 'phonetic' | 'exampleEn' | 'exampleAr' | 'level'
      > & { deck?: string }
    >,
    validateWithAi: boolean
  ): Promise<SharedVocabWord[]> => {
    if (items.length === 0) return [];
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch('/api/shared-words', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({ words: items, validateWithAi }),
      });
      if (res.ok) {
        const payload = (await res.json()) as { savedWords?: SharedVocabWord[] };
        fetchSharedWords();
        return Array.isArray(payload.savedWords) ? payload.savedWords : [];
      }
    } catch {
      // keep personal save resilient even if network fails
    }
    return [];
  };

  const handleReclassifySharedWords = async () => {
    if (isReclassifyingShared) return;
    setIsReclassifyingShared(true);
    try {
      const res = await fetch('/api/shared-words/reclassify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (res.ok) {
        const payload = (await res.json()) as { words?: SharedVocabWord[] };
        if (Array.isArray(payload.words)) {
          setSharedWords(payload.words);
        }
      }
    } catch {
      // ignore transient error
    } finally {
      setIsReclassifyingShared(false);
    }
  };

  // Latest state snapshot ref used to flush pending data right before any silent self-update
  const latestStateRef = useRef({
    currentUser,
    authToken,
    words,
    savedFiles,
    selectedVoice,
    dailyProgress,
  });
  useEffect(() => {
    latestStateRef.current = {
      currentUser,
      authToken,
      words,
      savedFiles,
      selectedVoice,
      dailyProgress,
    };
  }, [currentUser, authToken, words, savedFiles, selectedVoice, dailyProgress]);

  const initialAppVersionRef = useRef<string | null>(null);
  const isApplyingSilentUpdateRef = useRef(false);

  // Silent background self-update: checks /api/app-version & SW updates, preserves accounts/local data,
  // and reloads automatically without prompting users.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let disposed = false;
    let deferredUpdateTimer: number | null = null;
    let swRegistration: ServiceWorkerRegistration | null = null;

    const flushAndSilentReload = async (targetVersion?: string) => {
      if (disposed || isApplyingSilentUpdateRef.current) return;

      // Avoid interrupting the user mid-keystroke; retry gently once idle
      const activeEl = document.activeElement;
      const isTyping =
        activeEl instanceof HTMLElement &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.isContentEditable);
      if (isTyping) {
        if (deferredUpdateTimer === null) {
          deferredUpdateTimer = window.setTimeout(() => {
            deferredUpdateTimer = null;
            void flushAndSilentReload(targetVersion);
          }, 4000);
        }
        return;
      }

      try {
        if (targetVersion && sessionStorage.getItem('mufradat_reloaded_version') === targetVersion) {
          return;
        }
        const lastSwReload = Number(sessionStorage.getItem('mufradat_last_silent_reload') || '0');
        if (!targetVersion && Date.now() - lastSwReload < 15000) {
          return;
        }
      } catch {
        // ignore sessionStorage restrictions
      }

      isApplyingSilentUpdateRef.current = true;

      try {
        const snap = latestStateRef.current;
        if (snap.currentUser) {
          saveActiveAccountToStorage(snap.currentUser);
          saveEmailLocalData(snap.currentUser, {
            words: snap.words,
            savedFiles: snap.savedFiles,
            selectedVoice: snap.selectedVoice,
            dailyProgress: snap.dailyProgress,
          });
          if (snap.authToken) {
            await fetch('/api/user/data', {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
                Authorization: `Bearer ${snap.authToken}`,
              },
              credentials: 'include',
              keepalive: true,
              body: JSON.stringify({
                words: snap.words,
                savedFiles: snap.savedFiles,
                selectedVoice: snap.selectedVoice,
                dailyProgress: snap.dailyProgress,
              }),
            }).catch(() => undefined);
          }
        }
      } catch {
        // never block reload on flush error
      }

      try {
        if (targetVersion) {
          sessionStorage.setItem('mufradat_reloaded_version', targetVersion);
        }
        sessionStorage.setItem('mufradat_last_silent_reload', String(Date.now()));
      } catch {
        // ignore
      }

      window.location.reload();
    };

    const checkAppVersion = async () => {
      if (disposed || isApplyingSilentUpdateRef.current) return;
      try {
        const res = await fetch('/api/app-version', {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' },
        });
        if (!res.ok) return;
        const payload = (await res.json()) as { version?: string };
        const nextVersion = typeof payload.version === 'string' ? payload.version.trim() : '';
        if (!nextVersion) return;

        if (!initialAppVersionRef.current) {
          initialAppVersionRef.current = nextVersion;
          return;
        }

        if (nextVersion !== initialAppVersionRef.current) {
          void flushAndSilentReload(nextVersion);
        }
      } catch {
        // ignore offline/transient errors silently
      }
    };

    let hadExistingController = false;
    const handleControllerChange = () => {
      if (hadExistingController) {
        void flushAndSilentReload();
      }
    };

    if ('serviceWorker' in navigator) {
      hadExistingController = Boolean(navigator.serviceWorker.controller);
      navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
      try {
        registerSW({
          immediate: true,
          onRegisteredSW(_swUrl, registration) {
            if (registration) {
              swRegistration = registration;
              void registration.update().catch(() => undefined);
            }
          },
          onRegisterError() {
            // fail gracefully when SW is unavailable in sandbox
          },
        });
      } catch {
        // fail gracefully when SW is unavailable in sandbox
      }
    }

    void checkAppVersion();

    const triggerSilentUpdateCheck = () => {
      if (swRegistration) {
        void swRegistration.update().catch(() => undefined);
      }
      void checkAppVersion();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        triggerSilentUpdateCheck();
      }
    };

    const pollInterval = window.setInterval(triggerSilentUpdateCheck, 120_000);
    window.addEventListener('focus', triggerSilentUpdateCheck);
    window.addEventListener('online', triggerSilentUpdateCheck);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      disposed = true;
      window.clearInterval(pollInterval);
      if (deferredUpdateTimer !== null) window.clearTimeout(deferredUpdateTimer);
      window.removeEventListener('focus', triggerSilentUpdateCheck);
      window.removeEventListener('online', triggerSilentUpdateCheck);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      }
    };
  }, []);

  // Initialize offline dictionary cache, verify Firestore connection, check session, shared words & cloud users on mount
  useEffect(() => {
    void ensureOfflineDictionaryCached();
    void verifyFirestoreConnection().then((res) => {
      if (!res.ok) {
        setCloudSyncError(
          formatFirestoreErrorForUi(
            res.error,
            'تعذر الاتصال بخادم Firebase Firestore.'
          )
        );
      }
    });
    void refreshSubscribersCount();
    fetchSharedWords();
    let active = true;
    fetch('/api/auth/me', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        async (
          payload: {
            user?: UserAccount | null;
            token?: string;
            data?: SyncedUserData;
            subscribersCount?: number;
          } | null
        ) => {
          if (!active) return;
          if (typeof payload?.subscribersCount === 'number') {
            setSubscribersCount((prev) => Math.max(prev ?? 0, payload.subscribersCount!));
          }
          // Never reset or wipe an account restored from localStorage if server has no active session
          if (!payload?.user) return;

          const existingLocalUser = loadActiveAccountFromStorage();
          const sameAccount =
            Boolean(existingLocalUser) &&
            (existingLocalUser!.id === payload.user.id ||
              (Boolean(existingLocalUser!.email) &&
                Boolean(payload.user.email) &&
                existingLocalUser!.email!.toLowerCase() === payload.user.email!.toLowerCase()));

          let resolvedUser = payload.user;
          if (
            sameAccount &&
            existingLocalUser &&
            hasPendingProfileSync(existingLocalUser) &&
            payload.token
          ) {
            // Preserve local offline profile edits and push them to the server
            resolvedUser = {
              ...payload.user,
              username: existingLocalUser.username,
              avatarDataUrl: existingLocalUser.avatarDataUrl,
            };
            void fetch('/api/user/profile', {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
                Authorization: `Bearer ${payload.token}`,
              },
              credentials: 'include',
              body: JSON.stringify({
                username: resolvedUser.username,
                avatarDataUrl: resolvedUser.avatarDataUrl,
              }),
            })
              .then((res) => {
                if (res.ok) {
                  setPendingProfileSync(resolvedUser, false);
                }
              })
              .catch(() => undefined);
          }

          if (resolvedUser.email) {
            try {
              localStorage.setItem(LAST_LOGIN_EMAIL_KEY, resolvedUser.email.toLowerCase());
            } catch {
              // ignore
            }
          }

          const serverData: SyncedUserData | null = payload.data
            ? {
                words: Array.isArray(payload.data.words) ? payload.data.words : [],
                savedFiles: Array.isArray(payload.data.savedFiles) ? payload.data.savedFiles : [],
                selectedVoice: payload.data.selectedVoice || 'Kore',
                dailyProgress: payload.data.dailyProgress ?? {
                  completedDates: [],
                  streak: 0,
                  totalCompleted: 0,
                },
              }
            : null;
          const localEmailBackup = loadEmailLocalData(resolvedUser);
          const hasServerData =
            Boolean(serverData) &&
            (serverData!.words.length > 0 ||
              (serverData!.savedFiles?.length ?? 0) > 0 ||
              serverData!.dailyProgress.totalCompleted > 0);
          const hasPendingData = hasPendingAccountSync(resolvedUser);
          const preferLocalBackup =
            Boolean(localEmailBackup) && (hasPendingData || !hasServerData);
          const resolvedData = preferLocalBackup ? localEmailBackup! : serverData;

          skipNextSyncRef.current = !preferLocalBackup;
          saveActiveAccountToStorage(resolvedUser);
          setCurrentUser(resolvedUser);
          setAuthToken(payload.token ?? null);
          if (resolvedData) {
            setWords(resolvedData.words);
            setSavedFiles(resolvedData.savedFiles ?? []);
            setSelectedVoice(resolvedData.selectedVoice || 'Kore');
            setDailyProgress(resolvedData.dailyProgress);
            saveEmailLocalData(resolvedUser, resolvedData);
            const resolvedStats = computeStudyLevelStats(
              resolvedData.words,
              resolvedData.dailyProgress
            );
            setSavedAccounts(
              upsertSavedAccountRegistry(resolvedUser, {
                provider: 'email',
                xp: resolvedStats.xp,
                wordsCount: resolvedData.words.length,
                levelNumber: resolvedStats.levelNumber,
                touchTimestamp: true,
              })
            );
          } else {
            setSavedAccounts(
              upsertSavedAccountRegistry(resolvedUser, {
                provider: 'email',
                touchTimestamp: true,
              })
            );
          }
        }
      )
      .catch(() => {
        // keep localStorage-restored account or guest state intact silently
      });
    return () => {
      active = false;
    };
  }, []);

  // Refresh shared words whenever user opens the shared community library tab
  useEffect(() => {
    if (activeTab === 'shared') {
      fetchSharedWords();
    }
  }, [activeTab]);

  // Persist guest data locally when not logged in
  useEffect(() => {
    if (currentUser) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(words));
    } catch {
      // ignore storage quota issues
    }
  }, [words, currentUser]);

  useEffect(() => {
    if (currentUser) return;
    try {
      localStorage.setItem(SAVED_FILES_STORAGE_KEY, JSON.stringify(savedFiles));
    } catch {
      // ignore storage quota issues
    }
  }, [savedFiles, currentUser]);

  useEffect(() => {
    if (currentUser) return;
    try {
      localStorage.setItem(VOICE_STORAGE_KEY, selectedVoice);
    } catch {
      // ignore
    }
  }, [selectedVoice, currentUser]);

  useEffect(() => {
    if (currentUser) return;
    try {
      localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(dailyProgress));
    } catch {
      // ignore
    }
  }, [dailyProgress, currentUser]);

  // Always persist active account metadata & per-account data directly to localStorage
  // (works even when offline or before/without an in-memory authToken)
  useEffect(() => {
    if (!currentUser) return;
    saveActiveAccountToStorage(currentUser);
    saveEmailLocalData(currentUser, {
      words,
      savedFiles,
      selectedVoice,
      dailyProgress,
    });
    if (!hasMountedAccountLocalRef.current) {
      hasMountedAccountLocalRef.current = true;
      return;
    }
    if (!skipNextSyncRef.current) {
      setPendingAccountSync(currentUser, true);
    }
  }, [words, savedFiles, selectedVoice, dailyProgress, currentUser]);

  // Sync authenticated account changes to server storage when authToken is active
  useEffect(() => {
    if (!currentUser || !authToken) return;
    if (skipNextSyncRef.current) {
      skipNextSyncRef.current = false;
      return;
    }

    const syncedUser = currentUser;
    const timer = window.setTimeout(() => {
      void fetch('/api/user/data', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${authToken}`,
        },
        credentials: 'include',
        body: JSON.stringify({
          words,
          savedFiles,
          selectedVoice,
          dailyProgress,
        }),
      })
        .then((res) => {
          if (res.ok) {
            setPendingAccountSync(syncedUser, false);
            fetchSharedWords();
          }
        })
        .catch(() => {
          // fail gracefully on transient network issue; pending sync flag remains set
        });
    }, 350);

    return () => window.clearTimeout(timer);
  }, [words, savedFiles, selectedVoice, dailyProgress, currentUser, authToken]);

  const applyFirebaseCloudUser = useCallback(
    async (
      fbUser: FirebaseUser,
      mergeGuestWords: boolean,
      options?: { throwOnError?: boolean }
    ) => {
      const snap = latestStateRef.current;
      const isDifferentPreviousAccount =
        Boolean(snap.currentUser) &&
        (snap.currentUser!.id !== fbUser.uid ||
          (Boolean(snap.currentUser!.email) &&
            Boolean(fbUser.email) &&
            snap.currentUser!.email!.toLowerCase() !== fbUser.email!.toLowerCase()));
      if (snap.currentUser && isDifferentPreviousAccount) {
        saveEmailLocalData(snap.currentUser, {
          words: snap.words,
          savedFiles: snap.savedFiles,
          selectedVoice: snap.selectedVoice,
          dailyProgress: snap.dailyProgress,
        });
      }

      let cloudRecord = null;
      try {
        cloudRecord = await fetchCloudUserProfile(fbUser);
      } catch (err) {
        const msg = formatFirestoreErrorForUi(
          err,
          'تعذر قراءة بيانات الحساب من Firestore.'
        );
        setCloudSyncError(msg);
        if (options?.throwOnError) {
          throw new Error(msg);
        }
      }

      const baseUser = cloudRecord?.user ?? firebaseUserToAccount(fbUser);
      const existingLocalUser = loadActiveAccountFromStorage();
      const sameEmail =
        Boolean(existingLocalUser?.email) &&
        Boolean(baseUser.email) &&
        existingLocalUser!.email!.toLowerCase() === baseUser.email!.toLowerCase();

      const resolvedUser: UserAccount =
        sameEmail && existingLocalUser && hasPendingProfileSync(existingLocalUser)
          ? {
              ...baseUser,
              username: existingLocalUser.username,
              avatarDataUrl: existingLocalUser.avatarDataUrl,
            }
          : baseUser;

      if (resolvedUser.email) {
        try {
          localStorage.setItem(LAST_LOGIN_EMAIL_KEY, resolvedUser.email.toLowerCase());
        } catch {
          // ignore
        }
      }

      const cloudData: SyncedUserData | null = cloudRecord?.data ?? null;
      const localEmailBackup = loadEmailLocalData(resolvedUser);

      const cloudHasData =
        Boolean(cloudData) &&
        (cloudData!.words.length > 0 ||
          (cloudData!.savedFiles?.length ?? 0) > 0 ||
          cloudData!.dailyProgress.totalCompleted > 0);
      const localHasData =
        Boolean(localEmailBackup) &&
        (localEmailBackup!.words.length > 0 ||
          (localEmailBackup!.savedFiles?.length ?? 0) > 0 ||
          localEmailBackup!.dailyProgress.totalCompleted > 0);

      const preferLocalBackup =
        localHasData && (!cloudHasData || hasPendingAccountSync(resolvedUser));

      let resolvedData: SyncedUserData = preferLocalBackup
        ? localEmailBackup!
        : cloudData ?? {
            words: [],
            savedFiles: [],
            selectedVoice: snap.selectedVoice || 'Kore',
            dailyProgress: { completedDates: [], streak: 0, totalCompleted: 0 },
          };

      if (mergeGuestWords && (snap.words.length > 0 || snap.savedFiles.length > 0)) {
        const seenWords = new Set(resolvedData.words.map((w) => w.word.trim().toLowerCase()));
        const extraWords = snap.words.filter((w) => {
          const key = w.word.trim().toLowerCase();
          if (!key || seenWords.has(key)) return false;
          seenWords.add(key);
          return true;
        });
        const seenFiles = new Set((resolvedData.savedFiles ?? []).map((f) => f.id));
        const extraFiles = snap.savedFiles.filter((f) => !seenFiles.has(f.id));
        if (extraWords.length > 0 || extraFiles.length > 0) {
          resolvedData = {
            ...resolvedData,
            words: [...extraWords, ...resolvedData.words],
            savedFiles: [...extraFiles, ...(resolvedData.savedFiles ?? [])],
          };
        }
      }

      const detectedProvider: 'google' | 'email' = fbUser.providerData?.some(
        (p) => p.providerId === 'google.com'
      )
        ? 'google'
        : 'email';

      skipNextCloudSyncRef.current = true;
      saveActiveAccountToStorage(resolvedUser);
      saveEmailLocalData(resolvedUser, resolvedData);
      const resolvedStats = computeStudyLevelStats(resolvedData.words, resolvedData.dailyProgress);
      setSavedAccounts(
        upsertSavedAccountRegistry(resolvedUser, {
          provider: detectedProvider,
          xp: resolvedStats.xp,
          wordsCount: resolvedData.words.length,
          levelNumber: resolvedStats.levelNumber,
          touchTimestamp: true,
          ...(cloudRecord?.lastSyncAtMs ? { lastSyncAtMs: cloudRecord.lastSyncAtMs } : {}),
          ...(cloudRecord ? { fromCloud: true } : {}),
        })
      );
      setCurrentUser(resolvedUser);
      setWords(resolvedData.words);
      setSavedFiles(resolvedData.savedFiles ?? []);
      setSelectedVoice(resolvedData.selectedVoice || 'Kore');
      setDailyProgress(resolvedData.dailyProgress);
      setCustomFlashcardIds(null);
      if (cloudRecord?.lastSyncAtMs) {
        setLastCloudSyncAtMs(cloudRecord.lastSyncAtMs);
      }

      try {
        const syncRes = await syncAccountAndLeaderboardToCloud(fbUser, resolvedUser, resolvedData);
        setPendingAccountSync(resolvedUser, !syncRes.synced);
        if (syncRes.synced) {
          const syncTs = syncRes.lastSyncAtMs ?? Date.now();
          setPendingProfileSync(resolvedUser, false);
          setCloudSyncError(null);
          setLastCloudSyncAtMs(syncTs);
          setSavedAccounts(
            upsertSavedAccountRegistry(resolvedUser, {
              provider: detectedProvider,
              xp: resolvedStats.xp,
              wordsCount: resolvedData.words.length,
              levelNumber: resolvedStats.levelNumber,
              touchTimestamp: true,
              lastSyncAtMs: syncTs,
              fromCloud: true,
            })
          );
          await refreshSubscribersCount();
        } else {
          const reason =
            syncRes.error || 'تعذر إتمام المزامنة مع Firestore حالياً.';
          setCloudSyncError(reason);
          if (options?.throwOnError) {
            throw new Error(reason);
          }
        }
      } catch (err) {
        setPendingAccountSync(resolvedUser, true);
        const msg = formatFirestoreErrorForUi(
          err,
          'فشل حفظ بيانات الحساب في قاعدة بيانات Firestore.'
        );
        setCloudSyncError(msg);
        if (options?.throwOnError) {
          throw new Error(msg);
        }
      }
    },
    [refreshSubscribersCount]
  );

  // Listen to Firebase Auth state changes for automatic cloud sync across reloads
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        lastHandledCloudUidRef.current = null;
        return;
      }
      void refreshSubscribersCount();
      if (!fbUser.emailVerified || isHandlingGoogleInteractiveRef.current) {
        return;
      }
      if (lastHandledCloudUidRef.current === fbUser.uid) {
        return;
      }
      lastHandledCloudUidRef.current = fbUser.uid;
      void applyFirebaseCloudUser(fbUser, false, { throwOnError: false });
    });

    return () => unsubscribe();
  }, [applyFirebaseCloudUser, refreshSubscribersCount]);

  // Debounced atomic Firestore sync (user profile + study data + leaderboard)
  useEffect(() => {
    if (!isCloudSynced || !firebaseUser || !currentUser) return;
    if (skipNextCloudSyncRef.current) {
      skipNextCloudSyncRef.current = false;
      return;
    }

    const activeUser = currentUser;
    const activeFbUser = firebaseUser;
    const timer = window.setTimeout(() => {
      void syncAccountAndLeaderboardToCloud(activeFbUser, activeUser, {
        words,
        savedFiles,
        selectedVoice,
        dailyProgress,
      })
        .then((res) => {
          if (res.synced) {
            const syncTs = res.lastSyncAtMs ?? Date.now();
            setPendingAccountSync(activeUser, false);
            setCloudSyncError(null);
            setLastCloudSyncAtMs(syncTs);
            const activeProvider: 'google' | 'email' = activeFbUser.providerData?.some(
              (p) => p.providerId === 'google.com'
            )
              ? 'google'
              : 'email';
            setSavedAccounts(
              upsertSavedAccountRegistry(activeUser, {
                provider: activeProvider,
                lastSyncAtMs: syncTs,
                fromCloud: true,
                touchTimestamp: false,
              })
            );
            void refreshSubscribersCount();
          } else if (res.error) {
            setCloudSyncError(res.error);
          }
        })
        .catch((err) => {
          setPendingAccountSync(activeUser, true);
          setCloudSyncError(
            formatFirestoreErrorForUi(err, 'تعذر حفظ التغييرات في Firestore.')
          );
        });
    }, 600);

    return () => window.clearTimeout(timer);
  }, [words, savedFiles, selectedVoice, dailyProgress, currentUser, firebaseUser, isCloudSynced, refreshSubscribersCount]);

  // Flush any offline pending changes to Firestore as soon as connectivity returns
  useEffect(() => {
    const handleBackOnline = () => {
      const snap = latestStateRef.current;
      const canSyncNow = Boolean(
        firebaseUser &&
          firebaseUser.emailVerified &&
          snap.currentUser &&
          (!snap.currentUser.email ||
            !firebaseUser.email ||
            firebaseUser.email.toLowerCase() === snap.currentUser.email.toLowerCase())
      );
      if (!canSyncNow || !firebaseUser || !snap.currentUser) return;
      if (!hasPendingAccountSync(snap.currentUser) && !hasPendingProfileSync(snap.currentUser)) {
        return;
      }
      void syncAccountAndLeaderboardToCloud(firebaseUser, snap.currentUser, {
        words: snap.words,
        savedFiles: snap.savedFiles,
        selectedVoice: snap.selectedVoice,
        dailyProgress: snap.dailyProgress,
      })
        .then((res) => {
          if (res.synced && snap.currentUser) {
            const syncTs = res.lastSyncAtMs ?? Date.now();
            setPendingAccountSync(snap.currentUser, false);
            setPendingProfileSync(snap.currentUser, false);
            setCloudSyncError(null);
            setLastCloudSyncAtMs(syncTs);
            void refreshSubscribersCount();
          }
        })
        .catch((err) => {
          setCloudSyncError(
            formatFirestoreErrorForUi(err, 'فشلت مزامنة التغييرات بعد عودة الاتصال.')
          );
        });
    };

    window.addEventListener('online', handleBackOnline);
    return () => window.removeEventListener('online', handleBackOnline);
  }, [firebaseUser, refreshSubscribersCount]);

  // Theme class toggle + persistence
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(AUTO_COLOR_STORAGE_KEY, String(autoColorCards));
    } catch {
      // ignore
    }
  }, [autoColorCards]);

  useEffect(() => {
    try {
      localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(reminderSettings));
    } catch {
      // ignore
    }
  }, [reminderSettings]);

  useEffect(() => {
    try {
      localStorage.setItem(GUEST_PROFILE_STORAGE_KEY, JSON.stringify(guestProfile));
    } catch {
      // ignore
    }
  }, [guestProfile]);

  const studyStats = useMemo(
    () => computeStudyLevelStats(words, dailyProgress),
    [words, dailyProgress]
  );

  // Keep saved accounts registry updated with latest words count, XP & level
  useEffect(() => {
    if (!currentUser) return;
    const providerHint =
      isCloudSynced && firebaseUser?.providerData?.some((p) => p.providerId === 'google.com')
        ? 'google'
        : undefined;
    setSavedAccounts(
      upsertSavedAccountRegistry(currentUser, {
        ...(providerHint ? { provider: providerHint } : {}),
        xp: studyStats.xp,
        wordsCount: words.length,
        levelNumber: studyStats.levelNumber,
        touchTimestamp: false,
      })
    );
  }, [currentUser, words.length, studyStats.xp, studyStats.levelNumber, isCloudSynced, firebaseUser]);

  const displayName = currentUser?.username || guestProfile.username;
  const displayAvatar = currentUser?.avatarDataUrl || guestProfile.avatarDataUrl;

  const fireStudyReminder = useCallback(
    async (isTest = false) => {
      const dueCount = words.filter((w) => w.status === 'learning').length;
      const title = isTest
        ? 'معاينة تنبيه المراجعة اليومي — English Card'
        : 'حان وقت ممارسة كلماتك اليومية!';
      const body =
        words.length > 0
          ? `لديك ${dueCount > 0 ? dueCount : words.length} كلمة جاهزة للمراجعة بالبطاقات الآن لتقوية ذاكرتك.`
          : 'افتح قسم القاموس أو إضافة الكلمات لبدء رحلة التعلم اليومية.';

      setActiveReminderAlert({ title, body });

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        const notificationOptions: NotificationOptions = {
          body,
          icon: appIconUrl,
          badge: appIconUrl,
          tag: 'english-card-study-reminder',
        };
        try {
          if ('serviceWorker' in navigator) {
            const registration = await navigator.serviceWorker.ready;
            await registration.showNotification(title, {
              ...notificationOptions,
              data: { url: window.location.origin },
            });
            return;
          }
        } catch {
          // fallback to standard Notification API below
        }
        try {
          new Notification(title, notificationOptions);
        } catch {
          // fallback banner is already displayed
        }
      }
    },
    [words]
  );

  // Daily study multi-time reminder scheduler (runs every 20 seconds when enabled)
  useEffect(() => {
    if (!reminderSettings.enabled) return;

    const scheduledTimes =
      Array.isArray(reminderSettings.times) && reminderSettings.times.length > 0
        ? reminderSettings.times
        : [reminderSettings.time];

    const checkSchedule = () => {
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      const todayStr = `${yyyy}-${mm}-${dd}`;
      const hh = String(now.getHours()).padStart(2, '0');
      const min = String(now.getMinutes()).padStart(2, '0');
      const currentTime = `${hh}:${min}`;

      const existingKeys = new Set(reminderSettings.lastFiredKeys ?? []);
      // Legacy single-slot migration compatibility
      if (reminderSettings.lastFiredDate === todayStr && !reminderSettings.lastFiredKeys?.length) {
        existingKeys.add(`${todayStr}@${reminderSettings.time}`);
      }

      const dueSlots = scheduledTimes.filter((slot) => {
        const slotKey = `${todayStr}@${slot}`;
        return currentTime >= slot && !existingKeys.has(slotKey);
      });

      if (dueSlots.length > 0) {
        void fireStudyReminder(false);
        const addedKeys = dueSlots.map((slot) => `${todayStr}@${slot}`);
        const mergedKeys = Array.from(new Set([...existingKeys, ...addedKeys])).slice(-40);
        setReminderSettings((prev) => ({
          ...prev,
          lastFiredDate: todayStr,
          lastFiredKeys: mergedKeys,
        }));
      }
    };

    checkSchedule();
    const intervalId = window.setInterval(checkSchedule, 20000);
    return () => window.clearInterval(intervalId);
  }, [
    reminderSettings.enabled,
    reminderSettings.time,
    reminderSettings.times,
    reminderSettings.lastFiredDate,
    reminderSettings.lastFiredKeys,
    fireStudyReminder,
  ]);

  async function handleSaveProfile(patch: { username: string; avatarDataUrl?: string }) {
    const cleanName = patch.username.trim();
    if (cleanName.length < 2) {
      throw new Error('يجب أن يكون الاسم الظاهر حرفين على الأقل.');
    }

    if (currentUser) {
      let updatedUser: UserAccount = {
        ...currentUser,
        username: cleanName,
        avatarDataUrl: patch.avatarDataUrl,
      };

      if (authToken) {
        const res = await fetch('/api/user/profile', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            Authorization: `Bearer ${authToken}`,
          },
          credentials: 'include',
          body: JSON.stringify({
            username: cleanName,
            avatarDataUrl: patch.avatarDataUrl,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          user?: UserAccount;
          token?: string;
          error?: string;
        };
        if (!res.ok || !data.user) {
          throw new Error(data.error || 'تعذر حفظ تعديلات الملف الشخصي.');
        }
        updatedUser = data.user;
        if (data.token) {
          setAuthToken(data.token);
        }
        setPendingProfileSync(updatedUser, false);
      } else {
        const oldKey = getEmailStorageKey(currentUser);
        const newKey = getEmailStorageKey(updatedUser);
        if (oldKey && newKey && oldKey !== newKey) {
          saveEmailLocalData(updatedUser, {
            words,
            savedFiles,
            selectedVoice,
            dailyProgress,
          });
        }
        setPendingProfileSync(updatedUser, true);
      }

      saveActiveAccountToStorage(updatedUser);
      setCurrentUser(updatedUser);
      if (isCloudSynced && firebaseUser) {
        await syncAccountAndLeaderboardToCloud(firebaseUser, updatedUser, {
          words,
          savedFiles,
          selectedVoice,
          dailyProgress,
        }).then((res) => {
          if (res.synced) {
            setPendingProfileSync(updatedUser, false);
            void refreshSubscribersCount();
          }
        });
      }
      return;
    }

    setGuestProfile({
      username: cleanName,
      avatarDataUrl: patch.avatarDataUrl,
    });
  }

  const existingWordsLower = useMemo(
    () => new Set(words.map((w) => w.word.trim().toLowerCase())),
    [words]
  );

  const decks = useMemo(() => {
    const set = new Set<string>();
    for (const w of words) {
      if (w.deck.trim()) set.add(w.deck.trim());
    }
    return Array.from(set);
  }, [words]);

  function handleRecordSavedFile(record: Omit<SavedSourceFile, 'id' | 'createdAt'>) {
    const now = Date.now();
    const created: SavedSourceFile = {
      ...record,
      id: `file-${now}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: now,
    };
    setSavedFiles((prev) => [created, ...prev].slice(0, 100));
  }

  function handleDeleteSavedFile(id: string) {
    setSavedFiles((prev) => prev.filter((f) => f.id !== id));
  }

  function handleSaveExtractedWords(candidates: ExtractedWordCandidate[], deckName: string): number {
    const now = Date.now();
    const prevLower = new Set(words.map((w) => w.word.trim().toLowerCase()));
    const nextNew: VocabWord[] = [];

    candidates.forEach((c, idx) => {
      const lower = c.word.trim().toLowerCase();
      if (!lower || prevLower.has(lower)) return;
      prevLower.add(lower);
      nextNew.push({
        ...c,
        id: `w-${now}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        deck: deckName,
        status: 'learning',
        reviewCount: 0,
        correctCount: 0,
        createdAt: now + idx,
      });
    });

    if (nextNew.length > 0) {
      setWords((prev) => [...nextNew, ...prev]);
      void publishSharedWords(nextNew, false);
    }

    setSharedFlashcardWords(null);
    setCustomFlashcardIds(null);
    setFlashcardDeckFilter(deckName);
    return nextNew.length;
  }

  function handleSaveSharedToPersonal(items: SharedVocabWord[]): number {
    const now = Date.now();
    const prevLower = new Set(words.map((w) => w.word.trim().toLowerCase()));
    const nextNew: VocabWord[] = [];

    items.forEach((c, idx) => {
      const lower = c.word.trim().toLowerCase();
      if (!lower || prevLower.has(lower)) return;
      prevLower.add(lower);
      nextNew.push({
        word: c.word,
        arabicMeaning: c.arabicMeaning,
        partOfSpeech: c.partOfSpeech,
        phonetic: c.phonetic,
        exampleEn: c.exampleEn,
        exampleAr: c.exampleAr,
        level: c.level,
        id: `w-${now}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        deck: 'كلمات المستخدمين المحفوظة',
        status: 'learning',
        reviewCount: 0,
        correctCount: 0,
        createdAt: now + idx,
      });
    });

    if (nextNew.length > 0) {
      setWords((prev) => [...nextNew, ...prev]);
    }
    return nextNew.length;
  }

  function handleAddManualWord(
    newItem: Omit<VocabWord, 'id' | 'reviewCount' | 'correctCount' | 'createdAt'>
  ) {
    const now = Date.now();
    const created: VocabWord = {
      ...newItem,
      id: `manual-${now}-${Math.random().toString(36).slice(2, 6)}`,
      reviewCount: 0,
      correctCount: 0,
      createdAt: now,
    };
    setWords((prev) => [created, ...prev]);
    void publishSharedWords([created], true).then((saved) => {
      const enriched = saved[0];
      if (!enriched) return;
      setWords((prev) =>
        prev.map((w) =>
          w.id === created.id
            ? {
                ...w,
                level: enriched.level,
                phonetic: w.phonetic || enriched.phonetic,
                exampleEn: w.exampleEn || enriched.exampleEn,
                exampleAr: w.exampleAr || enriched.exampleAr,
              }
            : w
        )
      );
    });
  }

  function handleUpdateWord(id: string, patch: Partial<VocabWord>) {
    setWords((prev) => prev.map((w) => (w.id === id ? { ...w, ...patch } : w)));
    setSharedFlashcardWords((prev) =>
      prev ? prev.map((w) => (w.id === id ? { ...w, ...patch } : w)) : null
    );
  }

  function handleDeleteWord(id: string) {
    setWords((prev) => prev.filter((w) => w.id !== id));
  }

  function handleRateWord(id: string, outcome: 'repeat' | 'review' | 'mastered') {
    const now = Date.now();
    setWords((prev) =>
      prev.map((w) => {
        if (w.id !== id) return w;
        return {
          ...w,
          status: outcome === 'mastered' ? 'mastered' : 'learning',
          needsRepetition: outcome === 'mastered' ? false : w.needsRepetition,
          reviewCount: w.reviewCount + 1,
          correctCount: outcome === 'repeat' ? w.correctCount : w.correctCount + 1,
          lastReviewedAt: now,
        };
      })
    );
  }

  function handleCompleteDailyChallenge(dateKey: string) {
    setDailyProgress((prev) => {
      if (prev.completedDates.includes(dateKey)) {
        return { ...prev, totalCompleted: prev.totalCompleted + 1 };
      }
      const nextDates = [...prev.completedDates, dateKey].sort();
      let streak = 1;
      const cursor = new Date(`${dateKey}T00:00:00Z`);
      while (true) {
        cursor.setUTCDate(cursor.getUTCDate() - 1);
        const prevStr = cursor.toISOString().slice(0, 10);
        if (nextDates.includes(prevStr)) {
          streak += 1;
        } else {
          break;
        }
      }
      return {
        completedDates: nextDates,
        streak,
        totalCompleted: prev.totalCompleted + 1,
      };
    });
  }

  function handleAuthSuccess(params: {
    user: UserAccount;
    token: string;
    data: SyncedUserData;
    subscribersCount?: number;
    mergeGuestWords?: boolean;
    skipCloudSignOut?: boolean;
  }) {
    // Preserve any latest edits for the previous account before switching
    if (
      currentUser &&
      (currentUser.id !== params.user.id ||
        (currentUser.email &&
          params.user.email &&
          currentUser.email.toLowerCase() !== params.user.email.toLowerCase()))
    ) {
      saveEmailLocalData(currentUser, {
        words,
        savedFiles,
        selectedVoice,
        dailyProgress,
      });
    }

    // Isolate Firebase Google session if logging into a different email account
    if (
      !params.skipCloudSignOut &&
      firebaseUser &&
      firebaseUser.email &&
      params.user.email &&
      firebaseUser.email.toLowerCase() !== params.user.email.toLowerCase()
    ) {
      void signOutCloud();
      setFirebaseUser(null);
      lastHandledCloudUidRef.current = null;
    }

    if (params.user.email) {
      try {
        localStorage.setItem(LAST_LOGIN_EMAIL_KEY, params.user.email.toLowerCase());
      } catch {
        // ignore
      }
    }

    const serverData: SyncedUserData = {
      words: Array.isArray(params.data.words) ? params.data.words : [],
      savedFiles: Array.isArray(params.data.savedFiles) ? params.data.savedFiles : [],
      selectedVoice: params.data.selectedVoice || 'Kore',
      dailyProgress: params.data.dailyProgress ?? {
        completedDates: [],
        streak: 0,
        totalCompleted: 0,
      },
    };
    const localEmailBackup = loadEmailLocalData(params.user);
    const serverHasData =
      serverData.words.length > 0 || (serverData.savedFiles?.length ?? 0) > 0;
    const localHasData =
      Boolean(localEmailBackup) &&
      (localEmailBackup!.words.length > 0 || (localEmailBackup!.savedFiles?.length ?? 0) > 0);
    const useBackup = localHasData && (!serverHasData || hasPendingAccountSync(params.user));
    let resolvedData = useBackup ? localEmailBackup! : serverData;
    let shouldPushSync = useBackup;

    if (params.mergeGuestWords && (words.length > 0 || savedFiles.length > 0)) {
      const seenWords = new Set(resolvedData.words.map((w) => w.word.trim().toLowerCase()));
      const extraWords = words.filter((w) => {
        const key = w.word.trim().toLowerCase();
        if (!key || seenWords.has(key)) return false;
        seenWords.add(key);
        return true;
      });
      const seenFiles = new Set((resolvedData.savedFiles ?? []).map((f) => f.id));
      const extraFiles = savedFiles.filter((f) => !seenFiles.has(f.id));
      if (extraWords.length > 0 || extraFiles.length > 0) {
        resolvedData = {
          ...resolvedData,
          words: [...extraWords, ...resolvedData.words],
          savedFiles: [...extraFiles, ...(resolvedData.savedFiles ?? [])],
        };
        shouldPushSync = true;
      }
    }

    skipNextSyncRef.current = !shouldPushSync;
    setPendingAccountSync(params.user, shouldPushSync);
    setPendingProfileSync(params.user, false);
    saveActiveAccountToStorage(params.user);
    saveEmailLocalData(params.user, resolvedData);

    const nextStats = computeStudyLevelStats(resolvedData.words, resolvedData.dailyProgress);
    setSavedAccounts(
      upsertSavedAccountRegistry(params.user, {
        provider: 'email',
        xp: nextStats.xp,
        wordsCount: resolvedData.words.length,
        levelNumber: nextStats.levelNumber,
        touchTimestamp: true,
      })
    );

    setCurrentUser(params.user);
    setAuthToken(params.token || null);
    setWords(resolvedData.words);
    setSavedFiles(resolvedData.savedFiles ?? []);
    setSelectedVoice(resolvedData.selectedVoice || 'Kore');
    setDailyProgress(resolvedData.dailyProgress);
    setCustomFlashcardIds(null);
    setLastCloudSyncAtMs(null);
    fetchSharedWords();
    void refreshSubscribersCount();

    const activeFb = auth.currentUser;
    if (
      params.user.email &&
      activeFb &&
      activeFb.emailVerified &&
      activeFb.email?.toLowerCase() === params.user.email.toLowerCase()
    ) {
      void fetchCloudUserProfileByEmail(params.user.email, activeFb)
        .then((cloudRec) => {
          if (!cloudRec) return;
          setLastCloudSyncAtMs(cloudRec.lastSyncAtMs);
          setCloudSyncError(null);
          if (cloudRec.data.words.length > resolvedData.words.length) {
            const seen = new Set(cloudRec.data.words.map((w) => w.word.trim().toLowerCase()));
            const localExtra = resolvedData.words.filter(
              (w) => !seen.has(w.word.trim().toLowerCase())
            );
            const mergedData: SyncedUserData = {
              ...cloudRec.data,
              words: [...localExtra, ...cloudRec.data.words],
            };
            saveEmailLocalData(params.user, mergedData);
            setWords(mergedData.words);
            setSavedFiles(mergedData.savedFiles ?? []);
            setSelectedVoice(mergedData.selectedVoice || 'Kore');
            setDailyProgress(mergedData.dailyProgress);
          }
        })
        .catch((err) => {
          setCloudSyncError(
            formatFirestoreErrorForUi(err, 'تعذر التحقق من سجل البريد الإلكتروني في Firestore.')
          );
        });
    }
  }

  async function handleEmailAuthWithCloud(params: {
    mode: 'login' | 'register';
    email: string;
    password: string;
    mergeGuestWords: boolean;
    importCurrentWords: boolean;
    guestData: SyncedUserData;
  }): Promise<{
    closeModal: boolean;
    needsEmailVerification?: boolean;
    verificationEmailSent?: boolean;
    cloudError?: string;
    operationNotAllowed?: boolean;
  }> {
    const cleanEmail = params.email.trim().toLowerCase();
    const endpoint = params.mode === 'register' ? '/api/auth/register' : '/api/auth/login';
    const bodyPayload =
      params.mode === 'register'
        ? {
            email: cleanEmail,
            password: params.password,
            initialData: params.importCurrentWords ? params.guestData : undefined,
          }
        : {
            email: cleanEmail,
            password: params.password,
          };

    isHandlingGoogleInteractiveRef.current = true;
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify(bodyPayload),
      });

      const data = (await response.json().catch(() => ({}))) as {
        user?: UserAccount;
        token?: string;
        data?: SyncedUserData;
        subscribersCount?: number;
        error?: string;
      };

      // If logging in and Express doesn't have this account (e.g., created in Firebase on another device),
      // try Firebase Auth directly before returning an auth error.
      if (!response.ok || !data.user || !data.token || !data.data) {
        if (params.mode === 'login' && (response.status === 401 || response.status === 404)) {
          const fbFallback = await linkOrSignInWithEmailCloud({
            email: cleanEmail,
            password: params.password,
            mode: 'login',
            createIfMissingOnLogin: false,
          });
          if (fbFallback.user) {
            setFirebaseUser(fbFallback.user);
            if (fbFallback.user.emailVerified) {
              lastHandledCloudUidRef.current = fbFallback.user.uid;
              await applyFirebaseCloudUser(fbFallback.user, params.mergeGuestWords, {
                throwOnError: true,
              });
              return { closeModal: true };
            }
            const fbAccount = firebaseUserToAccount(fbFallback.user);
            const fallbackData = loadEmailLocalData(fbAccount) ?? {
              words: [],
              savedFiles: [],
              selectedVoice: 'Kore' as VoiceName,
              dailyProgress: { completedDates: [], streak: 0, totalCompleted: 0 },
            };
            handleAuthSuccess({
              user: fbAccount,
              token: '',
              data: fallbackData,
              mergeGuestWords: params.mergeGuestWords,
              skipCloudSignOut: true,
            });
            const resend = await resendVerificationEmailCloud(fbFallback.user);
            setCloudSyncError(null);
            return {
              closeModal: false,
              needsEmailVerification: true,
              verificationEmailSent: resend.sent,
            };
          }
        }
        throw new Error(data.error || 'تعذر إتمام العملية.');
      }

      // Now link/sign into Firebase Auth so EVERY account registered in the app gets a real cloud identity
      const fbLink = await linkOrSignInWithEmailCloud({
        email: cleanEmail,
        password: params.password,
        mode: params.mode,
        displayName: data.user.username,
        createIfMissingOnLogin: true,
      });

      if (fbLink.user) {
        setFirebaseUser(fbLink.user);
        handleAuthSuccess({
          user: data.user,
          token: data.token,
          data: data.data,
          subscribersCount: data.subscribersCount,
          mergeGuestWords: params.mode === 'login' ? params.mergeGuestWords : false,
          skipCloudSignOut: true,
        });

        if (fbLink.user.emailVerified) {
          lastHandledCloudUidRef.current = fbLink.user.uid;
          await applyFirebaseCloudUser(fbLink.user, false, { throwOnError: true });
          return { closeModal: true };
        }

        setCloudSyncError(null);
        return {
          closeModal: false,
          needsEmailVerification: true,
          verificationEmailSent: fbLink.verificationEmailSent,
        };
      }

      // Firebase Email/Password returned an error (e.g., auth/operation-not-allowed or <6 chars password)
      handleAuthSuccess({
        user: data.user,
        token: data.token,
        data: data.data,
        subscribersCount: data.subscribersCount,
        mergeGuestWords: params.mode === 'login' ? params.mergeGuestWords : false,
        skipCloudSignOut: false,
      });
      if (fbLink.error) {
        setCloudSyncError(fbLink.error);
      }
      return {
        closeModal: false,
        cloudError: fbLink.error,
        operationNotAllowed: fbLink.operationNotAllowed,
      };
    } finally {
      isHandlingGoogleInteractiveRef.current = false;
    }
  }

  async function handleVerifyEmailAndSyncCloud(): Promise<{
    verified: boolean;
    synced: boolean;
    error?: string;
  }> {
    isHandlingGoogleInteractiveRef.current = true;
    try {
      const reloaded = await reloadVerifiedFirebaseUser();
      if (!reloaded) {
        return {
          verified: false,
          synced: false,
          error: 'لا توجد جلسة Firebase نشطة لهذا البريد. أعد تسجيل الدخول بالبريد وكلمة المرور.',
        };
      }
      setFirebaseUser(reloaded);
      if (!reloaded.emailVerified) {
        return {
          verified: false,
          synced: false,
          error:
            'لم يتم تأكيد رابط التفعيل في البريد بعد. افتح رسالتك واضغط على رابط التفعيل من Firebase ثم اضغط هذا الزر مجدداً.',
        };
      }
      lastHandledCloudUidRef.current = reloaded.uid;
      await applyFirebaseCloudUser(reloaded, false, { throwOnError: true });
      return { verified: true, synced: true };
    } catch (err) {
      const msg = formatFirestoreErrorForUi(err, 'تعذر التحقق من البريد والمزامنة مع السحابة.');
      setCloudSyncError(msg);
      return { verified: false, synced: false, error: msg };
    } finally {
      isHandlingGoogleInteractiveRef.current = false;
    }
  }

  async function handleResendVerificationEmail(): Promise<{ sent: boolean; error?: string }> {
    return resendVerificationEmailCloud(firebaseUser);
  }

  async function handleLinkCurrentEmailWithPassword(password: string): Promise<{
    synced: boolean;
    needsEmailVerification?: boolean;
    verificationEmailSent?: boolean;
    error?: string;
  }> {
    if (!currentUser?.email) {
      return { synced: false, error: 'الحساب الحالي لا يحتوي على بريد إلكتروني صالح.' };
    }
    isHandlingGoogleInteractiveRef.current = true;
    try {
      const res = await linkOrSignInWithEmailCloud({
        email: currentUser.email,
        password,
        mode: 'login',
        displayName: currentUser.username,
        createIfMissingOnLogin: true,
      });
      if (!res.user) {
        if (res.error) setCloudSyncError(res.error);
        return { synced: false, error: res.error };
      }
      setFirebaseUser(res.user);
      if (res.user.emailVerified) {
        lastHandledCloudUidRef.current = res.user.uid;
        await applyFirebaseCloudUser(res.user, false, { throwOnError: true });
        return { synced: true };
      }
      setCloudSyncError(null);
      return {
        synced: false,
        needsEmailVerification: true,
        verificationEmailSent: res.verificationEmailSent,
      };
    } catch (err) {
      const msg = formatFirestoreErrorForUi(err, 'تعذر ربط الحساب بسحابة Firebase.');
      setCloudSyncError(msg);
      return { synced: false, error: msg };
    } finally {
      isHandlingGoogleInteractiveRef.current = false;
    }
  }

  async function handleGoogleSignIn(mergeGuestWords: boolean, loginHint?: string) {
    isHandlingGoogleInteractiveRef.current = true;
    try {
      const fbUser = await signInWithGoogleCloud(loginHint);
      setFirebaseUser(fbUser);
      lastHandledCloudUidRef.current = fbUser.uid;
      await applyFirebaseCloudUser(fbUser, mergeGuestWords, { throwOnError: true });
    } finally {
      isHandlingGoogleInteractiveRef.current = false;
    }
  }

  async function handleManualCloudSyncNow(): Promise<{
    synced: boolean;
    offline?: boolean;
    error?: string;
    lastSyncAtMs?: number;
  }> {
    if (!isCloudSynced || !firebaseUser || !currentUser) {
      return {
        synced: false,
        error: 'يرجى تفعيل البريد الإلكتروني أو تسجيل الدخول عبر Google بنفس البريد لإتمام المزامنة مع Firestore.',
      };
    }
    try {
      const res = await syncAccountAndLeaderboardToCloud(firebaseUser, currentUser, {
        words,
        savedFiles,
        selectedVoice,
        dailyProgress,
      });
      if (res.synced) {
        const syncTs = res.lastSyncAtMs ?? Date.now();
        setPendingAccountSync(currentUser, false);
        setPendingProfileSync(currentUser, false);
        setCloudSyncError(null);
        setLastCloudSyncAtMs(syncTs);
        const activeProvider: 'google' | 'email' = firebaseUser.providerData?.some(
          (p) => p.providerId === 'google.com'
        )
          ? 'google'
          : 'email';
        setSavedAccounts(
          upsertSavedAccountRegistry(currentUser, {
            provider: activeProvider,
            xp: studyStats.xp,
            wordsCount: words.length,
            levelNumber: studyStats.levelNumber,
            touchTimestamp: false,
            lastSyncAtMs: syncTs,
            fromCloud: true,
          })
        );
        await refreshSubscribersCount();
      } else if (res.error) {
        setCloudSyncError(res.error);
      }
      return res;
    } catch (err) {
      const msg = formatFirestoreErrorForUi(err, 'فشلت مزامنة الحساب مع Firestore.');
      setCloudSyncError(msg);
      throw new Error(msg);
    }
  }

  async function handleSwitchAccount(target: SavedAccountRegistryItem) {
    if (currentUser) {
      saveEmailLocalData(currentUser, {
        words,
        savedFiles,
        selectedVoice,
        dailyProgress,
      });
      if (isCloudSynced && firebaseUser) {
        await syncAccountAndLeaderboardToCloud(firebaseUser, currentUser, {
          words,
          savedFiles,
          selectedVoice,
          dailyProgress,
        }).catch(() => undefined);
      }
    }

    let cloudRecord = null;
    const isVerifiedOwnerOfTarget = Boolean(
      firebaseUser &&
        firebaseUser.emailVerified &&
        target.email &&
        firebaseUser.email?.toLowerCase() === target.email.toLowerCase()
    );
    if (target.email && isVerifiedOwnerOfTarget) {
      try {
        cloudRecord = await fetchCloudUserProfileByEmail(target.email, firebaseUser);
        setCloudSyncError(null);
      } catch (err) {
        const msg = formatFirestoreErrorForUi(
          err,
          'تعذر استرجاع بيانات الحساب من Firestore.'
        );
        setCloudSyncError(msg);
        throw new Error(msg);
      }
    }

    const nextUser: UserAccount = cloudRecord?.user ?? {
      id: target.id,
      ...(target.email ? { email: target.email } : {}),
      username: target.username,
      ...(target.avatarDataUrl ? { avatarDataUrl: target.avatarDataUrl } : {}),
      createdAt: Date.now(),
    };

    const localData = loadEmailLocalData(nextUser);
    const resolvedData: SyncedUserData = cloudRecord
      ? localData && localData.words.length > cloudRecord.data.words.length
        ? localData
        : cloudRecord.data
      : localData ?? {
          words: [],
          savedFiles: [],
          selectedVoice: 'Kore' as VoiceName,
          dailyProgress: { completedDates: [], streak: 0, totalCompleted: 0 },
        };

    skipNextSyncRef.current = true;
    skipNextCloudSyncRef.current = true;
    saveActiveAccountToStorage(nextUser);
    saveEmailLocalData(nextUser, resolvedData);
    if (nextUser.email) {
      try {
        localStorage.setItem(LAST_LOGIN_EMAIL_KEY, nextUser.email.toLowerCase());
      } catch {
        // ignore
      }
    }

    const nextStats = computeStudyLevelStats(resolvedData.words, resolvedData.dailyProgress);
    setAuthToken(null);
    setCurrentUser(nextUser);
    setWords(resolvedData.words);
    setSavedFiles(resolvedData.savedFiles ?? []);
    setSelectedVoice(resolvedData.selectedVoice || 'Kore');
    setDailyProgress(resolvedData.dailyProgress);
    setCustomFlashcardIds(null);
    setLastCloudSyncAtMs(cloudRecord?.lastSyncAtMs ?? target.lastSyncAtMs ?? null);
    setSavedAccounts(
      upsertSavedAccountRegistry(nextUser, {
        provider: target.provider,
        xp: nextStats.xp,
        wordsCount: resolvedData.words.length,
        levelNumber: nextStats.levelNumber,
        touchTimestamp: true,
        ...(cloudRecord?.lastSyncAtMs ? { lastSyncAtMs: cloudRecord.lastSyncAtMs } : {}),
        ...(cloudRecord ? { fromCloud: true } : {}),
      })
    );

    if (target.provider === 'google') {
      const fbCurrent = auth.currentUser;
      if (
        fbCurrent &&
        fbCurrent.emailVerified &&
        target.email &&
        fbCurrent.email?.toLowerCase() === target.email.toLowerCase()
      ) {
        setFirebaseUser(fbCurrent);
        lastHandledCloudUidRef.current = fbCurrent.uid;
        await applyFirebaseCloudUser(fbCurrent, false, { throwOnError: true });
      } else {
        await handleGoogleSignIn(false, target.email);
      }
    } else if (
      firebaseUser &&
      (!target.email || firebaseUser.email?.toLowerCase() !== target.email.toLowerCase())
    ) {
      await signOutCloud();
      setFirebaseUser(null);
      lastHandledCloudUidRef.current = null;
    }
  }

  async function handleLogout() {
    if (currentUser) {
      saveEmailLocalData(currentUser, {
        words,
        savedFiles,
        selectedVoice,
        dailyProgress,
      });
    }
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'include',
      });
    } catch {
      // continue local state reset
    }
    await signOutCloud();
    lastHandledCloudUidRef.current = null;
    setFirebaseUser(null);
    // Clear ONLY active session pointer; keep each email's local & server data intact
    saveActiveAccountToStorage(null);
    setCurrentUser(null);
    setAuthToken(null);
    setWords(loadGuestWords());
    setSavedFiles(loadGuestSavedFiles());
    setSelectedVoice(loadGuestVoice());
    setDailyProgress(loadGuestDailyProgress());
    setCustomFlashcardIds(null);
    fetchSharedWords();
  }

  function handleExportBackupJson() {
    const todayStr = new Date().toISOString().slice(0, 10);
    const payload = {
      app: 'English Card',
      backupVersion: 1,
      exportedAt: new Date().toISOString(),
      account: currentUser
        ? {
            id: currentUser.id,
            email: currentUser.email ?? null,
            username: currentUser.username,
            avatarDataUrl: currentUser.avatarDataUrl,
            createdAt: currentUser.createdAt,
          }
        : {
            email: null,
            username: guestProfile.username,
            avatarDataUrl: guestProfile.avatarDataUrl,
          },
      xp: studyStats.xp,
      studyStats,
      words,
      savedFiles,
      selectedVoice,
      dailyProgress,
      preferences: {
        theme,
        autoColorCards,
        reminderSettings,
        guestProfile,
      },
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `english-card-backup-${todayStr}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleImportBackupJson(rawJson: string): Promise<{
    wordsCount: number;
    xp: number;
    syncedToEmail: string | null;
  }> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new Error('تعذر قراءة الملف: تأكد أنه ملف JSON صالح للنسخة الاحتياطية.');
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('تنسيق ملف النسخة الاحتياطية غير صالح.');
    }

    const record = parsed as Record<string, unknown>;
    if (!Array.isArray(record.words)) {
      throw new Error('ملف النسخة الاحتياطية لا يحتوي على قائمة الكلمات المحفوظة.');
    }

    const validPos = new Set(['noun', 'verb', 'adjective', 'adverb', 'phrase', 'other']);
    const validLevels = new Set(['beginner', 'intermediate', 'advanced']);
    const validVoices: VoiceName[] = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'];

    const restoredWords: VocabWord[] = [];
    const seenWords = new Set<string>();
    const now = Date.now();

    record.words.forEach((rawItem, idx) => {
      if (!rawItem || typeof rawItem !== 'object') return;
      const w = rawItem as Record<string, unknown>;
      const wordText = typeof w.word === 'string' ? w.word.trim() : '';
      const arabicMeaning = typeof w.arabicMeaning === 'string' ? w.arabicMeaning.trim() : '';
      if (!wordText || !arabicMeaning) return;
      const dedupeKey = wordText.toLowerCase();
      if (seenWords.has(dedupeKey)) return;
      seenWords.add(dedupeKey);

      const posRaw = typeof w.partOfSpeech === 'string' ? w.partOfSpeech : 'other';
      const levelRaw = typeof w.level === 'string' ? w.level : 'beginner';
      const statusRaw = w.status === 'mastered' ? 'mastered' : 'learning';

      restoredWords.push({
        id:
          typeof w.id === 'string' && w.id.trim()
            ? w.id.trim()
            : `restored-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        word: wordText,
        arabicMeaning,
        partOfSpeech: (validPos.has(posRaw) ? posRaw : 'other') as VocabWord['partOfSpeech'],
        phonetic: typeof w.phonetic === 'string' ? w.phonetic : '',
        ...(typeof w.phoneticUs === 'string' ? { phoneticUs: w.phoneticUs } : {}),
        ...(typeof w.phoneticUk === 'string' ? { phoneticUk: w.phoneticUk } : {}),
        ...(typeof w.spellingUk === 'string' ? { spellingUk: w.spellingUk } : {}),
        exampleEn: typeof w.exampleEn === 'string' ? w.exampleEn : '',
        exampleAr: typeof w.exampleAr === 'string' ? w.exampleAr : '',
        level: (validLevels.has(levelRaw) ? levelRaw : 'beginner') as VocabWord['level'],
        deck:
          typeof w.deck === 'string' && w.deck.trim() ? w.deck.trim() : 'مفرداتي المستعادة',
        status: statusRaw,
        reviewCount:
          typeof w.reviewCount === 'number' && Number.isFinite(w.reviewCount) && w.reviewCount >= 0
            ? Math.round(w.reviewCount)
            : 0,
        correctCount:
          typeof w.correctCount === 'number' &&
          Number.isFinite(w.correctCount) &&
          w.correctCount >= 0
            ? Math.round(w.correctCount)
            : 0,
        createdAt:
          typeof w.createdAt === 'number' && Number.isFinite(w.createdAt) ? w.createdAt : now,
        ...(typeof w.lastReviewedAt === 'number' && Number.isFinite(w.lastReviewedAt)
          ? { lastReviewedAt: w.lastReviewedAt }
          : {}),
        ...(typeof w.needsRepetition === 'boolean' ? { needsRepetition: w.needsRepetition } : {}),
        ...(typeof w.dictationMistakes === 'number' && Number.isFinite(w.dictationMistakes)
          ? { dictationMistakes: Math.max(0, Math.round(w.dictationMistakes)) }
          : {}),
        ...(w.usageContext && typeof w.usageContext === 'object'
          ? { usageContext: w.usageContext as VocabWord['usageContext'] }
          : {}),
      });
    });

    const restoredSavedFiles: SavedSourceFile[] = Array.isArray(record.savedFiles)
      ? record.savedFiles
          .filter((item): item is SavedSourceFile => Boolean(item && typeof item === 'object'))
          .map((f, idx) => ({
            id:
              typeof f.id === 'string' && f.id.trim()
                ? f.id.trim()
                : `file-restored-${now}-${idx}`,
            title: typeof f.title === 'string' && f.title.trim() ? f.title.trim() : 'ملف محفوظ',
            mode: f.mode === 'image' || f.mode === 'file' ? f.mode : 'text',
            ...(typeof f.fileSizeBytes === 'number' ? { fileSizeBytes: f.fileSizeBytes } : {}),
            sourceSummary: typeof f.sourceSummary === 'string' ? f.sourceSummary : '',
            ...(typeof f.preservedLayoutText === 'string'
              ? { preservedLayoutText: f.preservedLayoutText }
              : {}),
            wordsCount: typeof f.wordsCount === 'number' ? f.wordsCount : 0,
            createdAt: typeof f.createdAt === 'number' ? f.createdAt : now,
          }))
      : [];

    const rawVoice = record.selectedVoice;
    const restoredVoice: VoiceName =
      typeof rawVoice === 'string' && validVoices.includes(rawVoice as VoiceName)
        ? (rawVoice as VoiceName)
        : selectedVoice;

    const rawDaily =
      record.dailyProgress && typeof record.dailyProgress === 'object'
        ? (record.dailyProgress as Record<string, unknown>)
        : null;
    const restoredDailyProgress: DailyChallengeProgress = rawDaily
      ? {
          completedDates: Array.isArray(rawDaily.completedDates)
            ? rawDaily.completedDates.filter((d): d is string => typeof d === 'string')
            : [],
          streak:
            typeof rawDaily.streak === 'number' && Number.isFinite(rawDaily.streak)
              ? Math.max(0, Math.round(rawDaily.streak))
              : 0,
          totalCompleted:
            typeof rawDaily.totalCompleted === 'number' &&
            Number.isFinite(rawDaily.totalCompleted)
              ? Math.max(0, Math.round(rawDaily.totalCompleted))
              : 0,
        }
      : { completedDates: [], streak: 0, totalCompleted: 0 };

    const restoredData: SyncedUserData = {
      words: restoredWords,
      savedFiles: restoredSavedFiles,
      selectedVoice: restoredVoice,
      dailyProgress: restoredDailyProgress,
    };

    // Restore optional UI & reminder preferences
    const rawPrefs =
      record.preferences && typeof record.preferences === 'object'
        ? (record.preferences as Record<string, unknown>)
        : null;
    if (rawPrefs) {
      if (rawPrefs.theme === 'light' || rawPrefs.theme === 'dark') {
        setTheme(rawPrefs.theme);
        try {
          localStorage.setItem(THEME_STORAGE_KEY, rawPrefs.theme);
        } catch {
          // ignore
        }
      }
      if (typeof rawPrefs.autoColorCards === 'boolean') {
        setAutoColorCards(rawPrefs.autoColorCards);
        try {
          localStorage.setItem(AUTO_COLOR_STORAGE_KEY, String(rawPrefs.autoColorCards));
        } catch {
          // ignore
        }
      }
      if (rawPrefs.reminderSettings && typeof rawPrefs.reminderSettings === 'object') {
        const nextRem = rawPrefs.reminderSettings as ReminderSettings;
        if (typeof nextRem.enabled === 'boolean' && typeof nextRem.time === 'string') {
          setReminderSettings(nextRem);
          try {
            localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(nextRem));
          } catch {
            // ignore
          }
        }
      }
      if (rawPrefs.guestProfile && typeof rawPrefs.guestProfile === 'object') {
        const nextGuest = rawPrefs.guestProfile as GuestProfile;
        if (typeof nextGuest.username === 'string' && nextGuest.username.trim().length >= 2) {
          const cleanGuest: GuestProfile = {
            username: nextGuest.username.trim(),
            ...(typeof nextGuest.avatarDataUrl === 'string'
              ? { avatarDataUrl: nextGuest.avatarDataUrl }
              : {}),
          };
          setGuestProfile(cleanGuest);
          try {
            localStorage.setItem(GUEST_PROFILE_STORAGE_KEY, JSON.stringify(cleanGuest));
          } catch {
            // ignore
          }
        }
      }
    }

    const rawBackupAcc =
      record.account && typeof record.account === 'object'
        ? (record.account as Record<string, unknown>)
        : null;
    const backupEmail =
      rawBackupAcc && typeof rawBackupAcc.email === 'string' && rawBackupAcc.email.trim()
        ? rawBackupAcc.email.trim().toLowerCase()
        : null;
    const backupUsername =
      rawBackupAcc && typeof rawBackupAcc.username === 'string' && rawBackupAcc.username.trim().length >= 2
        ? rawBackupAcc.username.trim()
        : null;
    const backupAvatar =
      rawBackupAcc && typeof rawBackupAcc.avatarDataUrl === 'string'
        ? rawBackupAcc.avatarDataUrl
        : undefined;

    if (currentUser && authToken) {
      // Prevent debounced sync from firing redundantly while we immediately persist
      skipNextSyncRef.current = true;
    }

    // 1. Immediate Page State Restore
    setWords(restoredWords);
    setSavedFiles(restoredSavedFiles);
    setSelectedVoice(restoredVoice);
    setDailyProgress(restoredDailyProgress);
    setCustomFlashcardIds(null);
    setSharedFlashcardWords(null);

    const restoredStats = computeStudyLevelStats(restoredWords, restoredDailyProgress);
    let syncedToEmail: string | null = null;

    // 2. Immediate App LocalStorage Restore
    if (!currentUser) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(restoredWords));
        localStorage.setItem(SAVED_FILES_STORAGE_KEY, JSON.stringify(restoredSavedFiles));
        localStorage.setItem(VOICE_STORAGE_KEY, restoredVoice);
        localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(restoredDailyProgress));
      } catch {
        // ignore storage quota errors
      }
      if (backupEmail) {
        const targetEmailAccount: UserAccount = {
          id: backupEmail,
          email: backupEmail,
          username: backupUsername || backupEmail.split('@')[0],
          ...(backupAvatar ? { avatarDataUrl: backupAvatar } : {}),
          createdAt: now,
        };
        saveEmailLocalData(targetEmailAccount, restoredData);
        setPendingAccountSync(targetEmailAccount, true);
      }
    } else {
      let targetUser: UserAccount = currentUser;
      if (backupUsername) {
        targetUser = {
          ...currentUser,
          username: backupUsername,
          ...(backupAvatar !== undefined ? { avatarDataUrl: backupAvatar } : {}),
        };
        setCurrentUser(targetUser);
      }
      saveActiveAccountToStorage(targetUser);
      saveEmailLocalData(targetUser, restoredData);
      setPendingAccountSync(targetUser, true);

      if (backupEmail && backupEmail !== (currentUser.email || '').toLowerCase()) {
        const backupAccount: UserAccount = {
          id: backupEmail,
          email: backupEmail,
          username: backupUsername || backupEmail.split('@')[0],
          ...(backupAvatar ? { avatarDataUrl: backupAvatar } : {}),
          createdAt: now,
        };
        saveEmailLocalData(backupAccount, restoredData);
        setPendingAccountSync(backupAccount, true);
      }

      // 3. Immediate Email / Cloud Sync
      if (firebaseUser) {
        skipNextCloudSyncRef.current = true;
        try {
          const cloudSyncRes = await syncAccountAndLeaderboardToCloud(
            firebaseUser,
            targetUser,
            restoredData
          );
          if (cloudSyncRes.synced) {
            setPendingAccountSync(targetUser, false);
            setPendingProfileSync(targetUser, false);
            syncedToEmail = targetUser.email || targetUser.username;
          }
        } catch {
          // Offline fallback already saved locally with pending sync flag
        }
      }

      if (authToken) {
        try {
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            Authorization: `Bearer ${authToken}`,
          };

          const dataRes = await fetch('/api/user/data', {
            method: 'PUT',
            headers,
            credentials: 'include',
            body: JSON.stringify(restoredData),
          });

          if (dataRes.ok) {
            setPendingAccountSync(targetUser, false);
            syncedToEmail = targetUser.email || targetUser.username;
            fetchSharedWords();
          }

          if (backupUsername) {
            const profileRes = await fetch('/api/user/profile', {
              method: 'PUT',
              headers,
              credentials: 'include',
              body: JSON.stringify({
                username: targetUser.username,
                avatarDataUrl: targetUser.avatarDataUrl,
              }),
            });
            if (profileRes.ok) {
              const profilePayload = (await profileRes.json().catch(() => ({}))) as {
                user?: UserAccount;
                token?: string;
              };
              if (profilePayload.user) {
                saveActiveAccountToStorage(profilePayload.user);
                setCurrentUser(profilePayload.user);
              }
              if (profilePayload.token) {
                setAuthToken(profilePayload.token);
              }
              setPendingProfileSync(targetUser, false);
            }
          }
        } catch {
          // Offline fallback already saved locally with pending sync flag
        }
      }
    }

    return {
      wordsCount: restoredWords.length,
      xp: restoredStats.xp,
      syncedToEmail,
    };
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        totalWords={words.length}
        sharedWordsCount={sharedWords.length}
        currentUser={currentUser}
        displayName={displayName}
        displayAvatar={displayAvatar}
        studyStats={studyStats}
        onOpenAccountModal={() => setIsAccountModalOpen(true)}
        onOpenSettings={() => setIsSettingsModalOpen(true)}
      />

      {cloudSyncError && (
        <div
          role="alert"
          className="border-b border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/60 px-4 py-2.5 sm:px-6"
        >
          <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3">
            <div className="flex items-start gap-2 text-xs text-rose-800 dark:text-rose-200 font-medium">
              <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{cloudSyncError}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void refreshSubscribersCount()}
                className="rounded-md border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/40 cursor-pointer"
              >
                إعادة المحاولة
              </button>
              <button
                type="button"
                onClick={() => setCloudSyncError(null)}
                aria-label="إغلاق رسالة الخطأ"
                className="rounded-md p-1 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {activeReminderAlert && (
        <div
          role="status"
          className="border-b border-blue-200 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/60 px-4 py-3 sm:px-6"
        >
          <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Bell className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs sm:text-sm font-bold text-blue-950 dark:text-blue-100">
                  {activeReminderAlert.title}
                </p>
                <p className="text-xs text-blue-800 dark:text-blue-300 mt-0.5">
                  {activeReminderAlert.body}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveReminderAlert(null);
                  setActiveTab('flashcards');
                }}
                className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
              >
                ابدأ مراجعة البطاقات
              </button>
              <button
                type="button"
                onClick={() => setActiveReminderAlert(null)}
                aria-label="إغلاق التنبيه"
                className="rounded-lg p-1.5 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="flex-1">
        {activeTab === 'extract' && (
          <ExtractorView
            existingWordsLower={existingWordsLower}
            existingDecks={decks}
            selectedVoice={selectedVoice}
            subscribersCount={subscribersCount}
            autoColorCards={autoColorCards}
            onSaveWords={handleSaveExtractedWords}
            onRecordSavedFile={handleRecordSavedFile}
            onGoToFlashcards={() => {
              setSharedFlashcardWords(null);
              setCustomFlashcardIds(null);
              setActiveTab('flashcards');
            }}
            onGoToList={() => setActiveTab('list')}
          />
        )}

        {activeTab === 'dictionary' && (
          <DictionaryTranslatorView
            existingWordsLower={existingWordsLower}
            selectedVoice={selectedVoice}
            autoColorCards={autoColorCards}
            onSaveWords={handleSaveExtractedWords}
            onGoToFlashcards={() => {
              setSharedFlashcardWords(null);
              setCustomFlashcardIds(null);
              setActiveTab('flashcards');
            }}
          />
        )}

        {activeTab === 'list' && (
          <WordListView
            words={words}
            decks={decks}
            selectedVoice={selectedVoice}
            autoColorCards={autoColorCards}
            onUpdateWord={handleUpdateWord}
            onDeleteWord={handleDeleteWord}
            onAddManualWord={handleAddManualWord}
            onPracticeDeck={(deck, selectedIds) => {
              setSharedFlashcardWords(null);
              if (selectedIds && selectedIds.length > 0) {
                setCustomFlashcardIds(selectedIds);
                setFlashcardDeckFilter('all');
              } else {
                setCustomFlashcardIds(null);
                setFlashcardDeckFilter(deck);
              }
              setActiveTab('flashcards');
            }}
            onGoToExtract={() => setActiveTab('extract')}
          />
        )}

        {activeTab === 'shared' && (
          <SharedWordsView
            sharedWords={sharedWords}
            isLoading={isLoadingSharedWords}
            isReclassifying={isReclassifyingShared}
            existingWordsLower={existingWordsLower}
            selectedVoice={selectedVoice}
            autoColorCards={autoColorCards}
            onRefresh={fetchSharedWords}
            onReclassifyLevels={handleReclassifySharedWords}
            onSaveToPersonalList={handleSaveSharedToPersonal}
            onStudyAsFlashcards={(studyItems) => {
              setCustomFlashcardIds(null);
              setSharedFlashcardWords(studyItems);
              setActiveTab('flashcards');
            }}
            onGoToExtract={() => setActiveTab('extract')}
          />
        )}

        {activeTab === 'flashcards' && (
          <FlashcardsView
            words={words}
            decks={decks}
            initialDeckFilter={flashcardDeckFilter}
            customWordIds={customFlashcardIds}
            onClearCustomWordIds={() => setCustomFlashcardIds(null)}
            overrideWords={sharedFlashcardWords}
            overrideLabel="كلمات المستخدمين المحفوظة"
            onExitOverride={() => setSharedFlashcardWords(null)}
            selectedVoice={selectedVoice}
            autoColorCards={autoColorCards}
            onChangeVoice={setSelectedVoice}
            onRateWord={handleRateWord}
            onUpdateWord={handleUpdateWord}
            onGoToExtract={() => setActiveTab('extract')}
            onGoToQuiz={() => {
              setPracticeSubTab('quiz');
              setActiveTab('practice');
            }}
          />
        )}

        {activeTab === 'practice' && (
          <PracticeHubView
            subTab={practiceSubTab}
            onChangeSubTab={setPracticeSubTab}
            words={words}
            existingWordsLower={existingWordsLower}
            selectedVoice={selectedVoice}
            dailyProgress={dailyProgress}
            onCompleteDaily={handleCompleteDailyChallenge}
            onSaveNewWords={handleSaveExtractedWords}
            onRateWord={handleRateWord}
            onUpdateWord={handleUpdateWord}
            onGoToExtract={() => setActiveTab('extract')}
            chatMessages={chatMessages}
            onChangeChatMessages={setChatMessages}
            chatMode={chatMode}
            onChangeChatMode={setChatMode}
          />
        )}

        {activeTab === 'leaderboard' && (
          <LeaderboardView
            currentUser={currentUser}
            displayName={displayName}
            displayAvatar={displayAvatar}
            studyStats={studyStats}
            isCloudSynced={isCloudSynced}
            unreadPeerUids={unreadPeerUids}
            onCloudEntriesCountChange={(count) => {
              setSubscribersCount((prev) => {
                const next = prev !== null ? Math.max(prev, count) : count;
                try {
                  localStorage.setItem('mufradat_subscribers_count_v1', String(next));
                } catch {
                  // ignore
                }
                return next;
              });
            }}
            onStartDirectChat={(peer) => {
              setSelectedChatPeer({ ...peer });
              setIsCommunityDrawerOpen(true);
            }}
            onOpenAccountModal={() => setIsAccountModalOpen(true)}
            onOpenSettings={() => setIsSettingsModalOpen(true)}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-colors">
        <div className="mx-auto flex max-w-[1200px] flex-col sm:flex-row items-center justify-between gap-2 px-4 py-4 sm:px-6 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
              <img
                src={appIconUrl}
                alt="English Card"
                referrerPolicy="no-referrer"
                className="h-5 w-5 rounded-md object-cover"
              />
              <span>
                <span dir="ltr" className="font-en">English Card</span> — منصة تعلم اللغة الإنجليزية
              </span>
            </span>
            {subscribersCount !== null && (
              <span className="tabular-nums text-slate-600 dark:text-slate-400">
                · المشتركون: <strong className="text-slate-900 dark:text-white">{subscribersCount}</strong>
              </span>
            )}
          </div>
          <span className="font-semibold text-slate-700 dark:text-slate-300">
            تصميم: المهندس علي درويش
          </span>
        </div>
      </footer>

      {/* User-to-User Chat & Voice Drawer (AI Tutor stays strictly inside Practice Hub) */}
      {isCommunityDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 dark:bg-slate-950/70 backdrop-blur-[1px]"
          onClick={() => setIsCommunityDrawerOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="تواصل المستخدمين بالصوت والدردشة"
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-4xl flex-col bg-white dark:bg-slate-900 shadow-2xl border-s border-slate-200 dark:border-slate-800"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4 py-3.5">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  المراسلة الشخصية وغرف التواصل — صوت وكتابة
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  تواصل شخصياً (1 إلى 1) أو في غرف مباشرة صوتياً ونصياً مع المتعلمين الآخرين
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCommunityDrawerOpen(false)}
                aria-label="إغلاق نافذة التواصل"
                className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 flex flex-col">
              <DirectMessagingView
                compact
                currentUser={currentUser}
                firebaseUser={firebaseUser}
                authToken={authToken}
                isCloudSynced={isCloudSynced}
                displayName={displayName}
                displayAvatar={displayAvatar}
                initialPeer={selectedChatPeer}
                initialRoomId={initialCommunityRoomId}
                onGoogleSignIn={() => handleGoogleSignIn(true).then(() => undefined)}
                onOpenAccountModal={() => {
                  setIsCommunityDrawerOpen(false);
                  setIsAccountModalOpen(true);
                }}
              />
            </div>
          </div>
        </div>
      )}

      <AccountModal
        isOpen={isAccountModalOpen}
        onClose={() => setIsAccountModalOpen(false)}
        currentUser={currentUser}
        displayName={displayName}
        displayAvatar={displayAvatar}
        studyStats={studyStats}
        currentGuestData={{
          words,
          savedFiles,
          selectedVoice,
          dailyProgress,
        }}
        subscribersCount={subscribersCount}
        savedAccounts={savedAccounts}
        onAuthSuccess={handleAuthSuccess}
        onEmailAuth={handleEmailAuthWithCloud}
        onVerifyEmailAndSync={handleVerifyEmailAndSyncCloud}
        onResendVerificationEmail={handleResendVerificationEmail}
        onLinkAccountWithPassword={handleLinkCurrentEmailWithPassword}
        onSendCloudPasswordReset={sendPasswordResetEmailCloud}
        onGoogleSignIn={handleGoogleSignIn}
        onSwitchAccount={handleSwitchAccount}
        onManualCloudSyncNow={handleManualCloudSyncNow}
        isCloudSynced={isCloudSynced}
        isPendingEmailVerification={isPendingEmailVerification}
        cloudSyncError={cloudSyncError}
        lastCloudSyncAtMs={lastCloudSyncAtMs}
        onLogout={handleLogout}
        onDeleteSavedFile={handleDeleteSavedFile}
        onOpenSettings={() => setIsSettingsModalOpen(true)}
      />

      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        currentUser={currentUser}
        displayName={displayName}
        displayAvatar={displayAvatar}
        studyStats={studyStats}
        wordsCount={words.length}
        theme={theme}
        onChangeTheme={setTheme}
        autoColorCards={autoColorCards}
        onChangeAutoColorCards={setAutoColorCards}
        reminderSettings={reminderSettings}
        onChangeReminderSettings={setReminderSettings}
        onTestReminder={() => fireStudyReminder(true)}
        onSaveProfile={handleSaveProfile}
        onExportBackup={handleExportBackupJson}
        onImportBackup={handleImportBackupJson}
        onOpenAccountModal={() => setIsAccountModalOpen(true)}
        onOpenCommunityChat={() => setIsCommunityDrawerOpen(true)}
        onOpenLeaderboard={() => setActiveTab('leaderboard')}
      />
      <OfflineIndicator />
    </div>
  );
}
