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
  X,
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
  onCloseWindow?: () => void;
  onStartWindowDrag?: () => void;
}

const MINI_TICKS = Array.from({ length: 36 }, (_, i) => {
  const angle = (i * 10 * Math.PI) / 180;
  const isMajor = i % 3 === 0;
  const r1 = isMajor ? 77 : 79;
  const r2 = 82;
  return {
    key: i,
    x1: 90 + r1 * Math.cos(angle),
    y1: 90 + r1 * Math.sin(angle),
    x2: 90 + r2 * Math.cos(angle),
    y2: 90 + r2 * Math.sin(angle),
    isMajor,
  };
});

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
  onCloseWindow,
  onStartWindowDrag,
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

  const radius = 69;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progressRatio);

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
          ? 'w-full min-h-screen rounded-none'
          : 'w-[348px] max-w-[calc(100vw-1.5rem)] rounded-md border border-[#2a3f5a] shadow-2xl shadow-black/70 overflow-hidden'
      }`}
    >
      {/* Compact Header & Drag Handle */}
      <div
        data-compact-drag-handle="true"
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          if ((e.target as HTMLElement)?.closest('button')) return;
          onStartWindowDrag?.();
        }}
        className={`px-3 py-2 border-b border-[#2a3f5a]/80 bg-[#171a21]/95 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing ${
          isWindowsHost ? 'app-drag-region' : ''
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripHorizontal
            className="w-3.5 h-3.5 text-[#5c6874] shrink-0"
            aria-hidden="true"
          />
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
          className={`flex items-center gap-1 shrink-0 ${
            isWindowsHost ? 'app-no-drag' : ''
          }`}
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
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

          {onCloseWindow && (
            <button
              type="button"
              onClick={onCloseWindow}
              aria-label="Закрити"
              title="Закрити"
              className="w-7 h-7 rounded flex items-center justify-center bg-[#1e252e] hover:bg-[#cd412b] border border-[#2e3846] hover:border-[#cd412b] text-[#8f98a0] hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Multi-timer Switcher (when multiple timers exist) */}
      {hasMultiple && (
        <div className="px-3 py-1 bg-[#121923]/75 border-b border-[#233346]/70 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => stepTimer(-1)}
            aria-label="Попередній таймер"
            className="w-6 h-6 rounded flex items-center justify-center text-[#8f98a0] hover:text-white hover:bg-[#233a51] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-medium text-[#b8bcbf] truncate">
            {timerName} ({activeIndex + 1}/{timers.length})
          </span>
          <button
            type="button"
            onClick={() => stepTimer(1)}
            aria-label="Наступний таймер"
            className="w-6 h-6 rounded flex items-center justify-center text-[#8f98a0] hover:text-white hover:bg-[#233a51] transition-colors cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Scaled-Down Circular Steam Gauge + Controls */}
      <div className="px-3.5 py-3 flex-1 flex flex-col items-center justify-center">
        <div className="relative w-40 h-40 flex items-center justify-center">
          <svg
            viewBox="0 0 180 180"
            className="w-full h-full -rotate-90"
            aria-hidden="true"
          >
            {/* Recessed inner bezel */}
            <circle cx="90" cy="90" r="84" fill="#0e141b" />

            {/* Graduation ticks */}
            {MINI_TICKS.map((tick) => (
              <line
                key={tick.key}
                x1={tick.x1}
                y1={tick.y1}
                x2={tick.x2}
                y2={tick.y2}
                stroke={tick.isMajor ? '#3d6c8d' : '#233346'}
                strokeWidth={tick.isMajor ? 1.5 : 0.9}
                strokeLinecap="round"
              />
            ))}

            {/* Track circle */}
            <circle
              cx="90"
              cy="90"
              r={radius}
              fill="none"
              stroke="#1e2a38"
              strokeWidth="6"
            />

            {/* Progress arc */}
            <circle
              cx="90"
              cy="90"
              r={radius}
              fill="none"
              stroke={
                activeTimer.status === 'completed'
                  ? '#cd412b'
                  : activeTimer.status === 'idle'
                  ? '#1a9fff'
                  : progressRatio <= 1 / 12
                  ? '#f97316'
                  : progressRatio <= 0.25
                  ? '#facc15'
                  : '#66c0f4'
              }
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              style={{
                transition:
                  activeTimer.status === 'running'
                    ? 'stroke-dashoffset 120ms linear, stroke 200ms ease'
                    : 'stroke-dashoffset 220ms cubic-bezier(0.16, 1, 0.3, 1), stroke 200ms ease',
              }}
            />
          </svg>

          {/* Center Readout inside Circular Gauge */}
          <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
            {activeTimer.label.trim() && (
              <span className="mb-0.5 text-[10px] font-medium text-[#66c0f4] max-w-[108px] truncate">
                {activeTimer.label.trim()}
              </span>
            )}
            <div
              className={`font-mono text-2xl font-semibold tracking-tight tabular-nums leading-none ${
                activeTimer.status === 'completed'
                  ? 'text-[#f06b55]'
                  : 'text-white'
              }`}
            >
              {formatDuration(displaySeconds)}
            </div>
            <span className="mt-1 text-[10px] text-[#8f98a0]">
              {activeTimer.status === 'running' && (
                <span className="text-[#66c0f4]">Активний</span>
              )}
              {activeTimer.status === 'paused' && (
                <span className="text-[#e5a93c]">Пауза</span>
              )}
              {activeTimer.status === 'completed' && (
                <span className="text-[#f06b55]">Час вийшов</span>
              )}
              {activeTimer.status === 'idle' && 'Готовий'}
            </span>
          </div>
        </div>

        {/* Non-overlapping Control Row */}
        <div className="mt-3 w-full grid grid-cols-3 gap-2">
          {activeTimer.status === 'idle' && (
            <button
              type="button"
              onClick={onStart}
              disabled={activeTimer.initialSeconds <= 0}
              className="min-h-[36px] px-2 py-1.5 rounded bg-[#5c7e10] hover:bg-[#6e9614] disabled:opacity-45 text-white text-xs font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 shrink-0" />
              <span>Старт</span>
            </button>
          )}

          {activeTimer.status === 'running' && (
            <button
              type="button"
              onClick={onPause}
              className="min-h-[36px] px-2 py-1.5 rounded bg-[#2a475e] hover:bg-[#365c7a] border border-[#3d6c8d]/60 text-white text-xs font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5 shrink-0" />
              <span>Пауза</span>
            </button>
          )}

          {activeTimer.status === 'paused' && (
            <button
              type="button"
              onClick={onResume}
              className="min-h-[36px] px-2 py-1.5 rounded bg-[#5c7e10] hover:bg-[#6e9614] text-white text-xs font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 shrink-0" />
              <span>Далі</span>
            </button>
          )}

          {activeTimer.status === 'completed' && (
            <button
              type="button"
              onClick={onStopAlarm}
              className="min-h-[36px] px-2 py-1.5 rounded bg-[#cd412b] hover:bg-[#e04b33] text-white text-xs font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Стоп</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onAdjustRemaining(60)}
            className="min-h-[36px] px-2 py-1.5 rounded bg-[#141c26] hover:bg-[#233a51] border border-[#2a3f5a] text-[#66c0f4] hover:text-white text-xs font-medium flex items-center justify-center transition-colors whitespace-nowrap cursor-pointer"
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
            className="min-h-[36px] px-2 py-1.5 rounded bg-[#141c26] hover:bg-[#27303c] border border-[#2a3f5a] text-[#c7d5e0] hover:text-white text-xs font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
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
