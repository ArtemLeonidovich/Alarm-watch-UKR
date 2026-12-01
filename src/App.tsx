import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Copy,
  Maximize2,
  Minimize2,
  Minus,
  Pin,
  PinOff,
  Settings,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CompactTimerWidget } from './components/CompactTimerWidget';
import { CountdownInstrument } from './components/CountdownInstrument';
import { AssistantClientAction } from './components/GeminiVoiceAssistantBar';
import { LiveClockCard } from './components/LiveClockCard';
import {
  SettingsDropdownId,
  SettingsDropdownPanel,
} from './components/SettingsDropdownPanel';
import { StopwatchLap, StopwatchStatus } from './components/StopwatchView';
import {
  CountdownTimerItem,
  CustomSoundMeta,
  DEFAULT_QUICK_ADD_OPTIONS,
  DEFAULT_TIMER_PRESETS,
  QuickAddOption,
  SoundPresetId,
  SoundSettings,
  TimerPreset,
  formatCompactDuration,
} from './types/timer';
import {
  deleteCustomAudio,
  loadCustomAudio,
  saveCustomAudio,
} from './utils/customAudioStorage';
import {
  DEFAULT_APP_VERSION,
  DEFAULT_GITHUB_BRANCH,
  GitHubUpdateCheckResult,
  LOCKED_GITHUB_REPO_SLUG,
  incrementAppVersion,
  isVersionLower,
  normalizeAppVersion,
} from './utils/githubUpdate';
import { soundEngine } from './utils/soundEngine';

const STORAGE_KEYS = {
  use24Hour: 'chronometer_24h_v1',
  sound: 'chronometer_sound_v1',
  customPresets: 'chronometer_custom_presets_v1',
  quickAddOptions: 'chronometer_quick_add_v1',
  timers: 'chronometer_timers_v1',
  activeTimerId: 'chronometer_active_timer_id_v1',
  uiScale: 'chronometer_ui_scale_v1',
  uiTransparency: 'chronometer_ui_transparency_v1',
  githubBranch: 'chronometer_github_branch_v1',
  autoUpdate: 'chronometer_auto_update_v1',
  installedSha: 'chronometer_installed_sha_v1',
  appVersion: 'chronometer_app_version_v1',
  compactCornerPos: 'chronometer_compact_pos_v1',
};

const DEFAULT_SOUND_SETTINGS: SoundSettings = {
  enabled: true,
  presetId: 'bell',
  volume: 0.75,
  loopUntilStopped: true,
};

