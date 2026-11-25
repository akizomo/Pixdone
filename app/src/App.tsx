import {
  useState, useCallback, useEffect, useLayoutEffect, useRef, useMemo, useSyncExternalStore, Component,
  type ErrorInfo, type ReactNode,
} from 'react';
import { useLocation } from 'react-router-dom';
import { useNavigate } from './hooks/useNavigate';
import { settlePageTransition } from './services/pageTransition';
import { ThemeProvider, Button, Chip, IconButton, ModalDialog, ToastProvider, useToast, PopoverMenu, TextLink, PixelIcon, KeyHint, Coachmark } from './design-system';
import {
  ThemeSelector, ListModal, AuthModal, BottomNav,
} from './components';
import type { ListModalMode, MobileSubView } from './components';

/** Main screens on mobile + desktop. Sub-pages are URL-routed separately. */
type ActiveScreen = 'tasks' | 'focus';
import { ListsProvider, useListsData, useListsActions } from './features/ListsContext';
import { TasksScreen } from './screens/TasksScreen';
import { FocusScreenContainer } from './screens/FocusScreenContainer';
import { usePerfectTimingSetup, type PerfectTimingBridgeCallbacks } from './hooks/usePerfectTimingSetup';
import { useMidnightRefresh } from './hooks/useMidnightRefresh';
import { detectDefaultLang, t } from './lib/i18n';
import { getTodayYMD } from './lib/date';
import { playSound, getSoundEnabled } from './services/sound';
import { initSoundEngine } from './services/soundEngine';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { useThemeEntitlements } from './hooks/useThemeEntitlements';
import { useEffectProgress, bumpPending } from './hooks/useEffectProgress';
import { useActiveChallenges } from './hooks/useActiveChallenges';
import { ChallengeMenu } from './components/ChallengeMenu';
import { FIRST_CHALLENGE_EFFECT_KEY } from './services/firstChallenge';
import { runVanillaCompletionEffect } from './services/taskAnimations';
import { toEffectTier, trackTaskComplete, trackTaskAdd, trackListCreate, trackEffectTriggered, trackChallengeUnlocked, trackScreenView, trackPurchaseSuccess, trackUpsellView, pricingPath } from './services/analytics';
import { COMMON_EFFECTS, EFFECTS_REGISTRY, buildDrawPool, weightedRandomEffect } from './data/effectsRegistry';
import { resolveAnimationKey } from './data/effectEvolution';
import { getCompletionToastMessage, getUndoLabel } from './data/effectMessages';
import './styles/task-animations.css';
import './App.css';
import type { Task } from './types/task';
import { PricingPage } from './pages/PricingPage';
import { AccountPage } from './pages/AccountPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { CollectionPage } from './pages/CollectionPage';
import { LandingPage } from './pages/LandingPage';
import { NativeWelcomePage } from './pages/NativeWelcomePage';
import { auth } from './lib/firebase';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { isStoreBillingAvailable, loginStoreBilling, logoutStoreBilling, waitForServerPlus } from './lib/storeBilling';
import { EffectCapturePage } from './pages/EffectCapturePage';
import { ExtensionLinkPage } from './pages/ExtensionLinkPage';
import { ExtensionPrivacyPage } from './pages/ExtensionPrivacyPage';
import { useUserTheme } from './hooks/useUserTheme';
import { useGoBack } from './hooks/useGoBack';
import { openExternal } from './services/externalLink';
import { setAndroidRootBackHandler, setFocusLinkHandler } from './services/nativeShell';
import { useHasSeenTutorial } from './hooks/useHasSeenTutorial';
import { QuickExtensionBanner } from './components/QuickExtensionBanner';
import { IosLaunchAnnouncement } from './components/IosLaunchAnnouncement';
import { WorldLayer } from './components/WorldLayer';
import { AgentIcon } from './components/AgentIcon';
import { OnboardingTutorial } from './components/OnboardingTutorial';
import { MobileTaskSheet } from './components/MobileTaskSheet';
import type { MobileTaskSheetHandle } from './components/MobileTaskSheet';
import { SidePanel, type SidePanelView } from './components/SidePanel';
import { useTodayView } from './hooks/useTodayView';
import { usePlanView } from './hooks/usePlanView';
import { TodayView } from './components/TodayView';
import { RemindersImportSheet } from './components/RemindersImportSheet';
import { OnboardingTourChoices } from './components/OnboardingTourChoices';
import { isRemindersImportAvailable } from './services/reminders';
import type { RemindersImportSource } from './services/analytics';
import { PlanView } from './components/PlanView';
import { FocusWidget } from './components/FocusWidget';
import { FocusZenMode } from './components/FocusZenMode';
import { useFocusTimer } from './hooks/useFocusTimer';
import { setBgmOn, setBgmTrack, isBgmOn, getBgmTrack, stopBgm } from './services/bgm';
import { useFocusBgm } from './hooks/useFocusBgm';
import { useGlobalShortcuts } from './hooks/useGlobalShortcuts';
import type { BgmTrack } from './services/bgm';
import { useThemeStats } from './hooks/useThemeStats';
import { useActivityDays, calcAgentCount } from './hooks/useActivityDays';

/**
 * Desktop UI: at least one fine pointer (mouse/trackpad). No viewport width involved —
 * touch-only devices use phone chrome at any width. Keep in sync with pixel.css.
 */
const FINE_POINTER_MQ = '(any-pointer: fine)';

/** Defer React completion state until PerfectTiming card animations finish (avoids clobbering inline styles). */
const PERFECT_TIMING_STATE_DEFER_MS = 520;

function subscribeFinePointer(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const mq = window.matchMedia(FINE_POINTER_MQ);
  const schedule = () => onStoreChange();
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', schedule);
  } else {
    mq.addListener(schedule);
  }
  return () => {
    if (typeof mq.removeEventListener === 'function') {
      mq.removeEventListener('change', schedule);
    } else {
      mq.removeListener(schedule);
    }
  };
}

function getFinePointerSnapshot(): boolean {
  if (typeof window === 'undefined') return true;
  return window.matchMedia(FINE_POINTER_MQ).matches;
}

/** Smash List かどうか（id か、古いデータの名前で判定） */
function isSmashListLike(list: { id: string; name: string }): boolean {
  return list.id === 'smash-list' || list.name === '\u{1F4A5} Smash List';
}

