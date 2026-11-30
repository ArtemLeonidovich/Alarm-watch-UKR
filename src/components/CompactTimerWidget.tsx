import { memo, useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ChevronLeft,
  ChevronRight,
  GripHorizontal,
  Maximize2,
  Pause,
  Pin,
  PinOff,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CountdownTimerItem, formatDuration } from '../types/timer';

interface CompactTimerWidgetProps {
  timers: CountdownTimerItem[];
  activeTimer: CountdownTimerItem;
  use24Hour: boolean;
  soundEnabled: boolean;
  isAlwaysOnTop: boolean;
  isWindowsHost: boolean;
  onSelectTimer: (id: string, directionHint: number) => void;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
  onStopAlarm: () => void;
  onRestartAfterComplete: () => void;
  onAdjustRemaining: (deltaSeconds: number) => void;
  onToggleSound: () => void;
  onToggleAlwaysOnTop: () => void;
  onMinimizeToTray: () => void;
  onExpandToFull: () => void;
}

export const CompactTimerWidget = memo(function CompactTimerWidget({
  timers,
  activeTimer,
  use24Hour,
  soundEnabled,
  isAlwaysOnTop,
  isWindowsHost,
  onSelectTimer,
  onStart,
  onPause,
  onResume,
  onReset,
  onStopAlarm,
  onRestartAfterComplete,
  onAdjustRemaining,
  onToggleSound,
  onToggleAlwaysOnTop,
  onMinimizeToTray,
  onExpandToFull,
}: CompactTimerWidgetProps) {
  const [nowEpochSec, setNowEpochSec] = useState<number>(() =>
    Math.floor(Date.now() / 1000)
  );

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowEpochSec(Math.floor(Date.now() / 1000));
    }, 500);
    return () => window.clearInterval(interval);
  }, []);

  const now = new Date(nowEpochSec * 1000);
  const rawHours = now.getHours();
  const displayHours = use24Hour ? rawHours : rawHours % 12 || 12;
  const liveTimeStr = `${String(displayHours).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

  const activeIndex = Math.max(
    0,
    timers.findIndex((t) => t.id === activeTimer.id)
  );
  const hasMultiple = timers.length > 1;
  const displaySeconds =
    activeTimer.status === 'idle'
      ? activeTimer.initialSeconds
      : Math.ceil(activeTimer.remainingMs / 1000);

  const totalMs = Math.max(1000, activeTimer.initialSeconds * 1000);
  const progressRatio =
    activeTimer.status === 'idle'
      ? 1
      : activeTimer.status === 'completed'
      ? 0
      : Math.max(0, Math.min(1, activeTimer.remainingMs / totalMs));

  const timerName =
    activeTimer.label.trim() || `Таймер ${activeIndex + 1}`;

  const stepTimer = (dir: -1 | 1) => {
    if (!hasMultiple) return;
    const nextIdx = (activeIndex + dir + timers.length) % timers.length;
    onSelectTimer(timers[nextIdx].id, dir);
  };

  return (
    <section
      aria-label="Мінімізований інтерфейс Хронометр"
      className={`steam-panel text-[#c7d5e0] flex flex-col justify-between select-none ${
        isWindowsHost
          ? 'w-full min-h-screen rounded-none border-0'
          : 'w-[356px] max-w-[calc(100vw-1.5rem)] rounded-md border border-[#2a3f5a] shadow-2xl shadow-black/70 overflow-hidden'
      }`}
    >
      {/* Compact Header Strip */}
      <div
        data-compact-drag-handle={!isWindowsHost ? 'true' : undefined}
        className={`px-3 py-2 border-b border-[#2a3f5a]/80 bg-[#171a21]/90 flex items-center justify-between gap-2 ${
          !isWindowsHost ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {!isWindowsHost && (
            <GripHorizontal
              className="w-3.5 h-3.5 text-[#5c6874] shrink-0"
              aria-hidden="true"
            />
          )}
          <span className="font-mono text-xs font-semibold tabular-nums text-[#66c0f4] shrink-0">
            {liveTimeStr}
          </span>
          <span className="text-[#3d546e]" aria-hidden="true">
            ·
          </span>
          <span className="text-xs font-medium text-[#e2e8f0] truncate">
            {timerName}
          </span>
        </div>

        <div
          className="flex items-center gap-1 shrink-0"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Вимкнути звук' : 'Увімкнути звук'}
            title={soundEnabled ? 'Вимкнути звук' : 'Увімкнути звук'}
            className={`w-7 h-7 rounded flex items-center justify-center border transition-colors cursor-pointer ${
              soundEnabled
                ? 'bg-[#2a475e]/75 border-[#3d6c8d]/60 text-[#66c0f4] hover:text-white'
                : 'bg-[#1e252e] border-[#2e3846] text-[#8f98a0] hover:text-white'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleAlwaysOnTop}
            aria-label={
              isAlwaysOnTop
                ? 'Відкріпити поверх вікон'
                : 'Закріпити поверх всіх вікон'
            }
            aria-pressed={isAlwaysOnTop}
            title={
              isAlwaysOnTop
                ? 'Відкріпити поверх вікон'
                : 'Закріпити поверх всіх вікон'
            }
            className={`w-7 h-7 rounded flex items-center justify-center border transition-colors cursor-pointer ${
              isAlwaysOnTop
                ? 'bg-[#2a475e] border-[#66c0f4]/80 text-[#66c0f4]'
                : 'bg-[#1e252e] border-[#2e3846] text-[#8f98a0] hover:text-white'
            }`}
          >
            {isAlwaysOnTop ? (
              <Pin className="w-3.5 h-3.5" />
            ) : (
              <PinOff className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onMinimizeToTray}
            aria-label="Згорнути в трей"
            title="Згорнути в трей"
            className="w-7 h-7 rounded flex items-center justify-center bg-[#1e252e] hover:bg-[#27303c] border border-[#2e3846] text-[#8f98a0] hover:text-white transition-colors cursor-pointer"
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onExpandToFull}
            aria-label="Розгорнути повний інтерфейс"
            title="Розгорнути повний інтерфейс"
            className="w-7 h-7 rounded flex items-center justify-center bg-[#1e252e] hover:bg-[#2a475e] border border-[#2e3846] hover:border-[#66c0f4]/60 text-[#c7d5e0] hover:text-white transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Multi-timer Switcher (when multiple timers exist) */}
      {hasMultiple && (
        <div className="px-3 py-1.5 bg-[#121923]/75 border-b border-[#233346]/70 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => stepTimer(-1)}
            aria-label="Попередній таймер"
            className="w-7 h-6 rounded flex items-center justify-center text-[#8f98a0] hover:text-white hover:bg-[#233a51] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-[11px] font-medium text-[#b8bcbf] truncate">
            {timerName} ({activeIndex + 1}/{timers.length})
          </span>
          <button
            type="button"
            onClick={() => stepTimer(1)}
            aria-label="Наступний таймер"
            className="w-7 h-6 rounded flex items-center justify-center text-[#8f98a0] hover:text-white hover:bg-[#233a51] transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Countdown Readout & Unclipped Control Row */}
      <div className="px-3.5 py-3.5 flex-1 flex flex-col justify-center">
        <div className="text-center">
          <div
            className={`font-mono text-4xl font-semibold tracking-tight tabular-nums leading-none ${
              activeTimer.status === 'completed'
                ? 'text-[#f06b55]'
                : activeTimer.status === 'running'
                ? 'text-white'
                : activeTimer.status === 'paused'
                ? 'text-[#e5a93c]'
                : 'text-[#e2e8f0]'
            }`}
          >
            {formatDuration(displaySeconds)}
          </div>

          <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#0e141b] overflow-hidden border border-[#233346]/60">
            <div
              style={{ width: `${Math.round(progressRatio * 100)}%` }}
              className={`h-full transition-all duration-150 ${
                activeTimer.status === 'completed'
                  ? 'bg-[#cd412b]'
                  : activeTimer.status === 'paused'
                  ? 'bg-[#e5a93c]'
                  : 'bg-[#66c0f4]'
              }`}
            />
          </div>
        </div>

        {/* Non-overlapping Primary Actions */}
        <div className="mt-3.5 grid grid-cols-3 gap-2">
          {activeTimer.status === 'idle' && (
            <button
              type="button"
              onClick={onStart}
              disabled={activeTimer.initialSeconds <= 0}
              className="col-span-1 min-h-[38px] px-2.5 py-1.5 rounded bg-[#5c7e10] hover:bg-[#6e9614] disabled:opacity-45 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 shrink-0" />
              <span>Старт</span>
            </button>
          )}

          {activeTimer.status === 'running' && (
            <button
              type="button"
              onClick={onPause}
              className="col-span-1 min-h-[38px] px-2.5 py-1.5 rounded bg-[#2a475e] hover:bg-[#365c7a] border border-[#3d6c8d]/60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5 shrink-0" />
              <span>Пауза</span>
            </button>
          )}

          {activeTimer.status === 'paused' && (
            <button
              type="button"
              onClick={onResume}
              className="col-span-1 min-h-[38px] px-2.5 py-1.5 rounded bg-[#5c7e10] hover:bg-[#6e9614] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 shrink-0" />
              <span>Далі</span>
            </button>
          )}

          {activeTimer.status === 'completed' && (
            <button
              type="button"
              onClick={onStopAlarm}
              className="col-span-1 min-h-[38px] px-2.5 py-1.5 rounded bg-[#cd412b] hover:bg-[#e04b33] text-white text-xs font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Стоп</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onAdjustRemaining(60)}
            className="min-h-[38px] px-2.5 py-1.5 rounded bg-[#141c26] hover:bg-[#233a51] border border-[#2a3f5a] text-[#66c0f4] hover:text-white text-xs font-medium flex items-center justify-center transition-colors whitespace-nowrap cursor-pointer"
          >
            +1 хв
          </button>

          <button
            type="button"
            onClick={
              activeTimer.status === 'completed'
                ? onRestartAfterComplete
                : onReset
            }
            className="min-h-[38px] px-2.5 py-1.5 rounded bg-[#141c26] hover:bg-[#27303c] border border-[#2a3f5a] text-[#c7d5e0] hover:text-white text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>
              {activeTimer.status === 'completed' ? 'Ще раз' : 'Скинути'}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
});