export default function App() {
  const [isSettingsMenuOpen, setIsSettingsMenuOpen] = useState<boolean>(false);
  const settingsDropdownRef = useRef<HTMLDivElement | null>(null);
  const settingsButtonRef = useRef<HTMLButtonElement | null>(null);
  const [openSettingsSections, setOpenSettingsSections] = useState<
    Record<SettingsDropdownId, boolean>
  >({
    presets: false,
    sound: false,
    appearance: false,
    updates: false,
    windows: false,
  });
  const [isWindowsHost, setIsWindowsHost] = useState<boolean>(false);
  const [autostartEnabled, setAutostartEnabled] = useState<boolean>(false);
  const [autostartLoading, setAutostartLoading] = useState<boolean>(false);
  const [isAlwaysOnTop, setIsAlwaysOnTop] = useState<boolean>(false);
  const [isCompactMode, setIsCompactMode] = useState<boolean>(false);
  const [isWindowMaximized, setIsWindowMaximized] = useState<boolean>(false);
  const [isMinimizedToTray, setIsMinimizedToTray] = useState<boolean>(false);
  const [compactPos, setCompactPos] = useState<{ x: number; y: number } | null>(
    () => {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.compactCornerPos);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown };
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          return { x: parsed.x, y: parsed.y };
        }
      } catch {
        // Ignore
      }
      return null;
    }
  );
  const compactDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const compactWrapperRef = useRef<HTMLDivElement | null>(null);

  const [uiScale, setUiScale] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(STORAGE_KEYS.uiScale));
      if (!Number.isNaN(saved) && saved >= 75 && saved <= 125) return saved;
    } catch {
      // Ignore
    }
    return 100;
  });

  const [uiTransparency, setUiTransparency] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(STORAGE_KEYS.uiTransparency));
      if (!Number.isNaN(saved) && saved >= 0 && saved <= 70) return saved;
    } catch {
      // Ignore
    }
    return 0;
  });

  const [githubBranch, setGithubBranch] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.githubBranch) ?? DEFAULT_GITHUB_BRANCH;
    } catch {
      return DEFAULT_GITHUB_BRANCH;
    }
  });
  const [autoUpdateEnabled, setAutoUpdateEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.autoUpdate) === 'true';
    } catch {
      return false;
    }
  });
  const [installedSha, setInstalledSha] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.installedSha) ?? '';
    } catch {
      return '';
    }
  });
  const [appVersion, setAppVersion] = useState<string>(() => {
    try {
      const saved = normalizeAppVersion(localStorage.getItem(STORAGE_KEYS.appVersion));
      return isVersionLower(saved, DEFAULT_APP_VERSION) ? DEFAULT_APP_VERSION : saved;
    } catch {
      return DEFAULT_APP_VERSION;
    }
  });
  const [isCheckingUpdate, setIsCheckingUpdate] = useState<boolean>(false);
  const [isUpdatingApp, setIsUpdatingApp] = useState<boolean>(false);
  const [updateCheckResult, setUpdateCheckResult] =
    useState<GitHubUpdateCheckResult | null>(null);
  const [updateStatusMessage, setUpdateStatusMessage] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const startupUpdateCheckedRef = useRef<boolean>(false);

  const [use24Hour, setUse24Hour] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.use24Hour);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const [soundSettings, setSoundSettings] = useState<SoundSettings>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.sound);
      if (raw) {
        return { ...DEFAULT_SOUND_SETTINGS, ...JSON.parse(raw) };
      }
    } catch {
      // Ignore storage read errors
    }
    return DEFAULT_SOUND_SETTINGS;
  });

  const [customSoundMeta, setCustomSoundMeta] = useState<CustomSoundMeta | null>(null);
  const [previewingPresetId, setPreviewingPresetId] = useState<SoundPresetId | null>(null);

  const [customPresets, setCustomPresets] = useState<TimerPreset[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.customPresets);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage read errors
    }
    return [];
  });

  const [quickAddOptions, setQuickAddOptions] = useState<QuickAddOption[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.quickAddOptions);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter(
            (item): item is QuickAddOption =>
              item &&
              typeof item.id === 'string' &&
              typeof item.label === 'string' &&
              typeof item.deltaSeconds === 'number' &&
              item.deltaSeconds > 0
          );
          if (valid.length > 0 || parsed.length === 0) {
            return valid;
          }
        }
      }
    } catch {
      // Ignore storage read errors
    }
    return DEFAULT_QUICK_ADD_OPTIONS;
  });

  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  });

  const [timers, setTimers] = useState<CountdownTimerItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.timers);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const now = Date.now();
          const restored: CountdownTimerItem[] = [];
          for (const item of parsed) {
            if (
              item &&
              typeof item.id === 'string' &&
              typeof item.initialSeconds === 'number'
            ) {
              const safeInitial = Math.max(
                0,
                Math.min(99 * 3600 + 3599, Math.floor(item.initialSeconds))
              );
              const label = typeof item.label === 'string' ? item.label : '';
              if (
                item.status === 'running' &&
                typeof item.endTimestamp === 'number' &&
                item.endTimestamp > now
              ) {
                restored.push({
                  id: item.id,
                  label,
                  initialSeconds: safeInitial,
                  remainingMs: item.endTimestamp - now,
                  status: 'running',
                  endTimestamp: item.endTimestamp,
                });
              } else if (
                item.status === 'paused' &&
                typeof item.remainingMs === 'number' &&
                item.remainingMs > 0
              ) {
                restored.push({
                  id: item.id,
                  label,
                  initialSeconds: safeInitial,
                  remainingMs: item.remainingMs,
                  status: 'paused',
                  endTimestamp: null,
                });
              } else {
                restored.push({
                  id: item.id,
                  label,
                  initialSeconds: safeInitial,
                  remainingMs: safeInitial * 1000,
                  status: 'idle',
                  endTimestamp: null,
                });
              }
            }
          }
          if (restored.length > 0) return restored;
        }
      }
    } catch {
      // Ignore storage read errors
    }
    return [
      {
        id: 'timer-1',
        label: '',
        initialSeconds: 300,
        remainingMs: 300 * 1000,
        status: 'idle',
        endTimestamp: null,
      },
    ];
  });

  const [activeTimerId, setActiveTimerId] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.activeTimerId) ?? 'timer-1';
    } catch {
      return 'timer-1';
    }
  });
  const [slideDirection, setSlideDirection] = useState<number>(1);

  const [stopwatchStatus, setStopwatchStatus] =
    useState<StopwatchStatus>('idle');
  const [stopwatchAccumulatedMs, setStopwatchAccumulatedMs] =
    useState<number>(0);
  const [stopwatchStartedAt, setStopwatchStartedAt] = useState<number | null>(
    null
  );
  const [stopwatchNow, setStopwatchNow] = useState<number>(() => Date.now());
  const [stopwatchLaps, setStopwatchLaps] = useState<StopwatchLap[]>([]);

  const activeTimer = useMemo(
    () => timers.find((t) => t.id === activeTimerId) ?? timers[0],
    [timers, activeTimerId]
  );

  const timersRef = useRef(timers);
  timersRef.current = timers;
  const activeTimerIdRef = useRef(activeTimer.id);
  activeTimerIdRef.current = activeTimer.id;
  const soundSettingsRef = useRef(soundSettings);
  soundSettingsRef.current = soundSettings;

  // Detect Windows Portable Host defaults & perform a single automatic update check ONLY on startup
  useEffect(() => {
    let active = true;

    const initAndCheckOnStartup = async () => {
      let effectiveIsWindowsHost = false;
      let effectiveBranch = githubBranch.trim() || DEFAULT_GITHUB_BRANCH;
      let effectiveAutoUpdate = autoUpdateEnabled;
      let effectiveInstalledSha = installedSha;
      let effectiveAppVersion = appVersion;

      try {
        const res = await fetch('/api/windows/status');
        if (res.ok) {
          const data = (await res.json()) as {
            isWindowsHost?: boolean;
            autostart?: boolean;
            alwaysOnTop?: boolean;
            compactMode?: boolean;
            isMaximized?: boolean;
            hiddenToTray?: boolean;
            repo?: string;
            branch?: string;
            autoUpdate?: boolean;
            installedSha?: string;
            appVersion?: string;
          } | null;
          if (active && data) {
            effectiveIsWindowsHost = Boolean(data.isWindowsHost);
            setIsWindowsHost(effectiveIsWindowsHost);
            setAutostartEnabled(Boolean(data.autostart));
            if (typeof data.alwaysOnTop === 'boolean') {
              setIsAlwaysOnTop(data.alwaysOnTop);
            }
            if (typeof data.compactMode === 'boolean') {
              setIsCompactMode(data.compactMode);
            }
            if (typeof data.isMaximized === 'boolean') {
              setIsWindowMaximized(data.isMaximized);
            }

            if (data.branch && !localStorage.getItem(STORAGE_KEYS.githubBranch)) {
              effectiveBranch = data.branch;
              setGithubBranch(data.branch);
            }
            if (
              typeof data.autoUpdate === 'boolean' &&
              localStorage.getItem(STORAGE_KEYS.autoUpdate) === null
            ) {
              effectiveAutoUpdate = data.autoUpdate;
              setAutoUpdateEnabled(data.autoUpdate);
            }
            if (data.installedSha) {
              effectiveInstalledSha = data.installedSha;
              setInstalledSha(data.installedSha);
            }
            if (data.appVersion) {
              const normalized = normalizeAppVersion(data.appVersion);
              effectiveAppVersion = isVersionLower(normalized, DEFAULT_APP_VERSION)
                ? DEFAULT_APP_VERSION
                : normalized;
              setAppVersion(effectiveAppVersion);
            }
          }
        }
      } catch {
        // Ignore if running in static mode
      }

      if (!active || startupUpdateCheckedRef.current) return;
      startupUpdateCheckedRef.current = true;

      try {
        const params = new URLSearchParams({
          repo: LOCKED_GITHUB_REPO_SLUG,
          branch: effectiveBranch,
        });
        const checkResp = await fetch(`/api/update/check?${params.toString()}`);
        if (!active || !checkResp.ok) return;
        const checked = (await checkResp.json()) as GitHubUpdateCheckResult;
        if (!active || !checked?.latestSha) return;

        setUpdateCheckResult(checked);

        if (!effectiveInstalledSha) {
          setInstalledSha(checked.latestSha);
          try {
            localStorage.setItem(STORAGE_KEYS.installedSha, checked.latestSha);
          } catch {
            // Ignore
          }
          if (effectiveIsWindowsHost) {
            void fetch('/api/windows/update-config', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                repo: LOCKED_GITHUB_REPO_SLUG,
                branch: effectiveBranch,
                autoUpdate: effectiveAutoUpdate,
                installedSha: checked.latestSha,
              }),
            }).catch(() => {
              // Ignore sync error
            });
          }
          return;
        }

        if (checked.latestSha !== effectiveInstalledSha) {
          const nextVersion = incrementAppVersion(effectiveAppVersion);
          if (effectiveAutoUpdate) {
            setIsUpdatingApp(true);
            try {
              if (effectiveIsWindowsHost) {
                const updResp = await fetch('/api/windows/update', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    repo: LOCKED_GITHUB_REPO_SLUG,
                    branch: effectiveBranch,
                  }),
                });
                const updData = (await updResp.json()) as {
                  updated?: boolean;
                  installedSha?: string;
                  shortSha?: string;
                  appVersion?: string;
                  error?: string;
                };
                if (!updResp.ok || !updData.updated) {
                  throw new Error(
                    updData.error || 'Не вдалося застосувати автоматичне оновлення.'
                  );
                }
                const resolvedVersion = normalizeAppVersion(
                  updData.appVersion ?? nextVersion
                );
                if (updData.installedSha) {
                  setInstalledSha(updData.installedSha);
                  try {
                    localStorage.setItem(
                      STORAGE_KEYS.installedSha,
                      updData.installedSha
                    );
                  } catch {
                    // Ignore
                  }
                }
                setAppVersion(resolvedVersion);
                try {
                  localStorage.setItem(STORAGE_KEYS.appVersion, resolvedVersion);
                } catch {
                  // Ignore
                }
                setUpdateStatusMessage(
                  `Оновлення до версії ${resolvedVersion} (${updData.shortSha ?? checked.shortSha}) встановлено. Перезавантаження...`
                );
                window.setTimeout(() => {
                  window.location.reload();
                }, 1200);
              } else {
                setInstalledSha(checked.latestSha);
                setAppVersion(nextVersion);
                try {
                  localStorage.setItem(STORAGE_KEYS.installedSha, checked.latestSha);
                  localStorage.setItem(STORAGE_KEYS.appVersion, nextVersion);
                } catch {
                  // Ignore
                }
                setUpdateStatusMessage(
                  `Оновлено до версії ${nextVersion} (${checked.shortSha}). Перезавантаження...`
                );
                window.setTimeout(() => {
                  window.location.reload();
                }, 1000);
              }
            } catch (err) {
              if (active) {
                setUpdateError(
                  err instanceof Error
                    ? err.message
                    : 'Помилка автоматичного оновлення.'
                );
              }
            } finally {
              if (active) {
                setIsUpdatingApp(false);
              }
            }
          } else {
            setUpdateStatusMessage(
              `Доступна нова версія ${nextVersion} (${checked.shortSha}).`
            );
          }
        }
      } catch {
        // Ignore silent startup check failures (e.g. offline mode)
      }
    };

    void initAndCheckOnStartup();

    return () => {
      active = false;
    };
    // Intentionally runs strictly once on application launch; subsequent checks happen only via button click.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Restore saved custom MP3 from IndexedDB on mount
  useEffect(() => {
    let mounted = true;
    void loadCustomAudio()
      .then((stored) => {
        if (!mounted) return;
        if (stored) {
          soundEngine.setCustomAudio(stored.blob);
          setCustomSoundMeta({ name: stored.name, size: stored.size });
        } else {
          setSoundSettings((prev) =>
            prev.presetId === 'custom' ? { ...prev, presetId: 'bell' } : prev
          );
        }
      })
      .catch(() => {
        // Ignore IndexedDB unavailability
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.use24Hour, String(use24Hour));
    } catch {
      // Ignore
    }
  }, [use24Hour]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.sound, JSON.stringify(soundSettings));
    } catch {
      // Ignore
    }
  }, [soundSettings]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.customPresets,
        JSON.stringify(customPresets)
      );
    } catch {
      // Ignore
    }
  }, [customPresets]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.quickAddOptions,
        JSON.stringify(quickAddOptions)
      );
    } catch {
      // Ignore
    }
  }, [quickAddOptions]);

  useEffect(() => {
    const clampedScale = Math.max(75, Math.min(125, uiScale));
    document.documentElement.style.fontSize = `${(16 * clampedScale) / 100}px`;
    try {
      localStorage.setItem(STORAGE_KEYS.uiScale, String(clampedScale));
    } catch {
      // Ignore
    }
    return () => {
      document.documentElement.style.fontSize = '';
    };
  }, [uiScale]);

  useEffect(() => {
    const clamped = Math.max(0, Math.min(70, uiTransparency));
    const panelAlpha = Math.max(0.3, 1 - clamped / 100);
    const wellAlpha = Math.max(0.35, 1 - (clamped * 0.85) / 100);
    document.documentElement.style.setProperty(
      '--steam-panel-alpha',
      panelAlpha.toFixed(2)
    );
    document.documentElement.style.setProperty(
      '--steam-well-alpha',
      wellAlpha.toFixed(2)
    );
    try {
      localStorage.setItem(STORAGE_KEYS.uiTransparency, String(clamped));
    } catch {
      // Ignore
    }
  }, [uiTransparency]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.githubBranch, githubBranch);
      localStorage.setItem(STORAGE_KEYS.autoUpdate, String(autoUpdateEnabled));
      localStorage.setItem(STORAGE_KEYS.installedSha, installedSha);
      localStorage.setItem(STORAGE_KEYS.appVersion, appVersion);
    } catch {
      // Ignore
    }
  }, [githubBranch, autoUpdateEnabled, installedSha, appVersion]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.timers, JSON.stringify(timers));
      localStorage.setItem(STORAGE_KEYS.activeTimerId, activeTimer.id);
    } catch {
      // Ignore
    }
  }, [timers, activeTimer.id]);

  useEffect(() => {
    return () => {
      soundEngine.stop();
      soundEngine.setCustomAudio(null);
    };
  }, []);

  const stopAllSound = useCallback(() => {
    soundEngine.stop();
    setPreviewingPresetId(null);
  }, []);

  const fireCompletionAlert = useCallback((label: string) => {
    setPreviewingPresetId(null);

    const currentSound = soundSettingsRef.current;
    if (currentSound.enabled && currentSound.volume > 0) {
      soundEngine.startAlarm(
        currentSound.presetId,
        currentSound.volume,
        currentSound.loopUntilStopped
      );
    }

    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      const cleanLabel = label.trim();
      new Notification(
        cleanLabel ? `${cleanLabel} — час вийшов!` : 'Таймер завершено!',
        {
          body: 'Зворотній відлік досяг 00:00:00.',
          silent: true,
        }
      );
    }
  }, []);

  const hasRunningTimer = useMemo(
    () => timers.some((t) => t.status === 'running'),
    [timers]
  );

  useEffect(() => {
    if (!hasRunningTimer) return;

    const intervalId = window.setInterval(() => {
      const now = Date.now();
      const snapshot = timersRef.current;
      const newlyCompletedLabels: string[] = [];
      let changed = false;

      const nextTimers = snapshot.map((item) => {
        if (item.status !== 'running' || item.endTimestamp === null) {
          return item;
        }
        changed = true;
        const diff = item.endTimestamp - now;
        if (diff <= 0) {
          newlyCompletedLabels.push(item.label);
          return {
            ...item,
            remainingMs: 0,
            status: 'completed' as const,
            endTimestamp: null,
          };
        }
        return {
          ...item,
          remainingMs: diff,
        };
      });

      if (changed) {
        setTimers(nextTimers);
      }
      for (const lbl of newlyCompletedLabels) {
        fireCompletionAlert(lbl);
      }
    }, 50);

    return () => window.clearInterval(intervalId);
  }, [hasRunningTimer, fireCompletionAlert]);

  useEffect(() => {
    if (stopwatchStatus !== 'running') return;
    setStopwatchNow(Date.now());
    const intervalId = window.setInterval(() => {
      setStopwatchNow(Date.now());
    }, 33);
    return () => window.clearInterval(intervalId);
  }, [stopwatchStatus]);

  const stopwatchElapsedMs =
    stopwatchStatus === 'running' && stopwatchStartedAt !== null
      ? stopwatchAccumulatedMs + Math.max(0, stopwatchNow - stopwatchStartedAt)
      : stopwatchAccumulatedMs;

  useEffect(() => {
    const anyCompleted = timers.find((t) => t.status === 'completed');
    let nextTitle = 'TimeCore — Годинник і таймер';

    if (anyCompleted) {
      const clean = anyCompleted.label.trim();
      nextTitle = clean
        ? `Час вийшов! · ${clean} · TimeCore`
        : 'Час вийшов! · TimeCore';
    } else if (activeTimer.status === 'running') {
      const secs = Math.ceil(activeTimer.remainingMs / 1000);
      const labelPrefix = activeTimer.label.trim()
        ? `${activeTimer.label.trim()} · `
        : '';
      nextTitle = `${formatCompactDuration(secs)} · ${labelPrefix}TimeCore`;
    } else if (activeTimer.status === 'paused') {
      const secs = Math.ceil(activeTimer.remainingMs / 1000);
      nextTitle = `Пауза ${formatCompactDuration(secs)} · TimeCore`;
    }

    if (document.title !== nextTitle) {
      document.title = nextTitle;
    }
  }, [timers, activeTimer]);

  const handleSelectTimer = useCallback((id: string, directionHint?: number) => {
    const list = timersRef.current;
    const currentIdx = Math.max(
      0,
      list.findIndex((t) => t.id === activeTimerIdRef.current)
    );
    const targetIdx = list.findIndex((t) => t.id === id);
    if (targetIdx === -1 || id === activeTimerIdRef.current) return;

    const dir =
      typeof directionHint === 'number' && directionHint !== 0
        ? directionHint
        : targetIdx >= currentIdx
        ? 1
        : -1;
    setSlideDirection(dir);
    setActiveTimerId(id);
  }, []);

  const handleAddTimer = useCallback(() => {
    const list = timersRef.current;
    if (list.length >= 10) return;
    const nextNumber = list.length + 1;
    const newId = `timer-${Date.now()}`;
    const newTimer: CountdownTimerItem = {
      id: newId,
      label: `Таймер ${nextNumber}`,
      initialSeconds: 300,
      remainingMs: 300 * 1000,
      status: 'idle',
      endTimestamp: null,
    };
    setSlideDirection(1);
    setTimers((prev) => [...prev, newTimer]);
    setActiveTimerId(newId);
  }, []);

  const handleDeleteTimer = useCallback(
    (id: string) => {
      const list = timersRef.current;
      if (list.length <= 1) return;
      const idx = list.findIndex((t) => t.id === id);
      if (idx === -1) return;

      const remainingList = list.filter((t) => t.id !== id);
      const stillHasCompleted = remainingList.some((t) => t.status === 'completed');
      if (!stillHasCompleted) {
        stopAllSound();
      }

      if (id === activeTimerIdRef.current) {
        const nextIdx = idx > 0 ? idx - 1 : 0;
        setSlideDirection(idx > 0 ? -1 : 1);
        setActiveTimerId(remainingList[nextIdx].id);
      }
      setTimers(remainingList);
    },
    [stopAllSound]
  );

  const updateActiveTimer = useCallback(
    (updater: (current: CountdownTimerItem) => CountdownTimerItem) => {
      const targetId = activeTimerIdRef.current;
      setTimers((prev) =>
        prev.map((item) => (item.id === targetId ? updater(item) : item))
      );
    },
    []
  );

  const handleStopwatchStart = useCallback(() => {
    const now = Date.now();
    setStopwatchAccumulatedMs(0);
    setStopwatchLaps([]);
    setStopwatchStartedAt(now);
    setStopwatchNow(now);
    setStopwatchStatus('running');
  }, []);

  const handleStopwatchPause = useCallback(() => {
    if (stopwatchStatus !== 'running' || stopwatchStartedAt === null) return;
    const elapsed = stopwatchAccumulatedMs + Math.max(0, Date.now() - stopwatchStartedAt);
    setStopwatchAccumulatedMs(elapsed);
    setStopwatchStartedAt(null);
    setStopwatchStatus('paused');
  }, [stopwatchStatus, stopwatchStartedAt, stopwatchAccumulatedMs]);

  const handleStopwatchResume = useCallback(() => {
    const now = Date.now();
    setStopwatchStartedAt(now);
    setStopwatchNow(now);
    setStopwatchStatus('running');
  }, []);

  const handleStopwatchLap = useCallback(() => {
    if (stopwatchStatus !== 'running' || stopwatchStartedAt === null) return;
    const totalMs =
      stopwatchAccumulatedMs + Math.max(0, Date.now() - stopwatchStartedAt);
    setStopwatchLaps((prev) => {
      const prevTotal = prev.length > 0 ? prev[0].totalMs : 0;
      const lapMs = Math.max(0, totalMs - prevTotal);
      return [{ id: prev.length + 1, totalMs, lapMs }, ...prev];
    });
  }, [stopwatchStatus, stopwatchStartedAt, stopwatchAccumulatedMs]);

  const handleStopwatchReset = useCallback(() => {
    setStopwatchStatus('idle');
    setStopwatchAccumulatedMs(0);
    setStopwatchStartedAt(null);
    setStopwatchLaps([]);
  }, []);

  const handleSetDuration = useCallback(
    (seconds: number) => {
      const safeSeconds = Math.max(0, Math.min(99 * 3600 + 3599, seconds));
      stopAllSound();
      updateActiveTimer((t) => ({
        ...t,
        status: 'idle',
        initialSeconds: safeSeconds,
        remainingMs: safeSeconds * 1000,
        endTimestamp: null,
      }));
    },
    [stopAllSound, updateActiveTimer]
  );

  const handleStart = useCallback(() => {
    const current = timersRef.current.find((t) => t.id === activeTimerIdRef.current);
    if (!current || current.initialSeconds <= 0) return;
    soundEngine.unlock();
    stopAllSound();
    const durationMs = current.initialSeconds * 1000;
    const endTs = Date.now() + durationMs;
    updateActiveTimer((t) => ({
      ...t,
      status: 'running',
      remainingMs: durationMs,
      endTimestamp: endTs,
    }));
  }, [stopAllSound, updateActiveTimer]);

  const handlePause = useCallback(() => {
    const now = Date.now();
    updateActiveTimer((t) => {
      if (t.status !== 'running' || t.endTimestamp === null) return t;
      return {
        ...t,
        status: 'paused',
        remainingMs: Math.max(0, t.endTimestamp - now),
        endTimestamp: null,
      };
    });
  }, [updateActiveTimer]);

  const handleResume = useCallback(() => {
    const current = timersRef.current.find((t) => t.id === activeTimerIdRef.current);
    if (!current || current.status !== 'paused' || current.remainingMs <= 0) return;
    soundEngine.unlock();
    stopAllSound();
    const endTs = Date.now() + current.remainingMs;
    updateActiveTimer((t) => ({
      ...t,
      status: 'running',
      endTimestamp: endTs,
    }));
  }, [stopAllSound, updateActiveTimer]);

  const handleReset = useCallback(() => {
    stopAllSound();
    updateActiveTimer((t) => {
      if (t.status === 'idle') {
        return {
          ...t,
          initialSeconds: 0,
          remainingMs: 0,
          endTimestamp: null,
        };
      }
      return {
        ...t,
        status: 'idle',
        remainingMs: t.initialSeconds * 1000,
        endTimestamp: null,
      };
    });
  }, [stopAllSound, updateActiveTimer]);

  const handleStopAlarm = useCallback(() => {
    stopAllSound();
    updateActiveTimer((t) => ({
      ...t,
      status: 'idle',
      remainingMs: t.initialSeconds * 1000,
      endTimestamp: null,
    }));
  }, [stopAllSound, updateActiveTimer]);

  const handleRestartAfterComplete = useCallback(() => {
    stopAllSound();
    const current = timersRef.current.find((t) => t.id === activeTimerIdRef.current);
    if (!current || current.initialSeconds <= 0) {
      updateActiveTimer((t) => ({ ...t, status: 'idle', endTimestamp: null }));
      return;
    }
    soundEngine.unlock();
    const durationMs = current.initialSeconds * 1000;
    const endTs = Date.now() + durationMs;
    updateActiveTimer((t) => ({
      ...t,
      status: 'running',
      remainingMs: durationMs,
      endTimestamp: endTs,
    }));
  }, [stopAllSound, updateActiveTimer]);

  const handleAdjustRemaining = useCallback(
    (deltaSeconds: number) => {
      const deltaMs = deltaSeconds * 1000;
      const now = Date.now();
      const current = timersRef.current.find(
        (t) => t.id === activeTimerIdRef.current
      );
      if (current?.status === 'completed') {
        stopAllSound();
        soundEngine.unlock();
      }
      updateActiveTimer((t) => {
        if (t.status === 'running' && t.endTimestamp !== null) {
          const nextEnd = t.endTimestamp + deltaMs;
          return {
            ...t,
            endTimestamp: nextEnd,
            remainingMs: Math.max(0, nextEnd - now),
          };
        }
        if (t.status === 'paused') {
          return {
            ...t,
            remainingMs: Math.max(1000, t.remainingMs + deltaMs),
          };
        }
        if (t.status === 'completed') {
          const nextMs = Math.max(1000, deltaMs);
          return {
            ...t,
            status: 'running',
            remainingMs: nextMs,
            endTimestamp: now + nextMs,
          };
        }
        return t;
      });
    },
    [stopAllSound, updateActiveTimer]
  );

  const handleSelectPreset = useCallback(
    (preset: TimerPreset) => {
      stopAllSound();
      updateActiveTimer((t) => ({
        ...t,
        status: 'idle',
        initialSeconds: preset.totalSeconds,
        remainingMs: preset.totalSeconds * 1000,
        endTimestamp: null,
        label: preset.isCustom ? preset.label : t.label,
      }));
    },
    [stopAllSound, updateActiveTimer]
  );

  const handleAddCustomPreset = useCallback(
    (label: string, totalSeconds: number) => {
      const newPreset: TimerPreset = {
        id: `custom-${Date.now()}`,
        label,
        totalSeconds,
        isCustom: true,
      };
      setCustomPresets((prev) => [...prev, newPreset]);
    },
    []
  );

  const handleDeleteCustomPreset = useCallback((id: string) => {
    setCustomPresets((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const handleAddQuickAddOption = (label: string, deltaSeconds: number) => {
    const newOption: QuickAddOption = {
      id: `qa-${Date.now()}`,
      label,
      deltaSeconds,
    };
    setQuickAddOptions((prev) => [...prev, newOption]);
  };

  const handleUpdateQuickAddOption = (
    id: string,
    label: string,
    deltaSeconds: number
  ) => {
    setQuickAddOptions((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, label, deltaSeconds } : item
      )
    );
  };

  const handleDeleteQuickAddOption = (id: string) => {
    setQuickAddOptions((prev) => prev.filter((item) => item.id !== id));
  };

  const handleResetQuickAddOptions = () => {
    setQuickAddOptions(DEFAULT_QUICK_ADD_OPTIONS);
  };

  const handleUpdateSoundSettings = useCallback(
    (next: Partial<SoundSettings>) => {
      setSoundSettings((prev) => {
        const updated = { ...prev, ...next };
        soundEngine.setLiveVolume(updated.volume);
        if (!updated.enabled || updated.volume <= 0) {
          stopAllSound();
        }
        return updated;
      });
    },
    [stopAllSound]
  );

  const handleToggleTestSound = useCallback(
    (presetId: SoundPresetId) => {
      if (previewingPresetId === presetId) {
        stopAllSound();
        return;
      }
      soundEngine.unlock();
      soundEngine.stop();
      setPreviewingPresetId(presetId);
      const volume =
        soundSettingsRef.current.volume > 0 ? soundSettingsRef.current.volume : 0.7;
      soundEngine.playOnce(presetId, volume, () => {
        setPreviewingPresetId((current) => (current === presetId ? null : current));
      });
    },
    [previewingPresetId, stopAllSound]
  );

  const handleUploadCustomMp3 = useCallback(
    async (file: File) => {
      stopAllSound();
      await saveCustomAudio({
        blob: file,
        name: file.name,
        size: file.size,
      });
      soundEngine.setCustomAudio(file);
      setCustomSoundMeta({ name: file.name, size: file.size });
      setSoundSettings((prev) => ({
        ...prev,
        presetId: 'custom',
        enabled: true,
      }));
    },
    [stopAllSound]
  );

  const handleDeleteCustomMp3 = useCallback(async () => {
    stopAllSound();
    await deleteCustomAudio();
    soundEngine.setCustomAudio(null);
    setCustomSoundMeta(null);
    setSoundSettings((prev) => ({
      ...prev,
      presetId: prev.presetId === 'custom' ? 'bell' : prev.presetId,
    }));
  }, [stopAllSound]);

  const handleToggleLiveAutostart = useCallback(async (enabled: boolean) => {
    setAutostartLoading(true);
    try {
      const res = await fetch('/api/windows/autostart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      if (res.ok) {
        const data = (await res.json()) as { autostart?: boolean };
        setAutostartEnabled(Boolean(data.autostart));
      }
    } finally {
      setAutostartLoading(false);
    }
  }, []);

  const syncWindowsUpdateConfig = useCallback(
    async (nextBranch: string, nextAutoUpdate: boolean) => {
      if (!isWindowsHost) return;
      try {
        await fetch('/api/windows/update-config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            repo: LOCKED_GITHUB_REPO_SLUG,
            branch: nextBranch || DEFAULT_GITHUB_BRANCH,
            autoUpdate: nextAutoUpdate,
          }),
        });
      } catch {
        // Ignore sync error
      }
    },
    [isWindowsHost]
  );

  const handleToggleAutoUpdate = useCallback(
    (enabled: boolean) => {
      setAutoUpdateEnabled(enabled);
      void syncWindowsUpdateConfig(githubBranch, enabled);
    },
    [githubBranch, syncWindowsUpdateConfig]
  );

  const runCheckForUpdates = useCallback(
    async (silent = false): Promise<GitHubUpdateCheckResult | null> => {
      const branch = githubBranch.trim() || DEFAULT_GITHUB_BRANCH;

      if (!silent) {
        setIsCheckingUpdate(true);
        setUpdateError(null);
        setUpdateStatusMessage(null);
      }

      try {
        const params = new URLSearchParams({
          repo: LOCKED_GITHUB_REPO_SLUG,
          branch,
        });
        const resp = await fetch(`/api/update/check?${params.toString()}`);
        const data = (await resp.json()) as GitHubUpdateCheckResult & {
          error?: string;
        };
        if (!resp.ok) {
          throw new Error(data.error || 'Не вдалося перевірити оновлення на GitHub.');
        }
        setUpdateCheckResult(data);
        if (!silent) {
          if (!installedSha) {
            setInstalledSha(data.latestSha);
            try {
              localStorage.setItem(STORAGE_KEYS.installedSha, data.latestSha);
            } catch {
              // Ignore
            }
            if (isWindowsHost) {
              void fetch('/api/windows/update-config', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  repo: LOCKED_GITHUB_REPO_SLUG,
                  branch,
                  autoUpdate: autoUpdateEnabled,
                  installedSha: data.latestSha,
                }),
              }).catch(() => {
                // Ignore
              });
            }
            setUpdateStatusMessage(
              `У вас встановлена актуальна версія ${appVersion} (${data.shortSha}).`
            );
          } else if (data.latestSha === installedSha) {
            setUpdateStatusMessage(
              `У вас встановлена найновіша версія ${appVersion} (${data.shortSha}).`
            );
          } else {
            const nextVersion = incrementAppVersion(appVersion);
            setUpdateStatusMessage(
              `Доступна нова версія ${nextVersion} (${data.shortSha}).`
            );
          }
        }
        return data;
      } catch (err) {
        if (!silent) {
          setUpdateError(
            err instanceof Error
              ? err.message
              : 'Помилка перевірки оновлень на GitHub.'
          );
        }
        return null;
      } finally {
        if (!silent) {
          setIsCheckingUpdate(false);
        }
      }
    },
    [appVersion, autoUpdateEnabled, githubBranch, installedSha, isWindowsHost]
  );

  const handleApplyUpdate = useCallback(async () => {
    const branch = githubBranch.trim() || DEFAULT_GITHUB_BRANCH;

    setIsUpdatingApp(true);
    setUpdateError(null);
    setUpdateStatusMessage(null);

    try {
      if (isWindowsHost) {
        const resp = await fetch('/api/windows/update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ repo: LOCKED_GITHUB_REPO_SLUG, branch }),
        });
        const data = (await resp.json()) as {
          updated?: boolean;
          installedSha?: string;
          shortSha?: string;
          appVersion?: string;
          error?: string;
        };
        if (!resp.ok || !data.updated) {
          throw new Error(data.error || 'Не вдалося застосувати оновлення.');
        }
        const resolvedVersion = normalizeAppVersion(
          data.appVersion ??
            (data.installedSha && data.installedSha !== installedSha
              ? incrementAppVersion(appVersion)
              : appVersion)
        );
        if (data.installedSha) {
          setInstalledSha(data.installedSha);
          try {
            localStorage.setItem(STORAGE_KEYS.installedSha, data.installedSha);
          } catch {
            // Ignore
          }
        }
        setAppVersion(resolvedVersion);
        try {
          localStorage.setItem(STORAGE_KEYS.appVersion, resolvedVersion);
        } catch {
          // Ignore
        }
        setUpdateStatusMessage(
          `Оновлено до версії ${resolvedVersion} (${data.shortSha ?? ''}). Перезавантаження...`
        );
        window.setTimeout(() => {
          window.location.reload();
        }, 1200);
      } else {
        const checked = await runCheckForUpdates(true);
        if (!checked) {
          throw new Error('Не вдалося отримати інформацію про оновлення з GitHub.');
        }
        if (checked.latestSha && checked.latestSha !== installedSha) {
          const nextVersion = incrementAppVersion(appVersion);
          setInstalledSha(checked.latestSha);
          setAppVersion(nextVersion);
          try {
            localStorage.setItem(STORAGE_KEYS.installedSha, checked.latestSha);
            localStorage.setItem(STORAGE_KEYS.appVersion, nextVersion);
          } catch {
            // Ignore
          }
          setUpdateStatusMessage(
            `Оновлено до версії ${nextVersion} (${checked.shortSha}). Сторінку буде оновлено.`
          );
          window.setTimeout(() => {
            window.location.reload();
          }, 1000);
        } else {
          setUpdateStatusMessage(
            `У вас вже встановлена остання версія ${appVersion} (${checked.shortSha}).`
          );
        }
      }
    } catch (err) {
      setUpdateError(
        err instanceof Error ? err.message : 'Помилка оновлення програми.'
      );
    } finally {
      setIsUpdatingApp(false);
    }
  }, [appVersion, githubBranch, installedSha, isWindowsHost, runCheckForUpdates]);

  const handleExecuteAssistantActions = (actions: AssistantClientAction[]) => {
    for (const action of actions) {
      const current = timersRef.current.find(
        (t) => t.id === activeTimerIdRef.current
      );
      if (!current) continue;

      switch (action.type) {
        case 'set_timer': {
          const h = Math.max(0, Math.min(99, Number(action.args.hours ?? 0)));
          const m = Math.max(0, Math.min(59, Number(action.args.minutes ?? 0)));
          const s = Math.max(0, Math.min(59, Number(action.args.seconds ?? 0)));
          const totalSec = Math.max(1, h * 3600 + m * 60 + s);
          const label =
            typeof action.args.label === 'string' ? action.args.label.trim() : '';
          const autoStart = Boolean(action.args.autoStart);

          stopAllSound();
          if (autoStart) {
            soundEngine.unlock();
          }
          const durationMs = totalSec * 1000;
          const endTs = autoStart ? Date.now() + durationMs : null;

          updateActiveTimer((t) => ({
            ...t,
            label: label || t.label,
            initialSeconds: totalSec,
            remainingMs: durationMs,
            status: autoStart ? 'running' : 'idle',
            endTimestamp: endTs,
          }));
          break;
        }
        case 'start_timer': {
          if (current.status === 'paused' && current.remainingMs > 0) {
            handleResume();
          } else if (current.status === 'idle' && current.initialSeconds > 0) {
            handleStart();
          } else if (
            current.status === 'completed' &&
            current.initialSeconds > 0
          ) {
            handleRestartAfterComplete();
          }
          break;
        }
        case 'pause_timer': {
          if (current.status === 'running') {
            handlePause();
          }
          break;
        }
        case 'reset_timer': {
          handleReset();
          break;
        }
        case 'add_time': {
          const delta = Number(action.args.seconds ?? 0);
          if (!Number.isNaN(delta) && delta !== 0) {
            if (current.status === 'idle') {
              handleSetDuration(
                Math.max(
                  1,
                  Math.min(99 * 3600 + 3599, current.initialSeconds + delta)
                )
              );
            } else {
              handleAdjustRemaining(delta);
            }
          }
          break;
        }
        case 'stop_alarm': {
          if (current.status === 'completed') {
            handleStopAlarm();
          } else {
            stopAllSound();
          }
          break;
        }
        case 'set_sound_enabled': {
          handleUpdateSoundSettings({ enabled: Boolean(action.args.enabled) });
          break;
        }
      }
    }
  };

  const handleRequestNotifications = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const result = await Notification.requestPermission();
      setNotificationPermission(result);
    } catch {
      // Ignore permission rejection
    }
  }, []);

  const handleResetAppearance = useCallback(() => {
    setUiScale(100);
    setUiTransparency(0);
  }, []);

  const handleToggle24Hour = useCallback(() => {
    setUse24Hour((prev) => !prev);
  }, []);

  const handleCheckForUpdatesClick = useCallback(async () => {
    await runCheckForUpdates(false);
  }, [runCheckForUpdates]);

  const handleToggleSettingsSection = useCallback((id: SettingsDropdownId) => {
    setOpenSettingsSections((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  }, []);

  useEffect(() => {
    if (!isSettingsMenuOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (
        settingsDropdownRef.current?.contains(target) ||
        settingsButtonRef.current?.contains(target)
      ) {
        return;
      }
      setIsSettingsMenuOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsSettingsMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isSettingsMenuOpen]);

  // Sync Always-on-Top / Compact state if toggled from Windows Tray menu
  useEffect(() => {
    if (!isWindowsHost) return;
    const syncHostState = async () => {
      try {
        const res = await fetch('/api/windows/status');
        if (!res.ok) return;
        const data = (await res.json()) as {
          alwaysOnTop?: boolean;
          compactMode?: boolean;
          isMaximized?: boolean;
        } | null;
        if (!data) return;
        if (typeof data.alwaysOnTop === 'boolean') {
          setIsAlwaysOnTop(data.alwaysOnTop);
        }
        if (typeof data.compactMode === 'boolean') {
          setIsCompactMode(data.compactMode);
        }
        if (typeof data.isMaximized === 'boolean') {
          setIsWindowMaximized(data.isMaximized);
        }
      } catch {
        // Ignore
      }
    };
    window.addEventListener('focus', syncHostState);
    return () => window.removeEventListener('focus', syncHostState);
  }, [isWindowsHost]);

  // Clamp draggable compact corner position on viewport resize
  useEffect(() => {
    if (!isCompactMode || isWindowsHost) return;
    const clampPos = () => {
      setCompactPos((prev) => {
        const el = compactWrapperRef.current;
        const w = el ? el.offsetWidth : 356;
        const h = el ? el.offsetHeight : 230;
        const maxX = Math.max(12, window.innerWidth - w - 12);
        const maxY = Math.max(12, window.innerHeight - h - 12);
        if (!prev) {
          return { x: maxX, y: maxY };
        }
        return {
          x: Math.max(12, Math.min(maxX, prev.x)),
          y: Math.max(12, Math.min(maxY, prev.y)),
        };
      });
    };
    window.requestAnimationFrame(clampPos);
    window.addEventListener('resize', clampPos);
    return () => window.removeEventListener('resize', clampPos);
  }, [isCompactMode, isWindowsHost]);

  const handleToggleAlwaysOnTop = useCallback(async () => {
    const next = !isAlwaysOnTop;
    setIsAlwaysOnTop(next);
    if (isWindowsHost) {
      try {
        const res = await fetch('/api/windows/always-on-top', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: next }),
        });
        if (res.ok) {
          const data = (await res.json()) as { alwaysOnTop?: boolean };
          if (typeof data.alwaysOnTop === 'boolean') {
            setIsAlwaysOnTop(data.alwaysOnTop);
          }
        }
      } catch {
        // Ignore
      }
    }
  }, [isAlwaysOnTop, isWindowsHost]);

  const handleSetCompactMode = useCallback(
    async (compact: boolean) => {
      setIsSettingsMenuOpen(false);
      setIsMinimizedToTray(false);
      setIsCompactMode(compact);
      if (isWindowsHost) {
        try {
          const res = await fetch('/api/windows/window-mode', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ compact }),
          });
          if (res.ok) {
            const data = (await res.json()) as { compactMode?: boolean };
            if (typeof data.compactMode === 'boolean') {
              setIsCompactMode(data.compactMode);
            }
          }
        } catch {
          // Ignore
        }
      }
    },
    [isWindowsHost]
  );

  const handleMinimizeToTray = useCallback(async () => {
    setIsSettingsMenuOpen(false);
    if (isWindowsHost) {
      try {
        await fetch('/api/windows/tray', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'hide' }),
        });
      } catch {
        // Ignore
      }
    } else {
      setIsMinimizedToTray(true);
    }
  }, [isWindowsHost]);

  useEffect(() => {
    if (!isWindowsHost) return;
    const webview = (
      window as Window & {
        chrome?: {
          webview?: {
            addEventListener?: (
              type: string,
              listener: (ev: { data?: unknown }) => void
            ) => void;
            removeEventListener?: (
              type: string,
              listener: (ev: { data?: unknown }) => void
            ) => void;
          };
        };
      }
    ).chrome?.webview;
    if (!webview?.addEventListener) return;

    const handleHostMessage = (ev: { data?: unknown }) => {
      const payload = ev?.data as
        | {
            type?: string;
            isMaximized?: boolean;
            alwaysOnTop?: boolean;
            compactMode?: boolean;
          }
        | undefined;
      if (!payload || payload.type !== 'window-state') return;
      if (typeof payload.isMaximized === 'boolean') {
        setIsWindowMaximized(payload.isMaximized);
      }
      if (typeof payload.alwaysOnTop === 'boolean') {
        setIsAlwaysOnTop(payload.alwaysOnTop);
      }
      if (typeof payload.compactMode === 'boolean') {
        setIsCompactMode(payload.compactMode);
      }
    };

    webview.addEventListener('message', handleHostMessage);
    return () => {
      webview.removeEventListener?.('message', handleHostMessage);
    };
  }, [isWindowsHost]);

  const handleStartWindowDrag = useCallback(() => {
    if (!isWindowsHost) return;
    const webview = (
      window as Window & {
        chrome?: { webview?: { postMessage?: (msg: unknown) => void } };
      }
    ).chrome?.webview;
    if (webview?.postMessage) {
      webview.postMessage('drag-begin');
      return;
    }
    void fetch('/api/windows/drag-begin', { method: 'POST' }).catch(() => {
      // Ignore
    });
  }, [isWindowsHost]);

  const handleWindowAction = useCallback(
    async (action: 'minimize' | 'toggle-maximize' | 'close') => {
      setIsSettingsMenuOpen(false);
      if (isWindowsHost) {
        try {
          const res = await fetch('/api/windows/window-action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action }),
          });
          if (res.ok) {
            const data = (await res.json()) as { isMaximized?: boolean };
            if (typeof data.isMaximized === 'boolean') {
              setIsWindowMaximized(data.isMaximized);
            }
          }
        } catch {
          // Ignore
        }
        return;
      }

      if (action === 'minimize' || action === 'close') {
        setIsMinimizedToTray(true);
      } else if (action === 'toggle-maximize') {
        setIsWindowMaximized((prev) => !prev);
      }
    },
    [isWindowsHost]
  );

  const handleCompactPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isWindowsHost) return;
    const target = e.target as HTMLElement | null;
    if (!target?.closest('[data-compact-drag-handle="true"]')) return;
    const el = compactWrapperRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    compactDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCompactPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = compactDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const el = compactWrapperRef.current;
    const w = el ? el.offsetWidth : 356;
    const h = el ? el.offsetHeight : 230;
    const maxX = Math.max(12, window.innerWidth - w - 12);
    const maxY = Math.max(12, window.innerHeight - h - 12);
    const nextX = Math.max(12, Math.min(maxX, drag.originX + (e.clientX - drag.startX)));
    const nextY = Math.max(12, Math.min(maxY, drag.originY + (e.clientY - drag.startY)));
    setCompactPos({ x: nextX, y: nextY });
  };

  const handleCompactPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = compactDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    compactDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    if (compactPos) {
      try {
        localStorage.setItem(STORAGE_KEYS.compactCornerPos, JSON.stringify(compactPos));
      } catch {
        // Ignore
      }
    }
  };

  const hasUpdateAvailable = Boolean(
    updateCheckResult &&
      installedSha &&
      updateCheckResult.latestSha !== installedSha
  );

  const allPresets = useMemo(
    () => [...DEFAULT_TIMER_PRESETS, ...customPresets],
    [customPresets]
  );

  // Web Tray Minimized Bar (for browser preview; on Windows host window hides into System Tray)
  if (!isWindowsHost && isMinimizedToTray) {
    const activeSecs =
      activeTimer.status === 'idle'
        ? activeTimer.initialSeconds
        : Math.ceil(activeTimer.remainingMs / 1000);
    return (
      <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_#22354c_0%,_#171d25_55%,_#10151c_100%)] text-[#c7d5e0]">
        <div className="fixed bottom-4 right-4 z-50 rounded-md steam-panel border border-[#2a3f5a] shadow-2xl shadow-black/70 px-3.5 py-2.5 flex items-center gap-3">
          <img
            src="/assets/aistudio/TimeCore_Icon_ea425a8a.png"
            alt="TimeCore"
            className="w-6 h-6 rounded object-contain shrink-0 select-none pointer-events-none"
            draggable={false}
          />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">
              {activeTimer.label.trim() || 'TimeCore'}
            </p>
            <p
              className={`font-mono text-xs tabular-nums ${
                activeTimer.status === 'completed'
                  ? 'text-[#f06b55]'
                  : activeTimer.status === 'running'
                  ? 'text-[#66c0f4]'
                  : 'text-[#8f98a0]'
              }`}
            >
              {formatCompactDuration(activeSecs)}
              {activeTimer.status === 'completed' ? ' · Час вийшов' : ''}
            </p>
          </div>
          {activeTimer.status === 'completed' && (
            <button
              type="button"
              onClick={handleStopAlarm}
              className="px-2.5 py-1.5 rounded bg-[#cd412b] hover:bg-[#e04b33] text-white text-xs font-semibold cursor-pointer"
            >
              Стоп
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsMinimizedToTray(false)}
            aria-label="Розгорнути з трею"
            title="Розгорнути"
            className="min-h-[32px] px-2.5 py-1.5 rounded bg-[#2a475e] hover:bg-[#365c7a] border border-[#3d6c8d]/60 text-white text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Відкрити</span>
          </button>
        </div>
      </div>
    );
  }

  // Minimized Corner Interface Mode
  if (isCompactMode) {
    if (isWindowsHost) {
      return (
        <div className="min-h-screen bg-[#171d25] text-[#c7d5e0]">
          <CompactTimerWidget
            timers={timers}
            activeTimer={activeTimer}
            use24Hour={use24Hour}
            soundEnabled={soundSettings.enabled && soundSettings.volume > 0}
            isAlwaysOnTop={isAlwaysOnTop}
            isWindowsHost={true}
            onSelectTimer={handleSelectTimer}
            onStart={handleStart}
            onPause={handlePause}
            onResume={handleResume}
            onReset={handleReset}
            onStopAlarm={handleStopAlarm}
            onRestartAfterComplete={handleRestartAfterComplete}
            onAdjustRemaining={handleAdjustRemaining}
            onToggleSound={() =>
              handleUpdateSoundSettings({ enabled: !soundSettings.enabled })
            }
            onToggleAlwaysOnTop={handleToggleAlwaysOnTop}
            onMinimizeToTray={handleMinimizeToTray}
            onExpandToFull={() => void handleSetCompactMode(false)}
            onCloseWindow={() => void handleWindowAction('close')}
            onStartWindowDrag={isWindowsHost ? handleStartWindowDrag : undefined}
          />
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_#22354c_0%,_#171d25_55%,_#10151c_100%)] text-[#c7d5e0]">
        <div
          ref={compactWrapperRef}
          onPointerDown={handleCompactPointerDown}
          onPointerMove={handleCompactPointerMove}
          onPointerUp={handleCompactPointerUp}
          onPointerCancel={handleCompactPointerUp}
          style={
            compactPos
              ? { left: `${compactPos.x}px`, top: `${compactPos.y}px` }
              : { right: '16px', bottom: '16px' }
          }
          className="fixed z-50 touch-none"
        >
          <CompactTimerWidget
            timers={timers}
            activeTimer={activeTimer}
            use24Hour={use24Hour}
            soundEnabled={soundSettings.enabled && soundSettings.volume > 0}
            isAlwaysOnTop={isAlwaysOnTop}
            isWindowsHost={false}
            onSelectTimer={handleSelectTimer}
            onStart={handleStart}
            onPause={handlePause}
            onResume={handleResume}
            onReset={handleReset}
            onStopAlarm={handleStopAlarm}
            onRestartAfterComplete={handleRestartAfterComplete}
            onAdjustRemaining={handleAdjustRemaining}
            onToggleSound={() =>
              handleUpdateSoundSettings({ enabled: !soundSettings.enabled })
            }
            onToggleAlwaysOnTop={handleToggleAlwaysOnTop}
            onMinimizeToTray={handleMinimizeToTray}
            onExpandToFull={() => void handleSetCompactMode(false)}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen bg-[radial-gradient(ellipse_at_top,_#22354c_0%,_#171d25_55%,_#10151c_100%)] text-[#c7d5e0]"
    >
      {/* Steam Desktop Client Top Bar (Frameless Drag & Controls Area) */}
      <header
        onMouseDown={(e) => {
          if (!isWindowsHost || e.button !== 0) return;
          if ((e.target as HTMLElement)?.closest('button, a, input, select')) {
            return;
          }
          handleStartWindowDrag();
        }}
        onDoubleClick={(e) => {
          if (!isWindowsHost) return;
          if ((e.target as HTMLElement)?.closest('button, a, input, select')) {
            return;
          }
          void handleWindowAction('toggle-maximize');
        }}
        style={{ backgroundColor: 'rgba(23, 26, 33, var(--steam-panel-alpha))' }}
        className={`backdrop-blur-md border-b border-[#2a3f5a]/70 sticky top-0 z-40 select-none ${
          isWindowsHost ? 'app-drag-region cursor-grab active:cursor-grabbing' : ''
        }`}
      >
        <div
          className={`${
            isWindowMaximized ? 'max-w-5xl' : 'max-w-[740px]'
          } mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 relative transition-[max-width] duration-200`}
        >
          {/* Zone 1: Brand Logo */}
          <a
            href="#clock-section"
            onClick={(e) => {
              e.preventDefault();
              setIsSettingsMenuOpen(false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-label="TimeCore"
            title="TimeCore"
            className={`flex items-center shrink-0 rounded-lg overflow-hidden border border-[#2a3f5a]/70 bg-[#070c14] shadow-sm hover:border-[#66c0f4]/60 transition-colors ${
              isWindowsHost ? 'app-no-drag' : ''
            }`}
          >
            <img
              src="/assets/aistudio/_DB34183F-15B6-43E1-BBA0-16610BDCE2EC__f26b6e24.png"
              alt="TimeCore"
              className="h-12 w-auto object-contain block select-none pointer-events-none"
              draggable={false}
            />
          </a>

          {/* Zone 2: Sound + Pin + Compact + Tray + Settings Icon */}
          <div
            className={`flex items-center gap-2 shrink-0 ${
              isWindowsHost ? 'app-no-drag' : ''
            }`}
          >
            <button
              type="button"
              onClick={() =>
                handleUpdateSoundSettings({ enabled: !soundSettings.enabled })
              }
              aria-label={
                soundSettings.enabled ? 'Вимкнути звук' : 'Увімкнути звук'
              }
              title={soundSettings.enabled ? 'Вимкнути звук' : 'Увімкнути звук'}
              className={`min-h-[38px] px-3 py-1.5 rounded text-xs font-medium flex items-center gap-2 border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                soundSettings.enabled
                  ? 'bg-[#2a475e]/80 hover:bg-[#365c7a] border-[#3d6c8d]/60 text-[#66c0f4] hover:text-white'
                  : 'bg-[#1e252e] hover:bg-[#27303c] border-[#2e3846] text-[#8f98a0] hover:text-[#c7d5e0]'
              }`}
            >
              {soundSettings.enabled ? (
                <>
                  <Volume2 className="w-4 h-4" />
                  <span className="hidden sm:inline">Звук увімк.</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-4 h-4" />
                  <span className="hidden sm:inline">Без звуку</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleToggleAlwaysOnTop()}
              aria-label={
                isAlwaysOnTop
                  ? 'Відкріпити поверх всіх вікон'
                  : 'Закріпити поверх всіх вікон'
              }
              aria-pressed={isAlwaysOnTop}
              title={
                isAlwaysOnTop
                  ? 'Відкріпити поверх всіх вікон'
                  : 'Закріпити поверх всіх вікон'
              }
              className={`w-[38px] h-[38px] rounded flex items-center justify-center border transition-colors shrink-0 cursor-pointer ${
                isAlwaysOnTop
                  ? 'bg-[#2a475e] border-[#66c0f4]/80 text-[#66c0f4]'
                  : 'bg-[#1e252e] hover:bg-[#27303c] border-[#2e3846] text-[#c7d5e0] hover:text-white'
              }`}
            >
              {isAlwaysOnTop ? (
                <Pin className="w-4 h-4" />
              ) : (
                <PinOff className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleSetCompactMode(true)}
              aria-label="Мінімізувати інтерфейс"
              title="Мінімізувати інтерфейс у компактне вікно"
              className="w-[38px] h-[38px] rounded flex items-center justify-center bg-[#1e252e] hover:bg-[#27303c] border border-[#2e3846] text-[#c7d5e0] hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <Minimize2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => void handleMinimizeToTray()}
              aria-label="Згорнути в трей"
              title="Згорнути в трей"
              className="w-[38px] h-[38px] rounded flex items-center justify-center bg-[#1e252e] hover:bg-[#27303c] border border-[#2e3846] text-[#c7d5e0] hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <ArrowDownToLine className="w-4 h-4" />
            </button>

            <button
              ref={settingsButtonRef}
              type="button"
              onClick={() => setIsSettingsMenuOpen((prev) => !prev)}
              aria-label="Налаштування"
              aria-expanded={isSettingsMenuOpen}
              aria-controls="top-settings-dropdown"
              title="Налаштування"
              className={`relative w-[38px] h-[38px] rounded flex items-center justify-center border transition-colors shrink-0 cursor-pointer ${
                isSettingsMenuOpen
                  ? 'bg-[#2a475e] border-[#66c0f4]/70 text-white'
                  : 'bg-[#1e252e] hover:bg-[#27303c] border-[#2e3846] text-[#c7d5e0] hover:text-white'
              }`}
            >
              <Settings
                className={`w-4 h-4 transition-transform duration-300 ${
                  isSettingsMenuOpen ? 'rotate-45 text-[#66c0f4]' : ''
                }`}
              />
              {hasUpdateAvailable && (
                <span
                  className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#8ed629]"
                  aria-hidden="true"
                />
              )}
            </button>

            <span
              className="w-px h-5 bg-[#2a3f5a]/80 mx-0.5 shrink-0"
              aria-hidden="true"
            />

            <button
              type="button"
              onClick={() => void handleWindowAction('minimize')}
              aria-label="Згорнути вікно"
              title="Згорнути"
              className="w-[34px] h-[38px] rounded flex items-center justify-center bg-[#1e252e] hover:bg-[#27303c] border border-[#2e3846] text-[#c7d5e0] hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => void handleWindowAction('toggle-maximize')}
              aria-label={isWindowMaximized ? 'Відновити розмір' : 'Розгорнути'}
              title={isWindowMaximized ? 'Відновити розмір' : 'Розгорнути'}
              className="w-[34px] h-[38px] rounded flex items-center justify-center bg-[#1e252e] hover:bg-[#27303c] border border-[#2e3846] text-[#c7d5e0] hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              {isWindowMaximized ? (
                <Copy className="w-3.5 h-3.5" />
              ) : (
                <Square className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleWindowAction('close')}
              aria-label="Закрити програму"
              title="Закрити"
              className="w-[34px] h-[38px] rounded flex items-center justify-center bg-[#1e252e] hover:bg-[#cd412b] border border-[#2e3846] hover:border-[#cd412b] text-[#c7d5e0] hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Smoothly Dropping Top-Right Settings Panel */}
          <AnimatePresence>
            {isSettingsMenuOpen && (
              <motion.div
                key="settings-backdrop"
                aria-hidden="true"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.24, ease: 'easeOut' }}
                onClick={() => setIsSettingsMenuOpen(false)}
                className="fixed inset-0 top-16 bg-black/35 backdrop-blur-[1.5px] z-30"
              />
            )}
            {isSettingsMenuOpen && (
              <motion.div
                key="settings-panel"
                id="top-settings-dropdown"
                ref={settingsDropdownRef}
                initial={{
                  opacity: 0,
                  y: -14,
                  clipPath: 'inset(0% 0% 100% 0% round 6px)',
                }}
                animate={{
                  opacity: 1,
                  y: 0,
                  clipPath: 'inset(0% 0% 0% 0% round 6px)',
                }}
                exit={{
                  opacity: 0,
                  y: -10,
                  clipPath: 'inset(0% 0% 100% 0% round 6px)',
                }}
                transition={{
                  duration: 0.34,
                  ease: [0.16, 1, 0.3, 1],
                }}
                style={{ transformOrigin: 'top right' }}
                className="absolute right-4 sm:right-6 top-[calc(100%+0.5rem)] w-[calc(100vw-2rem)] sm:w-[620px] max-h-[calc(100vh-5.5rem)] overflow-y-auto rounded-md shadow-2xl shadow-black/70 z-40 will-change-[transform,opacity,clip-path]"
              >
                <SettingsDropdownPanel
                  openSections={openSettingsSections}
                  onToggleSection={handleToggleSettingsSection}
                  onClose={() => setIsSettingsMenuOpen(false)}
                  presets={allPresets}
                  activeDurationSeconds={activeTimer.initialSeconds}
                  isTimerRunning={
                    activeTimer.status === 'running' ||
                    activeTimer.status === 'paused'
                  }
                  onSelectPreset={handleSelectPreset}
                  onAddCustomPreset={handleAddCustomPreset}
                  onDeleteCustomPreset={handleDeleteCustomPreset}
                  soundSettings={soundSettings}
                  customSoundMeta={customSoundMeta}
                  previewingPresetId={previewingPresetId}
                  notificationPermission={notificationPermission}
                  onUpdateSoundSettings={handleUpdateSoundSettings}
                  onToggleTestSound={handleToggleTestSound}
                  onUploadCustomMp3={handleUploadCustomMp3}
                  onDeleteCustomMp3={handleDeleteCustomMp3}
                  onRequestNotifications={handleRequestNotifications}
                  uiScale={uiScale}
                  uiTransparency={uiTransparency}
                  onChangeScale={setUiScale}
                  onChangeTransparency={setUiTransparency}
                  onResetAppearance={handleResetAppearance}
                  appVersion={appVersion}
                  autoUpdateEnabled={autoUpdateEnabled}
                  installedSha={installedSha}
                  isCheckingUpdate={isCheckingUpdate}
                  isUpdatingApp={isUpdatingApp}
                  updateCheckResult={updateCheckResult}
                  updateStatusMessage={updateStatusMessage}
                  updateError={updateError}
                  hasUpdateAvailable={hasUpdateAvailable}
                  onToggleAutoUpdate={handleToggleAutoUpdate}
                  onCheckForUpdates={handleCheckForUpdatesClick}
                  onApplyUpdate={handleApplyUpdate}
                  isWindowsHost={isWindowsHost}
                  autostartEnabled={autostartEnabled}
                  autostartLoading={autostartLoading}
                  githubRepo={LOCKED_GITHUB_REPO_SLUG}
                  githubBranch={githubBranch}
                  onToggleLiveAutostart={handleToggleLiveAutostart}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </header>

      {/* Main Steam Client Workspace */}
      <main
        className={`${
          isWindowMaximized ? 'max-w-5xl' : 'max-w-[740px]'
        } mx-auto px-4 sm:px-6 py-5 sm:py-6 flex flex-col gap-5 transition-[max-width] duration-200`}
      >
        <LiveClockCard
          use24Hour={use24Hour}
          onToggle24Hour={handleToggle24Hour}
        />

        <CountdownInstrument
          timers={timers}
          activeTimerId={activeTimer.id}
          slideDirection={slideDirection}
          use24Hour={use24Hour}
          soundEnabled={soundSettings.enabled && soundSettings.volume > 0}
          quickAddOptions={quickAddOptions}
          onSelectTimer={handleSelectTimer}
          onAddTimer={handleAddTimer}
          onDeleteTimer={handleDeleteTimer}
          onSetDuration={handleSetDuration}
          onAdjustRemaining={handleAdjustRemaining}
          onStart={handleStart}
          onPause={handlePause}
          onResume={handleResume}
          onReset={handleReset}
          onStopAlarm={handleStopAlarm}
          onRestartAfterComplete={handleRestartAfterComplete}
          onExecuteAssistantActions={handleExecuteAssistantActions}
          onAddQuickAddOption={handleAddQuickAddOption}
          onUpdateQuickAddOption={handleUpdateQuickAddOption}
          onDeleteQuickAddOption={handleDeleteQuickAddOption}
          onResetQuickAddOptions={handleResetQuickAddOptions}
          stopwatchStatus={stopwatchStatus}
          stopwatchElapsedMs={stopwatchElapsedMs}
          stopwatchLaps={stopwatchLaps}
          onStopwatchStart={handleStopwatchStart}
          onStopwatchPause={handleStopwatchPause}
          onStopwatchResume={handleStopwatchResume}
          onStopwatchLap={handleStopwatchLap}
          onStopwatchReset={handleStopwatchReset}
        />
      </main>
    </div>
  );
}