function AppContent() {
  const { lists, currentList } = useListsData();
  const {
    setActiveList,
    addList, addTask, updateTask, deleteTask, moveTask, renameList, deleteList,
    completeTask, uncompleteTask,
    resetRepeatingTasks,
  } = useListsActions();

  const { user, loading: authLoading, logout } = useAuth();

  // Native: keep the launch splash up until Firebase Auth has resolved, so users
  // never see a blank WebView or a flash of the logged-out screen.
  useEffect(() => {
    if (!authLoading && Capacitor.isNativePlatform()) void SplashScreen.hide();
  }, [authLoading]);

  // Native: attach store purchases to this account (RevenueCat app_user_id = Firebase uid).
  useEffect(() => {
    if (authLoading || !isStoreBillingAvailable()) return;
    const sync = user ? loginStoreBilling(user.uid) : logoutStoreBilling();
    sync.catch((e) => console.warn('store billing session sync failed', e));
  }, [authLoading, user?.uid]);
  const { hasSeenTutorial, markTutorialSeen } = useHasSeenTutorial();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const isCollectionScreen = pathname === '/collection';

  const [lang, setLang] = useState<'en' | 'ja'>(() => detectDefaultLang());

  const changeLang = useCallback((l: 'en' | 'ja') => {
    setLang(l);
    try { localStorage.setItem('pixdone-lang', l); } catch { /* ignore */ }
  }, []);

  // Firebase sends auth emails (verification, password reset) in this language.
  useEffect(() => {
    auth.languageCode = lang;
  }, [lang]);

  // UI state
  const [signupOpen, setSignupOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'signup' | 'login'>('signup');
  const [plusIntroOpen, setPlusIntroOpen] = useState(false);
  /** Reminders import sheet (iOS app only). `source` feeds the reminders_import event. */
  const [remindersImport, setRemindersImport] = useState<{ open: boolean; source: RemindersImportSource }>({ open: false, source: 'menu' });
  const canImportReminders = isRemindersImportAvailable();
  const openRemindersImport = useCallback((source: RemindersImportSource) => {
    setRemindersImport({ open: true, source });
  }, []);
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  // userMenuRef removed — PopoverMenu handles outside-click internally
  const [focusZenOpen, setFocusZenOpen] = useState(false);
  // The mobile focus screen stays mounted once opened, so the timer keeps running (with a
  // MiniPlayer) while the user is on other screens. It is not mounted before the first visit.
  const [focusVisited, setFocusVisited] = useState(false);
  const [miniPlayerVisible, setMiniPlayerVisible] = useState(false);
  const [sidePanelOpen, setSidePanelOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 900 : true
  );

  // Desktop zen-mode timer state (independent of FocusScreenContainer)
  // Parity with FocusScreenContainer: play completion sound, then stop BGM.
  const desktopTimer = useFocusTimer(() => {
    playSound('focusPomodoroComplete');
    stopBgm();
  });
  const [desktopBgmOn, setDesktopBgmOn] = useState(() => isBgmOn());
  const [desktopBgmTrack, setDesktopBgmTrack] = useState<BgmTrack>(() => getBgmTrack());

  useFocusBgm({
    bgmOn: desktopBgmOn,
    bgmTrack: desktopBgmTrack,
    isPomodoroMode: true,
    timerState: desktopTimer.timerState,
    remaining: desktopTimer.remaining,
  });

  // List modal state (rendered in shell, triggered from TasksScreen via callback)
  const [listModal, setListModal] = useState<{ mode: ListModalMode; listId?: string } | null>(null);

  // Stripe purchase redirect banner
  const [purchaseBanner, setPurchaseBanner] = useState<'plus_success' | null>(null);

  /* ---- Screen navigation ---- */
  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('tasks');
  /** Desktop side-panel view: 'today' | 'plan' | 'smash' | listId */
  const [sideView, setSideView] = useState<SidePanelView>('today');
  /** Mobile sub-menu view: 'today' | 'plan' | 'lists' */
  const [mobileSubView, setMobileSubView] = useState<MobileSubView>('lists');
  useEffect(() => {
    trackScreenView({ screen_name: isCollectionScreen ? 'collection' : activeScreen });
  }, [activeScreen, isCollectionScreen]);
  const hasFinePointer = useSyncExternalStore(subscribeFinePointer, getFinePointerSnapshot, () => true);
  const isDesktop = hasFinePointer;
  /**
   * URL-routed pages that take over the screen with a back header (no app
   * header / BottomNav / side panel). Collection is one on mobile only; on
   * desktop it stays a main view next to the side panel.
   */
  const isSubPage =
    pathname === '/pricing' || pathname === '/account' || pathname === '/feedback' ||
    (!isDesktop && isCollectionScreen);
  const goBack = useGoBack();

  // The new route is in the DOM: let a pending push/pop view transition start animating.
  useLayoutEffect(() => { settlePageTransition(); }, [pathname, search]);

  /** Switch the main screen; leaves /collection if it is showing. */
  const showScreen = useCallback((screen: ActiveScreen) => {
    setActiveScreen(screen);
    if (pathnameRef.current === '/collection') navigate('/');
  }, [navigate]);

  /* ---- Android back on a top-level screen: return to the start tab (Lists) first ---- */
  useEffect(() => {
    if (isDesktop) return;
    setAndroidRootBackHandler(() => {
      if (activeScreen === 'tasks' && mobileSubView === 'lists') return false;
      setActiveScreen('tasks');
      setMobileSubView('lists');
      return true;
    });
    return () => setAndroidRootBackHandler(null);
  }, [isDesktop, activeScreen, mobileSubView]);

  /** Open the Effects / Themes collection (URL-routed so back navigation works). */
  const openCollection = useCallback((opts: { tab?: 'effects' | 'themes'; filter?: string; effect?: string } = {}) => {
    const params = new URLSearchParams();
    if (opts.tab) params.set('tab', opts.tab);
    if (opts.filter) params.set('filter', opts.filter);
    if (opts.effect) params.set('effect', opts.effect);
    const qs = params.toString();
    navigate(`/collection${qs ? `?${qs}` : ''}`, { replace: pathnameRef.current === '/collection' });
  }, [navigate]);

  /* ---- Sound state (vanilla parity: pixdone-sound-enabled, ComicEffectsManager when loaded) ---- */
  const [soundMuted, setSoundMuted] = useState(() => !getSoundEnabled());

  /* ---- Init sound engine (fallback when vanilla not loaded) ---- */
  useEffect(() => {
    initSoundEngine();
    setSoundMuted(!getSoundEnabled());
  }, []);

  const { showToast } = useToast();

  /* ---- Sync user plan to vanilla effect engine ---- */
  const { plan: userPlan, isPremium } = useThemeEntitlements();
  const { progress: effectProgressMap, ownedChallengeEffects, challengeProgressMap, optimisticIncrement, flushPending } = useEffectProgress();
  const activeChallenges = useActiveChallenges(challengeProgressMap, ownedChallengeEffects);
  useEffect(() => {
    const w = window as unknown as {
      taskAnimationEffects?: { comicEffects?: { setUserPlan: (plan: string) => void } };
    };
    w.taskAnimationEffects?.comicEffects?.setUserPlan(userPlan);
  }, [userPlan]);


  /* ---- Sync document language for font rules ([lang=\"ja\"] selectors) ---- */
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  /* ---- User menu click-outside: handled by PopoverMenu DS component ---- */

  /* ---- Close email auth modal when Firebase session is ready (login success / restored session) ---- */
  useEffect(() => {
    if (user) setSignupOpen(false);
  }, [user]);

  /* ---- Unauthenticated users cannot stay on Collection screen ---- */
  useEffect(() => {
    if (authLoading || user) return;
    if (isCollectionScreen) navigate('/', { replace: true });
  }, [authLoading, user, isCollectionScreen, navigate]);

  /* ---- Midnight refresh — also reset repeating tasks ---- */
  const midnightTick = useMidnightRefresh();
  useEffect(() => {
    if (midnightTick > 0) resetRepeatingTasks();
  }, [midnightTick, resetRepeatingTasks]);

  /* ---- Stripe purchase redirect + auth open ---- */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const purchase = params.get('purchase');
    const authOpen = params.get('auth');
    const url = new URL(window.location.href);
    url.searchParams.delete('purchase');
    url.searchParams.delete('auth');
    window.history.replaceState({}, '', url.toString());
    if (purchase === 'plus_success') {
      setPurchaseBanner('plus_success');
      // Stripe checkout 完了。Webhook の反映をサーバーで確認できた時点で purchase_success を送る
      void waitForServerPlus().then((status) => {
        if (status) trackPurchaseSuccess({ plan: status.billingCycle ?? 'monthly', is_trial: status.isTrialing });
      });
    }
    if (authOpen === '1') {
      setSignupOpen(true);
    } else if (authOpen === 'login') {
      // Continue URL of the verification email (see sendVerificationEmail).
      setAuthInitialMode('login');
      setSignupOpen(true);
    }
  }, []);

  /* ---- Legacy deep links: /?screen=collection&tab=…&effect=… → /collection?… ---- */
  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('screen') !== 'collection') return;
    const tab = params.get('tab');
    const effectKey = (params.get('effect') ?? params.get('effectKey') ?? params.get('fx'))?.trim();
    const next = new URLSearchParams();
    if (effectKey) { next.set('tab', 'effects'); next.set('effect', effectKey); }
    else if (tab === 'themes' || tab === 'effects') next.set('tab', tab);
    const qs = next.toString();
    navigate(`/collection${qs ? `?${qs}` : ''}`, { replace: true });
  }, [user, navigate]);

  useEffect(() => {
    if (plusIntroOpen) trackUpsellView({ source: 'plus_intro' });
  }, [plusIntroOpen]);

  useEffect(() => {
    if (purchaseBanner !== 'plus_success') return;
    playSound('taskComplete');
    const tid = window.setTimeout(() => setPurchaseBanner(null), 5000);
    return () => window.clearTimeout(tid);
  }, [purchaseBanner]);

  /* ---- Full-screen onboarding overlay (first login) ---- */
  // `showOnboarding` is a one-shot: once mounted for a first-time user, it stays
  // open until the user explicitly finishes it. We do NOT re-derive from
  // `hasSeenTutorial` — if we did, marking the flag mid-flow (e.g. on upgrade)
  // would unmount the overlay instantly.
  const [showOnboarding, setShowOnboarding] = useState(false);
  const onboardingResolvedRef = useRef(false);
  useEffect(() => {
    if (onboardingResolvedRef.current) return;
    if (!user) return;
    if (hasSeenTutorial === null) return; // still resolving from Firestore
    onboardingResolvedRef.current = true;
    if (hasSeenTutorial === false) setShowOnboarding(true);
  }, [user, hasSeenTutorial]);

  const handleOnboardingDone = useCallback(() => {
    setShowOnboarding(false);
    setOnboardingTourActive(false);
    markTutorialSeen();
  }, [markTutorialSeen]);

  const [autoOpenAddTaskNonce, setAutoOpenAddTaskNonce] = useState(0);
  /** Carries an edit-task request from Today/Plan views to TasksScreen. */
  const [pendingEditRequest, setPendingEditRequest] = useState<{ taskId: string; nonce: number } | null>(null);

  const handleEditFromViews = useCallback((taskId: string) => {
    // Mobile: edit in a sheet over Today / Plan — the user stays where they are.
    if (!isDesktop) {
      mobileViewSheetRef.current?.openEdit(taskId);
      return;
    }
    // Desktop: jump to the task's list and open the inline editor there.
    const host = lists.find((l) => l.tasks.some((t) => t.id === taskId));
    if (!host) return;
    if (host.id !== currentList?.id) setActiveList(host.id);
    setSideView(host.id);
    setPendingEditRequest((prev) => ({ taskId, nonce: (prev?.nonce ?? 0) + 1 }));
  }, [lists, currentList?.id, isDesktop, setActiveList]);
  /** Task awaiting delete confirmation from the Today / Plan edit sheet. */
  const [viewDeleteConfirm, setViewDeleteConfirm] = useState<string | null>(null);
  const allTasks = useMemo(() => lists.flatMap((l) => l.tasks), [lists]);
  const [onboardingTourActive, setOnboardingTourActive] = useState(false);
  /** Mobile task sheet for Today / Plan: FAB add (to My tasks) and in-place edit. */
  const mobileViewSheetRef = useRef<MobileTaskSheetHandle>(null);
  /**
   * Hidden input used to pre-open the mobile keyboard in the user-gesture
   * chain. iOS Safari only opens the keyboard when `focus()` is called
   * synchronously from a user event. Async focus after the sheet mounts is
   * ignored. We focus this input in the tap handler so the keyboard stays
   * open when focus transfers to the real title field on mount.
   */
  const keyboardWarmupRef = useRef<HTMLInputElement>(null);
  const warmupKeyboard = useCallback(() => {
    keyboardWarmupRef.current?.focus({ preventScroll: true });
  }, []);

  // Lock body scroll + block keyboard scroll keys while the tour is live so
  // only the spotlit Add button / FAB is interactive.
  useEffect(() => {
    if (!onboardingTourActive) return;
    const prevOverflow = document.body.style.overflow;
    const prevTouch = document.body.style.touchAction;
    document.body.style.overflow = 'hidden';
    document.body.style.touchAction = 'none';
    const blockKey = (e: KeyboardEvent) => {
      const scrollKeys = new Set([
        'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
        'PageUp', 'PageDown', 'Home', 'End', ' ',
      ]);
      if (scrollKeys.has(e.key)) e.preventDefault();
    };
    window.addEventListener('keydown', blockKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.touchAction = prevTouch;
      window.removeEventListener('keydown', blockKey);
    };
  }, [onboardingTourActive]);

  const handleEnterFirstTask = useCallback(() => {
    // Onboarding Step 5 ("tour"): route the user to My tasks (the default
    // list in TasksScreen) so the real Add button / FAB becomes the tap
    // target underneath the agent + speech bubble. No dummy button is
    // rendered by the tutorial itself. Mark the tutorial as seen here too
    // — the user has watched the whole story arc; even if they close the
    // tab mid-tour it must never replay.
    const inboxId =
      lists.find((l) => l.kind === 'inbox')?.id ??
      lists.find((l) => l.id !== 'smash-list' && l.name !== '\u{1F4A5} Smash List')?.id ??
      lists[0]?.id ??
      '';
    if (!inboxId) return;
    setActiveList(inboxId);
    showScreen('tasks');
    setSideView(inboxId);           // desktop side panel → My Tasks list
    setMobileSubView('lists');      // mobile sub-tab → Lists so TasksScreen renders
    setOnboardingTourActive(true);
    markTutorialSeen();
  }, [lists, setActiveList, markTutorialSeen, showScreen]);

  const handleAddTaskToDefault = useCallback((fields: Partial<Task> & { title: string }) => {
    // Today / Plan quick-add: always targets the Inbox ("My Tasks").
    const targetList =
      lists.find((l) => l.kind === 'inbox') ??
      lists.find((l) => l.id !== 'smash-list' && l.name !== '\u{1F4A5} Smash List') ??
      lists[0];
    if (!targetList) return;
    addTask(targetList.id, fields);
    playSound('taskAdd');
    trackTaskAdd({
      list_type: targetList.id === 'smash-list' ? 'smash' : 'custom',
      is_repeat: !!fields.repeat,
    });
  }, [lists, addTask]);

  // Onboarding epilogue: once the first real task is saved, point at the Smash
  // List tab. `smashHintBaseline` is the task count when the tour handed off.
  const [smashHintBaseline, setSmashHintBaseline] = useState<number | null>(null);
  const [smashHintAnchor, setSmashHintAnchor] = useState<HTMLElement | null>(null);

  // Closes the onboarding tour the moment the user presses the real Add
  // button on the Today/Plan view during Step 5. No-op outside the tour.
  const handleTourAddButtonClick = useCallback(() => {
    if (!onboardingTourActive) return;
    setOnboardingTourActive(false);
    setShowOnboarding(false);
    markTutorialSeen();
    setSmashHintBaseline(lists.reduce((n, l) => n + (l.id === 'smash-list' ? 0 : l.tasks.length), 0));
  }, [onboardingTourActive, markTutorialSeen, lists]);

  useEffect(() => {
    if (smashHintBaseline === null) return;
    const taskCount = lists.reduce((n, l) => n + (l.id === 'smash-list' ? 0 : l.tasks.length), 0);
    if (taskCount <= smashHintBaseline) return;
    setSmashHintBaseline(null);
    const anchor = isDesktop
      ? document.querySelector<HTMLElement>('.pd-sidebar__item[data-view="smash"]')
      : document.getElementById('pd-list-tab-smash');
    anchor?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    setSmashHintAnchor(anchor);
  }, [lists, smashHintBaseline, isDesktop]);

  const isFocusScreen = activeScreen === 'focus';
  if (isFocusScreen && !isDesktop && !focusVisited) setFocusVisited(true);

  // Side panel counts
  const todayTasks = useTodayView(lists);
  const planSections = usePlanView(lists);
  const planTotalCount = planSections.today.length + planSections.tomorrow.length + planSections.upcoming.length + planSections.someday.length;

  const { visualTheme, changeTheme, colorMode } = useUserTheme();

  // World Growth System
  const { stats: themeStats, incrementCompleted: incrementThemeCompleted } = useThemeStats(visualTheme);
  const { activityLevel, recordToday } = useActivityDays();
  const worldAgentCount = calcAgentCount(themeStats.level, activityLevel);

  /* ---- World Growth: record today's activity ---- */
  useEffect(() => {
    recordToday();
  }, [recordToday]);

  /* ---- Active effects (localStorage, multi-select) ---- */
  const normalizeActiveEffects = useCallback((keys: string[]): string[] => {
    const allowed = new Set(EFFECTS_REGISTRY.map((e) => e.key));
    const cleaned = (Array.isArray(keys) ? keys : [])
      .filter((k): k is string => typeof k === 'string')
      .filter((k) => allowed.has(k));
    return cleaned.length > 0 ? cleaned : COMMON_EFFECTS.map((e) => e.key);
  }, []);

  const [activeEffects, setActiveEffectsState] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem('pd-active-effects');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return normalizeActiveEffects(parsed as string[]);
      }
    } catch { /* ignore */ }
    // Default: all COMMON effects
    return COMMON_EFFECTS.map((e) => e.key);
  });
  const setActiveEffects = useCallback((keys: string[]) => {
    const next = normalizeActiveEffects(keys);
    setActiveEffectsState(next);
    localStorage.setItem('pd-active-effects', JSON.stringify(next));
  }, [normalizeActiveEffects]);

  // Cleanup in case the registry changed (e.g. effects hidden/removed)
  useEffect(() => {
    const next = normalizeActiveEffects(activeEffects);
    if (next.join('|') !== activeEffects.join('|')) {
      setActiveEffects(next);
    }
    // run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---- 所有エフェクトは新規獲得時に自動で active にする ----
   * 一度 active 化したキーは seen に記録し、ユーザーが手動で OFF にした後に
   * 再び強制 ON にならないようにする。
   */
  const autoActivatedOwnedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    try {
      const stored = localStorage.getItem('pd-auto-activated-owned');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) autoActivatedOwnedRef.current = new Set(parsed as string[]);
      }
    } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    if (!ownedChallengeEffects || ownedChallengeEffects.length === 0) return;
    const seen = autoActivatedOwnedRef.current;
    const allowed = new Set(EFFECTS_REGISTRY.map((e) => e.key));
    const toAdd = ownedChallengeEffects.filter((k) => allowed.has(k) && !seen.has(k));
    if (toAdd.length === 0) return;
    toAdd.forEach((k) => seen.add(k));
    try {
      localStorage.setItem('pd-auto-activated-owned', JSON.stringify(Array.from(seen)));
    } catch { /* ignore */ }
    const missing = toAdd.filter((k) => !activeEffects.includes(k));
    if (missing.length > 0) {
      setActiveEffects([...activeEffects, ...missing]);
    }
  }, [ownedChallengeEffects, activeEffects, setActiveEffects]);

  /* ---- Collection initial state comes from the /collection query string ---- */
  const collectionParams = isCollectionScreen ? new URLSearchParams(search) : null;
  const collectionEffectKey = collectionParams?.get('effect') || null;
  const collectionInitialTab: 'effects' | 'themes' =
    collectionParams?.get('tab') === 'themes' && !collectionEffectKey ? 'themes' : 'effects';
  const collectionInitialFilter = collectionParams?.get('filter') || undefined;

  /* ---- Sync active effects to vanilla effect engine ---- */
  useEffect(() => {
    const w = window as unknown as {
      taskAnimationEffects?: { comicEffects?: { setActiveEffects: (keys: string[]) => void } };
    };
    w.taskAnimationEffects?.comicEffects?.setActiveEffects(activeEffects);
  }, [activeEffects]);


  /* ---- Task completion → server notification ---- */
  //
  // DESIGN RULE: sendTaskComplete は全タスク完了時に無条件で呼ぶ。
  // チャレンジの有無・完了状態・期限に関係なく POST を送る。
  // サーバーが challenge progress と evolution progress を一括管理する。
  // クライアントはチャレンジ未完了時のみ楽観的 UI 更新を行う。
  // Smash List の完了も POST する（listType: 'smash'）。数えるかはサーバーが判断する
  // （今は数えない）ので、Smash List では楽観的更新と達成判定をしない。
  //
  // NG: if (!activeChallenge) return;  ← evolution progress が進まなくなる
  // NG: POST 送信をチャレンジ状態でゲーティング ← 新チャレンジ追加時にバグる
  //
  const countedTaskIds = useRef(new Set<string>());

  /**
   * チャレンジ達成のトースト。画面は止めない（達成の瞬間は、エフェクトそのものが報酬）。
   * 「確認」でコレクションの該当カードを開く。+の入口はそこにある（ユーザーが自分で開いた先）。
   */
  const showChallengeEarnedToast = useCallback((effectKey: string, effectName: string) => {
    showToast({
      message: lang === 'ja'
        ? `チャレンジ達成！「${effectName}」を獲得しました`
        : `Challenge complete! You earned "${effectName}"`,
      action: {
        label: lang === 'ja' ? '確認' : 'VIEW',
        onClick: () => {
          openCollection({ tab: 'effects', effect: effectKey });
        },
      },
      duration: 8000,
    });
  }, [showToast, lang, openCollection]);

  /**
   * 最初のチャレンジを獲得するタスクのトーストを、消えるアニメが終わるまで遅らせる。
   * runCompleteShort がエフェクトを出す前にセットし、onDone で出す。
   */
  const deferredEarnedToastRef = useRef<string | null>(null);

  const sendTaskComplete = useCallback((taskId: string) => {
    if (countedTaskIds.current.has(taskId)) return;
    countedTaskIds.current.add(taskId);

    const ownerList = lists.find((l) => l.tasks.some((t) => t.id === taskId));
    const isSmash = ownerList ? isSmashListLike(ownerList) : false;

    // 1. Always notify server (challenge + evolution progress)
    bumpPending(isSmash ? 'smash' : 'custom');
    void flushPending();

    // Smash List doesn't count toward challenges — no optimistic bump / unlock toast.
    if (isSmash) return;

    // 2. Optimistic UI + completion detection for ALL active incomplete challenges.
    //    Multi-challenge support: iterate the full array so every in-progress
    //    challenge updates its progress bar without a server round-trip.
    for (const challenge of activeChallenges) {
      if (challenge.isCompleted) continue;

      optimisticIncrement(challenge.effect.key, challenge.threshold);

      if (challenge.progress + 1 >= challenge.threshold) {
        trackChallengeUnlocked({
          challenge_id: challenge.effect.key,
          effect_id: challenge.effect.key,
          tasks_completed: challenge.threshold,
        });
        // アニメ後に出すと決めてあるものは、runCompleteShort の onDone が出す
        if (deferredEarnedToastRef.current === challenge.effect.key) continue;
        showChallengeEarnedToast(challenge.effect.key, challenge.effect.name);
      }
    }
  }, [lists, activeChallenges, optimisticIncrement, flushPending, showChallengeEarnedToast]);

  /* ---- Dev / QA: ?effect=<key> forces that effect on every task completion ---- */
  const forcedEffectKey = useMemo(() => {
    const p = new URLSearchParams(window.location.search);
    const key = p.get('effect') ?? p.get('fx');
    if (!key) return null;
    // Only honour if the key exists in registry
    return EFFECTS_REGISTRY.some(e => e.key === key) ? key : null;
  }, []);

  /* ---- Task handlers ---- */
  const runCompleteShort = useCallback((taskId: string) => {
    const taskEl = document.querySelector(`[data-task-id="${taskId}"]`) as HTMLElement | null;

    const doComplete = () => {
      completeTask(taskId);
    };

    // Find the task to gather analytics metadata
    const task = currentList?.tasks.find((t) => t.id === taskId);
    const isSmashList = currentList?.id === 'smash-list';

    if (taskEl) {
      const pool = buildDrawPool(isPremium, visualTheme, activeEffects, ownedChallengeEffects);
      const selected = pool.length > 0 ? weightedRandomEffect(pool) : undefined;

      // Analytics: effect triggered
      if (selected) {
        trackEffectTriggered({
          effect_tier: toEffectTier(selected.rarity),
          effect_id: selected.key,
          theme_id: visualTheme,
        });
      }

      // この完了で最初のチャレンジを獲得するなら、報酬のエフェクトをそのタスクで見せる
      const earningFirstChallenge = !isSmashList
        ? activeChallenges.find(
            (c) =>
              c.effect.key === FIRST_CHALLENGE_EFFECT_KEY &&
              !c.isCompleted &&
              c.progress + 1 >= c.threshold,
          )
        : undefined;
      if (earningFirstChallenge) deferredEarnedToastRef.current = earningFirstChallenge.effect.key;

      const baseKey = forcedEffectKey ?? earningFirstChallenge?.effect.key ?? selected?.key;
      const equippedLvl = baseKey ? (effectProgressMap[baseKey]?.equippedLevel ?? 1) : 1;
      const finalKey = baseKey ? resolveAnimationKey(baseKey, equippedLvl) : undefined;
      runVanillaCompletionEffect(taskEl, () => {
        doComplete();
        if (earningFirstChallenge) {
          // 達成のトーストが「やった」を伝える。画面は止めない
          deferredEarnedToastRef.current = null;
          showChallengeEarnedToast(earningFirstChallenge.effect.key, earningFirstChallenge.effect.name);
          return;
        }
        showToast({
          message: getCompletionToastMessage(baseKey, lang),
          action: { label: getUndoLabel(lang), onClick: () => uncompleteTask(taskId) },
          duration: 5000,
        });
      }, finalKey);
    } else {
      doComplete();
      playSound('taskComplete');
      showToast({
        message: getCompletionToastMessage(undefined, lang),
        action: { label: getUndoLabel(lang), onClick: () => uncompleteTask(taskId) },
        duration: 5000,
      });
    }

    // Analytics: task complete
    trackTaskComplete({
      list_type: isSmashList ? 'smash' : 'custom',
      is_repeat: !!(task as Task | undefined)?.repeat,
      has_subtasks: !!((task as Task | undefined)?.subtasks?.length),
    });

    sendTaskComplete(taskId);

    // World Growth — increment theme-specific completion counter
    incrementThemeCompleted();
  }, [completeTask, uncompleteTask, isPremium, visualTheme, activeEffects, ownedChallengeEffects, sendTaskComplete, user, forcedEffectKey, showToast, lang, incrementThemeCompleted, currentList, effectProgressMap, activeChallenges, showChallengeEarnedToast]);

  const runCompleteFromPerfectTiming = useCallback((taskId: string) => {
    const task = lists.flatMap((l) => l.tasks).find((t) => String(t.id) === String(taskId));
    window.setTimeout(() => completeTask(taskId), PERFECT_TIMING_STATE_DEFER_MS);
    // Smash List は onSmashFromPt に分かれるので、ここは常に通常リスト
    trackTaskComplete({
      list_type: 'custom',
      is_repeat: !!task?.repeat,
      has_subtasks: !!task?.subtasks?.length,
    });
    sendTaskComplete(taskId);
  }, [lists, completeTask, sendTaskComplete]);

  const handleComplete = useCallback(
    (taskId: string) => {
      runCompleteShort(taskId);
    },
    [runCompleteShort],
  );

  const handleUncomplete = useCallback((taskId: string) => {
    uncompleteTask(taskId);
  }, [uncompleteTask]);

  const navigateToSmashList = useCallback(() => {
    playSound('buttonClick');
    showScreen('tasks');
    setActiveList('smash-list');
    // TasksScreen resets its own state (taskFormMode, mobileSheet) via useEffect on activeListId change
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        document.getElementById('pd-list-tab-smash')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    });
  }, [setActiveList, showScreen]);

  const navigateToFocus = useCallback(() => {
    playSound('buttonClick');
    showScreen('focus');
  }, [showScreen]);

  /* Live Activity tap (pixdone://focus) → Focus screen */
  useEffect(() => {
    setFocusLinkHandler(() => showScreen('focus'));
    return () => setFocusLinkHandler(null);
  }, [showScreen]);

  useGlobalShortcuts({
    enabled: isDesktop && !focusZenOpen && !isSubPage && !signupOpen && !listModal,
    onToday: () => {
      playSound('buttonClick');
      setSideView('today');
      showScreen('tasks');
    },
    onPlan: () => {
      playSound('buttonClick');
      setSideView('plan');
      showScreen('tasks');
    },
    onSmash: () => {
      playSound('buttonClick');
      setSideView('smash');
      setActiveList('smash-list');
      showScreen('tasks');
    },
    onFocusZen: () => {
      playSound('buttonClick');
      setFocusZenOpen(true);
    },
    onCollection: () => {
      if (!user) return;
      playSound('buttonClick');
      openCollection();
    },
    onAddTask: () => {
      playSound('taskAdd');
      setAutoOpenAddTaskNonce((n) => n + 1);
    },
  });

  const runSmashShort = useCallback((taskId: string) => {
    const taskEl = document.querySelector(`[data-task-id="${taskId}"]`) as HTMLElement | null;

    const doSmash = () => {
      completeTask(taskId);
    };

    if (taskEl) {
      const pool = buildDrawPool(isPremium, visualTheme, activeEffects, ownedChallengeEffects);
      const baseSmashKey = forcedEffectKey ?? (pool.length > 0 ? weightedRandomEffect(pool).key : undefined);
      const smashLvl = baseSmashKey ? (effectProgressMap[baseSmashKey]?.equippedLevel ?? 1) : 1;
      const selectedKey = baseSmashKey ? resolveAnimationKey(baseSmashKey, smashLvl) : undefined;
      runVanillaCompletionEffect(taskEl, () => {
        doSmash();
      }, selectedKey);
    } else {
      doSmash();
      playSound('taskComplete');
    }
    // Smash List tasks are local-only dummies — do NOT count toward challenge progress.
  }, [completeTask, isPremium, visualTheme, activeEffects, ownedChallengeEffects, forcedEffectKey]);

  const runSmashFromPerfectTiming = useCallback((taskId: string) => {
    window.setTimeout(() => {
      completeTask(taskId);
    }, PERFECT_TIMING_STATE_DEFER_MS);
  }, [completeTask]);

  const handleSmash = useCallback(
    (taskId: string) => {
      runSmashShort(taskId);
    },
    [runSmashShort],
  );

  const perfectTimingBridgeRef = useRef<PerfectTimingBridgeCallbacks | null>(null);
  perfectTimingBridgeRef.current = {
    onCompleteShort: runCompleteShort,
    onCompleteFromPt: runCompleteFromPerfectTiming,
    onUncomplete: handleUncomplete,
    onSmashShort: runSmashShort,
    onSmashFromPt: runSmashFromPerfectTiming,
  };
  usePerfectTimingSetup(lists, perfectTimingBridgeRef);


  /* ---- Sound toggle (vanilla: sync ComicEffectsManager.setSoundEnabled so effect sounds match) ---- */
  const toggleSound = (feedback = true) => {
    const next = !soundMuted;
    const w = window as unknown as {
      taskAnimationEffects?: { comicEffects?: { setSoundEnabled: (enabled: boolean) => void } };
    };
    if (w.taskAnimationEffects?.comicEffects?.setSoundEnabled) {
      w.taskAnimationEffects.comicEffects.setSoundEnabled(!next);
    } else {
      try { localStorage.setItem('pixdone-sound-enabled', next ? 'false' : 'true'); } catch { /* ignore */ }
    }
    setSoundMuted(next);
    if (!next && feedback) playSound('buttonClick');
  };

  /* ---- List modal handlers ---- */
  const handleListModalConfirm = useCallback((name?: string) => {
    if (!listModal) return;
    if (listModal.mode === 'add') {
      playSound('taskAdd');
      addList(name ?? 'New list');
      trackListCreate({ list_count: lists.length + 1 });
    } else if (listModal.mode === 'rename' && listModal.listId) {
      playSound('taskEdit');
      renameList(listModal.listId, name ?? '');
    } else if (listModal.mode === 'delete' && listModal.listId) {
      playSound('taskDelete');
      deleteList(listModal.listId, lists);
    }
    setListModal(null);
  }, [listModal, addList, renameList, deleteList, lists]);

  const anyShellModalOpen =
    signupOpen ||
    themeModalOpen ||
    listModal !== null ||
    focusZenOpen;


  /* ---- Render ---- */

  const goHome = () => {
    navigate('/');
    showScreen('tasks');
  };

  const openAuth = (mode: 'signup' | 'login') => {
    playSound('buttonClick');
    setAuthInitialMode(mode);
    setSignupOpen(true);
  };

  /* ---- Dev-only effect capture page for Playwright screenshots ---- */
  if (import.meta.env.DEV && pathname === '/__capture-effects') {
    return <EffectCapturePage />;
  }

  /* ---- PixDone Quick (Chrome extension) token hand-off page ---- */
  if (pathname === '/extension-link') {
    return <ExtensionLinkPage />;
  }

  /* ---- PixDone Quick public Privacy Policy — must be reachable without
   * auth so Chrome Web Store reviewers can crawl it. ---- */
  if (pathname === '/extension/privacy') {
    return <ExtensionPrivacyPage />;
  }

  /* ---- Native: the splash screen stays up until Firebase Auth resolves. Until then `user` is
   * still null, so render nothing rather than flashing the logged-out welcome page at a
   * signed-in user. (Web keeps rendering the landing page immediately — it is public content.) ---- */
  if (authLoading && !user && pathname === '/' && Capacitor.isNativePlatform()) {
    return null;
  }

  /* ---- Unauthenticated landing page — rendered standalone, full-width, no app chrome ---- */
  if (!user && pathname === '/') {
    return (
      <>
        {Capacitor.isNativePlatform() ? (
          <NativeWelcomePage
            lang={lang}
            onOpenLogin={() => openAuth('login')}
            onOpenSignup={() => openAuth('signup')}
          />
        ) : (
          <LandingPage
            lang={lang}
            onChangeLang={changeLang}
            onOpenLogin={() => openAuth('login')}
            onOpenSignup={() => openAuth('signup')}
          />
        )}
        <AuthModal
          open={signupOpen}
          onClose={() => setSignupOpen(false)}
          onLoginSuccess={() => setSignupOpen(false)}
          lang={lang}
          initialMode={authInitialMode}
          onSignupSuccess={() => setPlusIntroOpen(true)}
        />
      </>
    );
  }

  return (
    <>
      {/* Global header — full width, outside pd-app-body */}
      {(isDesktop || (!focusZenOpen && !isSubPage)) && (
      <header className="pd-header">
        <div className="pd-header__inner">
          <div className="pd-header__left">
            {isDesktop ? (
              <>
                <button
                  type="button"
                  className="pd-header__menu-btn"
                  aria-label={sidePanelOpen ? 'Close menu' : 'Open menu'}
                  onClick={() => { playSound('buttonClick'); setSidePanelOpen((v) => !v); }}
                >
                  <PixelIcon name="menu" size="20px" />
                </button>
                <h1
                  className="pd-app-title app__box-1"
                  onClick={goHome}
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => { if (e.key === 'Enter') goHome(); }}
                >PixDone</h1>
              </>
            ) : (
              user && (
                <ChallengeMenu
                  challenges={activeChallenges}
                  lang={lang}
                  onPreviewEffect={(effectKey) => {
                    openCollection({ tab: 'effects', effect: effectKey });
                  }}
                  isPremium={isPremium}
                  onViewPlus={() => navigate(pricingPath('challenge_menu'))}
                />
              )
            )}
          </div>

          {/* Center — mobile-only title of the current top-level tab (iOS nav bar style) */}
          {!isDesktop && !isSubPage && (
            <div className="pd-header__center">
              <h1 className="pd-header__title">
                {activeScreen === 'focus' ? t('focus', lang) : t(mobileSubView, lang)}
              </h1>
            </div>
          )}

          <div className="pd-header__right">
            {/* Desktop-only: Challenge button stays on the right */}
            {isDesktop && user && (
              <ChallengeMenu
                challenges={activeChallenges}
                lang={lang}
                onPreviewEffect={(effectKey) => {
                  openCollection({ tab: 'effects', effect: effectKey });
                }}
                isPremium={isPremium}
                onViewPlus={() => navigate(pricingPath('challenge_menu'))}
              />
            )}

            {/* Theme button */}
            <IconButton
              variant="ghost"
              size="md"
              aria-label={user ? (lang === 'ja' ? 'テーマを変更' : 'Change theme') : (lang === 'ja' ? 'サインアップしてテーマ変更' : 'Sign up to change theme')}
              title={user ? (lang === 'ja' ? 'テーマを変更' : 'Change theme') : (lang === 'ja' ? 'サインアップしてテーマ変更' : 'Sign up to change theme')}
              icon={<PixelIcon name="palette" />}

              onClick={() => {
                if (!user) {
                  setSignupOpen(true);
                } else {
                  setThemeModalOpen(true);
                }
              }}
            />

            {user ? (
              /* Logged-in: Agent avatar + dropdown */
              <div className="app__pos-1">
                <button
                  type="button"
                  aria-label={user.email ?? 'Account'}
                  title={user.email ?? 'Account'}
                  onClick={() => {
                    playSound('buttonClick');
                    // Mobile: the account hub is a page. Desktop keeps the popover.
                    if (isDesktop) setUserMenuOpen((v) => !v);
                    else navigate('/account');
                  }}
                  className="app__row-1"
                >
                  <AgentIcon themeKey={visualTheme} isPremium={isPremium} faceOnly className="pd-agent-icon--header" />
                </button>
                {userMenuOpen && (
                  <PopoverMenu
                    items={[
                      { id: 'collection', label: 'Effects / Themes', icon: 'auto_awesome', group: 'nav', trailing: <KeyHint>C</KeyHint> },
                      {
                        id: 'lang', label: lang === 'ja' ? '言語' : 'Language', icon: 'language', group: 'settings',
                        trailing: (
                          <div className="app__row-2" onClick={(e) => e.stopPropagation()}>
                            <Chip variant="ghost" size="sm" selected={lang === 'en'} onClick={() => changeLang('en')}>En</Chip>
                            <Chip variant="ghost" size="sm" selected={lang === 'ja'} onClick={() => changeLang('ja')}>Ja</Chip>
                          </div>
                        ),
                      },
                      { id: 'sound', label: soundMuted ? (lang === 'ja' ? 'サウンドオフ' : 'Sound off') : (lang === 'ja' ? 'サウンドオン' : 'Sound on'), icon: soundMuted ? 'volume_off' : 'volume_up', group: 'settings' },
                      // App Store 3.1.1: IAP 以外の寄付導線はネイティブアプリに出さない（Web のみ）
                      ...(Capacitor.isNativePlatform() ? [] : [{ id: 'support', label: 'Support PixDone', icon: 'favorite', group: 'feedback' }]),
                      { id: 'feedback', label: lang === 'ja' ? 'フィードバック' : 'Feedback', icon: 'chat_bubble_outline', group: 'feedback' },
                      { id: 'logout', label: lang === 'ja' ? 'ログアウト' : 'Log out', icon: 'logout', group: 'logout' },
                    ]}
                    onSelect={(id) => {
                      if (id === 'collection') { setUserMenuOpen(false); openCollection(); return; }
                      if (id === 'lang') return; // handled by trailing chips
                      if (id === 'sound') { toggleSound(); return; }
                      if (id === 'support') { playSound('buttonClick'); openExternal('https://buymeacoffee.com/akizomo'); return; }
                      if (id === 'feedback') { playSound('buttonClick'); setUserMenuOpen(false); navigate('/feedback'); return; }
                      if (id === 'logout') { setUserMenuOpen(false); playSound('taskComplete'); logout(); }
                    }}
                    onClose={() => { playSound('taskCancel'); setUserMenuOpen(false); }}
                    align="right"
                    className="pxd-user-menu"
                    footer={
                      <>
                        <div className="user-menu-footer">
                          <a href="/privacy.html" target="_blank" rel="noopener noreferrer">Privacy</a>
                          <span className="user-menu-footer__dot">·</span>
                          <a href="/terms.html" target="_blank" rel="noopener noreferrer">Terms</a>
                          <span className="user-menu-footer__dot">·</span>
                          <a href="/tokushoho.html" target="_blank" rel="noopener noreferrer">Commerce</a>
                        </div>
                        <div className="user-menu-footer">
                          <a href="https://akizony.com" target="_blank" rel="noopener noreferrer">Made by Akihiro Uezono</a>
                        </div>
                      </>
                    }
                  >
                    {/* Agent icon + Email + plan badge */}
                    <div className="user-menu-account">
                      <AgentIcon themeKey={visualTheme} isPremium={isPremium} size={40} faceOnly />
                      <div>
                        <div className="user-menu-account__email">
                          {user.email}
                        </div>
                        <div className="user-menu-account__plan-row">
                          <span className={`user-menu-account__badge${userPlan === 'plus' ? ' user-menu-account__badge--plus' : ''}`}>
                            {userPlan === 'plus' ? 'PIXDONE+' : 'FREE'}
                          </span>
                          <TextLink
                            size="sm"
                            onClick={() => { setUserMenuOpen(false); navigate(userPlan !== 'plus' ? pricingPath('account') : '/account'); }}
                          >
                            {userPlan !== 'plus'
                              ? (lang === 'ja' ? '変更' : 'Change')
                              : (lang === 'ja' ? '管理' : 'Manage')}
                          </TextLink>
                        </div>
                      </div>
                    </div>
                  </PopoverMenu>
                )}
              </div>
            ) : (
              /* Not logged-in: lang chips + sign up */
              <>
                <Chip variant="ghost" selected={lang === 'en'} onClick={() => { changeLang('en'); playSound('buttonClick'); }}>En</Chip>
                <Chip variant="ghost" selected={lang === 'ja'} onClick={() => { changeLang('ja'); playSound('buttonClick'); }}>Ja</Chip>
                <Button variant="primary" onClick={() => { playSound('buttonClick'); setSignupOpen(true); }}>{lang === 'ja' ? '新規登録' : 'Sign up'}</Button>
              </>
            )}
          </div>
        </div>
      </header>
      )}

      {/* Content area: SidePanel + Main */}
      <div className="pd-app-body" data-mini-player={miniPlayerVisible ? 'true' : undefined}>
      {/* Desktop side panel — always in DOM for transition */}
      {isDesktop && (
        <SidePanel
          lists={lists}
          activeView={sideView}
          open={sidePanelOpen && !isSubPage}
          onSelectView={(view) => {
            setSideView(view);
            if (view !== 'today' && view !== 'plan' && view !== 'smash') {
              setActiveList(view);
            } else if (view === 'smash') {
              setActiveList('smash-list');
            }
            showScreen('tasks');
          }}
          onAddList={() => { playSound('buttonClick'); warmupKeyboard(); setListModal({ mode: 'add' }); }}
          onClose={() => setSidePanelOpen(false)}
          lang={lang}
          todayCount={todayTasks.length}
          planCount={planTotalCount}
        />
      )}
      <main>
        {!isDesktop && focusVisited && (
          <FocusScreenContainer
            lang={lang}
            user={user}
            onComplete={handleComplete}
            onEdit={() => showScreen('tasks')}
            onNavigateToSmashList={navigateToSmashList}
            onNavigateToFocus={navigateToFocus}
            focusZenOpen={focusZenOpen}
            onFocusZenOpenChange={setFocusZenOpen}
            active={isFocusScreen && !isSubPage}
            showMiniPlayer={!isSubPage}
            bottomNavHidden={false}
            onMiniPlayerVisibleChange={setMiniPlayerVisible}
          />
        )}
        {pathname === '/pricing' ? (
          <PricingPage />
        ) : pathname === '/account' ? (
          <AccountPage
            lang={lang}
            onChangeLang={changeLang}
            soundOn={!soundMuted}
            onSoundChange={(on) => { if (on === soundMuted) toggleSound(false); }}
            onOpenCollection={() => openCollection()}
            themeKey={visualTheme}
          />
        ) : pathname === '/feedback' ? (
          <FeedbackPage />
        ) : isCollectionScreen ? (
          <CollectionPage
            key={search}
            onBack={isDesktop ? undefined : goBack}
            lang={lang}
            isPremium={isPremium}
            activeEffects={activeEffects}
            setActiveEffects={setActiveEffects}
            activeTheme={visualTheme}
            changeTheme={changeTheme}
            colorMode={colorMode}
            initialTab={collectionInitialTab}
            initialFilter={collectionInitialFilter as any}
            initialEffectKey={collectionEffectKey}
            ownedChallengeEffects={ownedChallengeEffects}
            challengeProgressMap={challengeProgressMap}
            effectProgressMap={effectProgressMap}
          />
        ) : isFocusScreen && !isDesktop ? (
          // Rendered by the persistent FocusScreenContainer above.
          null
        ) : (isDesktop && sideView === 'today') || (!isDesktop && activeScreen === 'tasks' && mobileSubView === 'today') ? (
          <TodayView
            lists={lists}
            lang={lang}
            onComplete={handleComplete}
            onEdit={handleEditFromViews}
            onAddTask={handleAddTaskToDefault}
            autoOpenAddTaskNonce={autoOpenAddTaskNonce}
            onAddButtonClick={handleTourAddButtonClick}
            isOnboardingTour={onboardingTourActive}
            onImportReminders={canImportReminders ? () => openRemindersImport('empty_state') : undefined}
          />
        ) : (isDesktop && sideView === 'plan') || (!isDesktop && activeScreen === 'tasks' && mobileSubView === 'plan') ? (
          <PlanView
            lists={lists}
            lang={lang}
            onComplete={handleComplete}
            onEdit={handleEditFromViews}
            onUpdateTask={updateTask}
            onAddTask={handleAddTaskToDefault}
            autoOpenAddTaskNonce={autoOpenAddTaskNonce}
            onAddButtonClick={handleTourAddButtonClick}
            isOnboardingTour={onboardingTourActive}
          />
        ) : (
          <TasksScreen
            onImportReminders={canImportReminders ? openRemindersImport : undefined}
            lang={lang}
            user={user}
            isDesktop={isDesktop}
            hasFinePointer={hasFinePointer}
            onComplete={handleComplete}
            onUncomplete={handleUncomplete}
            onSmash={handleSmash}
            onNavigateToSmashList={navigateToSmashList}
            onNavigateToFocus={navigateToFocus}
            onNavigateToCollection={() => { playSound('buttonClick'); openCollection({ tab: 'effects', filter: 'CHALLENGE' }); }}
            onDismissTutorial={(action: 'pricing' | 'later') => {
              if (action === 'pricing') navigate(pricingPath('onboarding'));
            }}
            onOpenListModal={(modal) => {
              // Add/rename dialogs autofocus the name field after mount; open the
              // iOS keyboard here, inside the tap, or it never appears.
              if (modal.mode !== 'delete') warmupKeyboard();
              setListModal(modal);
            }}
            anyShellModalOpen={anyShellModalOpen}
            autoOpenAddTaskNonce={autoOpenAddTaskNonce}
            isOnboardingTour={onboardingTourActive}
            onAddButtonClick={handleTourAddButtonClick}
            pendingEditRequest={pendingEditRequest}
            onConsumePendingEditRequest={() => setPendingEditRequest(null)}
            worldSlot={(() => {
              // Non-subscribers viewing the premium forestbit world see a static Lv1 scene.
              const gated = visualTheme === 'forestbit' && !isPremium;
              const params = new URLSearchParams(window.location.search);
              const lvParam = params.get('wlv');
              const agentParam = params.get('wagent');
              const level = lvParam !== null
                ? Math.max(0, Math.min(Number(lvParam), 4))
                : (gated ? 1 : themeStats.level);
              const agentCount = agentParam !== null
                ? Number(agentParam)
                : (gated ? 0 : worldAgentCount);
              return (
                <WorldLayer
                  themeKey={visualTheme}
                  level={level}
                  agentCount={agentCount}
                />
              );
            })()}
          />
        )}
      </main>

      {/* PixDone quick promo banner — desktop + Chrome only, one-time dismissible */}
      <QuickExtensionBanner isDesktop={isDesktop} />

      {/* iOS launch announcement — one-time for logged-in web users (not native, not Android) */}
      <IosLaunchAnnouncement lang={lang} ready={!!user && hasSeenTutorial === true && !showOnboarding} />

      {/* Focus widget — floating, desktop only, hidden during zen-mode */}
      {isDesktop && !focusZenOpen && !isSubPage && (
        <FocusWidget
          lang={lang}
          timerState={desktopTimer.timerState}
          remaining={desktopTimer.remaining}
          bgmOn={desktopBgmOn}
          bgmTrack={desktopBgmTrack}
          onStart={() => { playSound('buttonClick'); desktopTimer.start(); }}
          onPause={() => { playSound('buttonClick'); desktopTimer.pause(); stopBgm(); }}
          onResume={() => { playSound('buttonClick'); desktopTimer.resume(); }}
          onSkip={() => { desktopTimer.reset(25 * 60); stopBgm(); }}
          onBgmChange={({ bgmOn: nextOn, track: nextTrack }) => {
            setDesktopBgmOn(nextOn);
            setBgmOn(nextOn);
            setDesktopBgmTrack(nextTrack);
            setBgmTrack(nextTrack);
          }}
          onOpenZen={() => setFocusZenOpen(true)}
        />
      )}

      {/* Desktop zen-mode: direct overlay, no screen transition */}
      {isDesktop && focusZenOpen && (
        <FocusZenMode
          lang={lang}
          mode="pomodoro"
          timerState={desktopTimer.timerState}
          remaining={desktopTimer.remaining}
          totalSeconds={25 * 60}
          bgmOn={desktopBgmOn}
          bgmTrack={desktopBgmTrack}
          onBgmChange={({ bgmOn: nextOn, track: nextTrack }) => {
            setDesktopBgmOn(nextOn);
            setBgmOn(nextOn);
            setDesktopBgmTrack(nextTrack);
            setBgmTrack(nextTrack);
          }}
          onClose={() => { setFocusZenOpen(false); stopBgm(); }}
          onStart={() => { playSound('buttonClick'); desktopTimer.start(); }}
          onPause={() => { playSound('buttonClick'); desktopTimer.pause(); stopBgm(); }}
          onResume={() => { playSound('buttonClick'); desktopTimer.resume(); }}
          onSkipBreak={() => {}}
          onSkipFocus={() => { desktopTimer.reset(25 * 60); setFocusZenOpen(false); stopBgm(); }}
        />
      )}


      {/* List modal */}
      <ListModal
        open={listModal !== null}
        mode={listModal?.mode ?? 'add'}
        initialName={
          listModal?.mode === 'rename' && listModal.listId
            ? lists.find((l) => l.id === listModal.listId)?.name ?? ''
            : ''
        }
        lang={lang}
        onConfirm={handleListModalConfirm}
        onClose={() => { playSound('taskCancel'); setListModal(null); }}
      />


      {/* Theme modal */}
      <ModalDialog
        open={themeModalOpen}
        onClose={() => { playSound('taskCancel'); setThemeModalOpen(false); }}
        title="Theme"
        actions={undefined}
      >
        <ThemeSelector
          lang={lang}
          onClose={() => { setThemeModalOpen(false); }}
        />
      </ModalDialog>

      {/* Auth modal */}
      <AuthModal
        open={signupOpen}
        onClose={() => setSignupOpen(false)}
        onLoginSuccess={() => setSignupOpen(false)}
        lang={lang}
        initialMode={authInitialMode}
        onSignupSuccess={() => setPlusIntroOpen(true)}
      />

      {/* PixDone+ intro modal (post-signup) */}
      <ModalDialog
        open={plusIntroOpen}
        onClose={() => { playSound('taskCancel'); setPlusIntroOpen(false); }}
        closeOnOverlayClick
        aria-label="PixDone+"
        actions={
          <div className="app__row-3">
            <Button variant="secondary" size="sm" soundKey="taskCancel" onClick={() => setPlusIntroOpen(false)}>
              {lang === 'ja' ? 'あとで' : 'LATER'}
            </Button>
            <Button variant="primary" size="sm" onClick={() => { setPlusIntroOpen(false); navigate(pricingPath('plus_intro')); }}>
              {lang === 'ja' ? 'PixDone+ を見る' : 'VIEW PIXDONE+'}
            </Button>
          </div>
        }
      >
        <div className="app__box-2">
          <p className="app__text-1">
            PIXDONE+
          </p>
          <p className="app__text-2">
            {lang === 'ja'
              ? 'アップグレードするとできること：'
              : 'Unlock more with PixDone+:'}
          </p>
          <div className="app__col-1">
            {[
              { ja: '✦ リストが無制限に作れる', en: '✦ Unlimited task lists' },
              { ja: '✦ Synthwave テーマが使える', en: '✦ Synthwave theme' },
              { ja: '✦ レアエフェクトが発動する（Rainbow Smash / Freeze）', en: '✦ Rare effects (Rainbow Smash / Freeze)' },
            ].map((f) => (
              <p key={f.en} className="app__text-3">
                {lang === 'ja' ? f.ja : f.en}
              </p>
            ))}
          </div>
        </div>
      </ModalDialog>

      {/* Mobile FAB — visible on Tasks tab.
          - Smash list: white "💥" FAB that smashes the first active dummy
            task (mirrors the desktop Space-key behavior in SmashListPanel).
          - Everywhere else: standard "+" FAB that opens the add-task sheet. */}
      {!focusZenOpen && !isDesktop && activeScreen === 'tasks' && !isSubPage && (() => {
        const isSmashList =
          mobileSubView === 'lists' &&
          (currentList?.id === 'smash-list' ||
            currentList?.name === '\u{1F4A5} Smash List');

        if (isSmashList) {
          return (
            <button
              type="button"
              className="pd-mobile-fab pd-mobile-fab--smash app__text-4"
              onClick={() => {
                const first = currentList?.tasks.find((t) => !t.completed);
                if (!first) return;
                playSound('buttonClick');
                handleSmash(first.id);
              }}
              aria-label={lang === 'ja' ? 'スマッシュ' : 'Smash'}
            >
              <span aria-hidden="true">💥</span>
            </button>
          );
        }

        return (
          <button
            type="button"
            className="pd-mobile-fab app__text-5"
            data-tour={onboardingTourActive ? 'true' : 'false'}
            onClick={() => {
              // Focus the warmup input FIRST so iOS opens the keyboard within
              // this user gesture. Focus transfers to the real title field
              // once TaskForm mounts.
              warmupKeyboard();
              playSound('taskAdd');
              // Today/Plan: open the App-level add-task bottom sheet directly.
              // Lists: fall back to TasksScreen's own flow via the nonce.
              if (mobileSubView === 'today' || mobileSubView === 'plan') {
                mobileViewSheetRef.current?.openAdd(
                  mobileSubView === 'today' ? { initialDueDate: getTodayYMD() } : undefined,
                );
              } else {
                setAutoOpenAddTaskNonce((n) => n + 1);
              }
              handleTourAddButtonClick();
            }}
            aria-label={lang === 'ja' ? 'タスクを追加' : 'Add task'}
          >
            <PixelIcon name="add" size="28px" />
          </button>
        );
      })()}

      {/* Hidden input used to pre-open the iOS keyboard in the user-gesture
          chain when the FAB or Add button fires. Off-screen, opacity:0, but
          NOT display:none / visibility:hidden (those would block focus). */}
      <input
        ref={keyboardWarmupRef}
        type="text"
        aria-hidden="true"
        tabIndex={-1}
        inputMode="text"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        className="app__pos-2"
      />

      {/* App-level task sheet for Today / Plan: FAB add (list chip seeded with
          My Tasks) and in-place edit of any task, so the user never leaves the view. */}
      {!isDesktop && (
        <MobileTaskSheet
          ref={mobileViewSheetRef}
          lang={lang}
          tasks={allTasks}
          currentListId={
            lists.find((l) => l.kind === 'inbox')?.id ??
            lists.find((l) => l.id !== 'smash-list' && l.name !== '\u{1F4A5} Smash List')?.id ??
            lists[0]?.id ??
            ''
          }
          onAddTask={(listId, fields) => {
            addTask(listId, fields);
            trackTaskAdd({
              list_type: listId === 'smash-list' ? 'smash' : 'custom',
              is_repeat: !!fields.repeat,
            });
          }}
          onUpdateTask={updateTask}
          onDeleteRequest={(taskId) => { playSound('buttonClick'); setViewDeleteConfirm(taskId); }}
          onMoveToList={(taskId, targetListId) => { playSound('buttonClick'); moveTask(taskId, targetListId); }}
          availableLists={lists
            .filter((l) => l.id !== 'smash-list' && l.name !== '\u{1F4A5} Smash List')
            .map((l) => ({ id: l.id, name: l.kind === 'inbox' ? t('myTasks', lang) : l.name }))}
        />
      )}

      {/* Delete confirmation for the Today / Plan edit sheet */}
      <ModalDialog
        open={viewDeleteConfirm !== null}
        onClose={() => setViewDeleteConfirm(null)}
        title={t('deleteTask', lang)}
        actions={
          <>
            <Button variant="secondary" soundKey="taskCancel" onClick={() => setViewDeleteConfirm(null)}>{t('cancel', lang)}</Button>
            <Button
              variant="danger"
              soundKey="taskDelete"
              onClick={() => {
                if (viewDeleteConfirm) deleteTask(viewDeleteConfirm);
                mobileViewSheetRef.current?.close();
                setViewDeleteConfirm(null);
              }}
            >
              {t('delete', lang)}
            </Button>
          </>
        }
      >
        <p className="app__text-delete-confirm">{t('deleteTaskConfirm', lang)}</p>
      </ModalDialog>

      {/* Onboarding first-task step (iOS app): "write" vs "import from Reminders" at the FAB */}
      {onboardingTourActive && canImportReminders && !isDesktop && activeScreen === 'tasks' && !isSubPage && (
        <OnboardingTourChoices
          lang={lang}
          onImportReminders={() => {
            handleTourAddButtonClick();
            openRemindersImport('onboarding');
          }}
        />
      )}

      {canImportReminders && (
        <RemindersImportSheet
          open={remindersImport.open}
          onClose={() => setRemindersImport((prev) => ({ ...prev, open: false }))}
          source={remindersImport.source}
          lang={lang}
        />
      )}

      {/* Bottom navigation — mobile only, hidden on sub-pages and zen mode.
          Tabs: Lists / Today / Plan / Focus. */}
      {!focusZenOpen && !isDesktop && !isSubPage && (
        <BottomNav
          activeView={activeScreen === 'focus' ? 'focus' : mobileSubView}
          onSelect={(view) => {
            if (view === 'focus') {
              showScreen('focus');
              return;
            }
            setMobileSubView(view);
            if (activeScreen !== 'tasks') showScreen('tasks');
          }}
          lang={lang}
        />
      )}


      {/* Stripe purchase success banner */}
      {purchaseBanner === 'plus_success' && (
        <div
          role="status"
          aria-live="polite"
          className="app__text-6"
        >
          <span className="app__text-7">✓</span>
          <div className="app__box-3">
            <div className="app__text-8">
              {lang === 'ja' ? 'PIXDONE+ へようこそ！' : 'WELCOME TO PIXDONE+'}
            </div>
            <div className="app__text-9">
              {lang === 'ja' ? (
                <>
                  <span>✦ リストが無制限に作れます</span>
                  <span>✦ Synthwave テーマが解放されました</span>
                  <span>✦ レアエフェクト（Rainbow Smash / Freeze）が発動します</span>
                </>
              ) : (
                <>
                  <span>✦ Unlimited task lists unlocked</span>
                  <span>✦ Synthwave theme unlocked</span>
                  <span>✦ Rare effects enabled (Rainbow Smash / Freeze)</span>
                </>
              )}
            </div>
          </div>
          <IconButton
            variant="ghost"
            size="sm"
            soundKey="taskCancel"
            aria-label={lang === 'ja' ? '閉じる' : 'Dismiss'}
            onClick={() => setPurchaseBanner(null)}
            icon={<span className="app__text-10">✕</span>}
          />
        </div>
      )}

    </div>

    {smashHintAnchor && (
      <Coachmark
        anchorEl={smashHintAnchor}
        placement={isDesktop ? 'right' : 'bottom'}
        onDismiss={() => setSmashHintAnchor(null)}
      >
        {t('smashListCoachmark', lang)}
      </Coachmark>
    )}
    {showOnboarding && (
      <OnboardingTutorial
        themeKey={visualTheme}
        lang={lang}
        onDone={handleOnboardingDone}
        onReachMission={markTutorialSeen}
        onEnterFirstTask={handleEnterFirstTask}
      />
    )}
    </>
  );
}

class RootErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('[PixDone crash]', error, info); }
  render() {
    if (this.state.error) {
      return (
        <div className="app__crash-screen">
          <h2>App crashed</h2>
          <pre className="app__crash-detail">{String(this.state.error)}</pre>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <RootErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <ListsProvider>
              <AppContent />
            </ListsProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </RootErrorBoundary>
  );
}
