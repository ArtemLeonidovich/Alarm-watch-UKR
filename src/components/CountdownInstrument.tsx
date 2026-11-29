import { useRef, useState } from 'react';
import {
  BellRing,
  Check,
  ChevronLeft,
  ChevronRight,
  Mic,
  Minus,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  CountdownTimerItem,
  QuickAddOption,
  formatCompactDuration,
  formatDuration,
  splitSeconds,
} from '../types/timer';
import { unlockVoicePlayback } from '../utils/voiceRecorder';
import {
  AssistantClientAction,
  GeminiVoiceAssistantBar,
} from './GeminiVoiceAssistantBar';

interface CountdownInstrumentProps {
  timers: CountdownTimerItem[];
  activeTimerId: string;
  slideDirection: number;
  use24Hour: boolean;
  soundEnabled: boolean;
  quickAddOptions: QuickAddOption[];
  onSelectTimer: (id: string, directionHint?: number) => void;
  onAddTimer: () => void;
  onDeleteTimer: (id: string) => void;
  onLabelChange: (label: string) => void;
  onSetDuration: (seconds: number) => void;
  onAdjustRemaining: (deltaSeconds: number) => void;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
  onStopAlarm: () => void;
  onRestartAfterComplete: () => void;
  onExecuteAssistantActions: (actions: AssistantClientAction[]) => void;
  onAddQuickAddOption: (label: string, deltaSeconds: number) => void;
  onUpdateQuickAddOption: (id: string, label: string, deltaSeconds: number) => void;
  onDeleteQuickAddOption: (id: string) => void;
  onResetQuickAddOptions: () => void;
}

const FINISH_TIME_24H = new Intl.DateTimeFormat('uk-UA', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

const FINISH_TIME_12H = new Intl.DateTimeFormat('uk-UA', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
});

const GAUGE_TICKS = Array.from({ length: 60 }, (_, idx) => {
  const angle = (idx * 6 * Math.PI) / 180;
  const isMajor = idx % 5 === 0;
  const r1 = isMajor ? 136 : 139;
  const r2 = 143;
  return {
    key: idx,
    x1: 144 + r1 * Math.cos(angle),
    y1: 144 + r1 * Math.sin(angle),
    x2: 144 + r2 * Math.cos(angle),
    y2: 144 + r2 * Math.sin(angle),
    isMajor,
  };
});

function buildAutoQuickLabel(h: number, m: number, s: number): string {
  const parts: string[] = [];
  if (h > 0) parts.push(`${h} год`);
  if (m > 0) parts.push(`${m} хв`);
  if (s > 0) parts.push(`${s} сек`);
  return parts.length > 0 ? `+${parts.join(' ')}` : '+0 сек';
}

export function CountdownInstrument({
  timers,
  activeTimerId,
  slideDirection,
  use24Hour,
  soundEnabled,
  quickAddOptions,
  onSelectTimer,
  onAddTimer,
  onDeleteTimer,
  onLabelChange,
  onSetDuration,
  onAdjustRemaining,
  onStart,
  onPause,
  onResume,
  onReset,
  onStopAlarm,
  onRestartAfterComplete,
  onExecuteAssistantActions,
  onAddQuickAddOption,
  onUpdateQuickAddOption,
  onDeleteQuickAddOption,
  onResetQuickAddOptions,
}: CountdownInstrumentProps) {
  const prefersReducedMotion = useReducedMotion();

  const activeIndex = Math.max(
    0,
    timers.findIndex((t) => t.id === activeTimerId)
  );
  const activeTimer = timers[activeIndex] ?? timers[0];
  const { status, initialSeconds, remainingMs, label: timerLabel } = activeTimer;

  const [isVoiceOpen, setIsVoiceOpen] = useState(false);
  const [isVoiceListening, setIsVoiceListening] = useState(false);
  const [voiceTriggerNonce, setVoiceTriggerNonce] = useState(0);

  const [isEditingQuickAdd, setIsEditingQuickAdd] = useState(false);
  const [quickAddFormMode, setQuickAddFormMode] = useState<'closed' | 'add' | 'edit'>('closed');
  const [editingQuickAddId, setEditingQuickAddId] = useState<string | null>(null);
  const [qaLabel, setQaLabel] = useState('');
  const [qaHours, setQaHours] = useState(0);
  const [qaMinutes, setQaMinutes] = useState(2);
  const [qaSeconds, setQaSeconds] = useState(0);
  const [qaError, setQaError] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastWheelNavRef = useRef<number>(0);
  const [cursorEdge, setCursorEdge] = useState<'left' | 'right' | 'center'>('center');
  const [cursorParallaxX, setCursorParallaxX] = useState<number>(0);

  const hasMultipleTimers = timers.length > 1;

  const stepTimerWindow = (delta: -1 | 1) => {
    if (timers.length <= 1) return;
    const nextIdx = (activeIndex + delta + timers.length) % timers.length;
    onSelectTimer(timers[nextIdx].id, delta);
  };

  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!hasMultipleTimers || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));

    if (relX < 0.24) {
      if (cursorEdge !== 'left') setCursorEdge('left');
    } else if (relX > 0.76) {
      if (cursorEdge !== 'right') setCursorEdge('right');
    } else if (cursorEdge !== 'center') {
      setCursorEdge('center');
    }

    if (!prefersReducedMotion) {
      const nextParallax = Math.round((0.5 - relX) * 10);
      if (nextParallax !== cursorParallaxX) {
        setCursorParallaxX(nextParallax);
      }
    }
  };

  const handleStageMouseLeave = () => {
    setCursorEdge('center');
    setCursorParallaxX(0);
    pointerStartRef.current = null;
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasMultipleTimers) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, a, select, textarea, label')) {
      pointerStartRef.current = null;
      return;
    }
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasMultipleTimers || !pointerStartRef.current) return;
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      stepTimerWindow(dx < 0 ? 1 : -1);
      return;
    }

    // Direct click on left/right edge zone of the stage also transitions cleanly
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8 && stageRef.current) {
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, input, a, select, textarea, label')) return;
      const rect = stageRef.current.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
      if (relX < 0.2) {
        stepTimerWindow(-1);
      } else if (relX > 0.8) {
        stepTimerWindow(1);
      }
    }
  };

  const handleStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!hasMultipleTimers) return;
    if (Math.abs(e.deltaX) > 28 && Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      const now = Date.now();
      if (now - lastWheelNavRef.current < 360) return;
      lastWheelNavRef.current = now;
      stepTimerWindow(e.deltaX > 0 ? 1 : -1);
    }
  };

  const handleStageKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!hasMultipleTimers) return;
    const target = e.target as HTMLElement | null;
    if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepTimerWindow(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepTimerWindow(1);
    }
  };

  const openAddQuickAddForm = () => {
    setQaError(null);
    setEditingQuickAddId(null);
    setQaLabel('');
    setQaHours(0);
    setQaMinutes(2);
    setQaSeconds(0);
    setQuickAddFormMode('add');
  };

  const openEditQuickAddForm = (item: QuickAddOption) => {
    const parts = splitSeconds(item.deltaSeconds);
    setQaError(null);
    setEditingQuickAddId(item.id);
    setQaLabel(item.label);
    setQaHours(parts.hours);
    setQaMinutes(parts.minutes);
    setQaSeconds(parts.seconds);
    setQuickAddFormMode('edit');
  };

  const closeQuickAddForm = () => {
    setQuickAddFormMode('closed');
    setEditingQuickAddId(null);
    setQaError(null);
  };

  const handleSaveQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const h = Math.max(0, Math.min(99, Number.isNaN(qaHours) ? 0 : qaHours));
    const m = Math.max(0, Math.min(59, Number.isNaN(qaMinutes) ? 0 : qaMinutes));
    const s = Math.max(0, Math.min(59, Number.isNaN(qaSeconds) ? 0 : qaSeconds));
    const total = h * 3600 + m * 60 + s;
    if (total <= 0) {
      setQaError('Вкажіть час більше 0 секунд.');
      return;
    }
    const finalLabel = qaLabel.trim() || buildAutoQuickLabel(h, m, s);
    if (quickAddFormMode === 'edit' && editingQuickAddId) {
      onUpdateQuickAddOption(editingQuickAddId, finalLabel, total);
    } else {
      onAddQuickAddOption(finalLabel, total);
    }
    closeQuickAddForm();
  };

  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const displaySeconds = status === 'idle' ? initialSeconds : remainingSeconds;
  const { hours, minutes, seconds } = splitSeconds(displaySeconds);

  const totalMs = Math.max(1000, initialSeconds * 1000);
  const progress =
    status === 'idle'
      ? 1
      : status === 'completed'
      ? 0
      : Math.max(0, Math.min(1, remainingMs / totalMs));

  const radius = 128;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progress);

  const formattedFinishTime =
    status === 'running' || status === 'paused'
      ? (use24Hour ? FINISH_TIME_24H : FINISH_TIME_12H).format(
          new Date(Date.now() + remainingMs)
        )
      : null;

  const updateUnit = (unit: 'hours' | 'minutes' | 'seconds', nextVal: number) => {
    const safeVal = Number.isNaN(nextVal) ? 0 : nextVal;
    const h = unit === 'hours' ? Math.max(0, Math.min(99, safeVal)) : hours;
    const m = unit === 'minutes' ? Math.max(0, Math.min(59, safeVal)) : minutes;
    const s = unit === 'seconds' ? Math.max(0, Math.min(59, safeVal)) : seconds;
    onSetDuration(h * 3600 + m * 60 + s);
  };

  const stepUnit = (unit: 'hours' | 'minutes' | 'seconds', delta: number) => {
    if (unit === 'hours') {
      const next = (hours + delta + 100) % 100;
      onSetDuration(next * 3600 + minutes * 60 + seconds);
    } else if (unit === 'minutes') {
      const next = (minutes + delta + 60) % 60;
      onSetDuration(hours * 3600 + next * 60 + seconds);
    } else {
      const next = (seconds + delta + 60) % 60;
      onSetDuration(hours * 3600 + minutes * 60 + next);
    }
  };

  const canStart = initialSeconds > 0;

  const slideVariants = {
    enter: (dir: number) => ({
      x: prefersReducedMotion ? 0 : dir >= 0 ? 88 : -88,
      opacity: 0,
    }),
    center: {
      x: 0,
      opacity: 1,
    },
    exit: (dir: number) => ({
      x: prefersReducedMotion ? 0 : dir >= 0 ? -88 : 88,
      opacity: 0,
    }),
  };

  return (
    <section
      id="timer-section"
      aria-label="Зворотній таймер"
      className="rounded-md steam-panel-hero border border-[#2a3f5a] p-6 sm:p-7 shadow-xl shadow-black/30 flex flex-col justify-between"
    >
      {/* Panel Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#2a3f5a]/80">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-white">
            Зворотній таймер
          </h1>
          <p className="mt-1 text-sm text-[#8f98a0]">
            {status === 'idle' && 'Встановіть тривалість відліку та запустіть таймер'}
            {status === 'running' &&
              (formattedFinishTime
                ? `Відлік триває · Завершення о ${formattedFinishTime}`
                : 'Відлік триває')}
            {status === 'paused' && 'Таймер на паузі'}
            {status === 'completed' && 'Відлік завершено — час вийшов'}
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
          <div className="flex-1 sm:w-48">
            <label htmlFor="timer-label-input" className="sr-only">
              Назва таймера
            </label>
            <input
              id="timer-label-input"
              type="text"
              value={timerLabel}
              onChange={(e) => onLabelChange(e.target.value)}
              maxLength={40}
              placeholder="Назва сесії (напр. Рейд)"
              className="w-full h-10 px-3 text-sm rounded bg-[#0e141b] border border-[#2a3f5a] text-[#f3f4f6] placeholder:text-[#5c6874] focus:outline-none focus:border-[#66c0f4] transition-colors"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              unlockVoicePlayback();
              if (!isVoiceOpen) {
                setIsVoiceOpen(true);
              }
              setVoiceTriggerNonce((n) => n + 1);
            }}
            aria-expanded={isVoiceOpen}
            title="Голосовий помічник Gemini"
            className={`min-h-[40px] px-3.5 py-2 rounded text-xs font-medium border flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isVoiceListening
                ? 'bg-[#cd412b] border-[#f06b55] text-white'
                : isVoiceOpen
                ? 'bg-[#2a475e] border-[#66c0f4]/70 text-white'
                : 'bg-[#141c26] hover:bg-[#2a475e] border-[#2a3f5a] hover:border-[#66c0f4]/50 text-[#66c0f4] hover:text-white'
            }`}
          >
            <Mic className="w-4 h-4 shrink-0" />
            <span>{isVoiceListening ? 'Слухаю...' : 'Голос Gemini'}</span>
          </button>
        </div>
      </div>

      {/* Multi-Timer Workspace Strip */}
      <div
        role="tablist"
        aria-label="Вікна таймерів"
        className="flex flex-wrap items-center gap-2 py-3 border-b border-[#2a3f5a]/60"
      >
        {timers.map((item, idx) => {
          const isActive = item.id === activeTimer.id;
          const itemDisplaySecs =
            item.status === 'idle'
              ? item.initialSeconds
              : Math.ceil(item.remainingMs / 1000);
          const itemLabel = item.label.trim() || `Таймер ${idx + 1}`;

          const statusTimeColor =
            item.status === 'completed'
              ? 'text-[#f06b55]'
              : item.status === 'running'
              ? 'text-[#66c0f4]'
              : item.status === 'paused'
              ? 'text-[#e5a93c]'
              : isActive
              ? 'text-[#c7d5e0]'
              : 'text-[#8f98a0]';

          return (
            <div
              key={item.id}
              className={`inline-flex items-center rounded border transition-colors ${
                isActive
                  ? 'bg-[#233a51] border-[#66c0f4]/75 text-white shadow-sm shadow-black/25'
                  : item.status === 'completed'
                  ? 'bg-[#2b1a1d] border-[#cd412b]/75 text-[#f3f4f6]'
                  : 'bg-[#141c26] hover:bg-[#1c2836] border-[#2a3f5a] text-[#b8bcbf] hover:text-white'
              }`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={(e) => {
                  if (isActive) return;
                  let directionHint = idx > activeIndex ? 1 : -1;
                  if (stageRef.current && e.clientX > 0) {
                    const rect = stageRef.current.getBoundingClientRect();
                    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
                    if (idx === activeIndex) {
                      directionHint = relX < 0.5 ? -1 : 1;
                    }
                  }
                  onSelectTimer(item.id, directionHint);
                }}
                className="min-h-[38px] px-3 py-1.5 flex items-center gap-2 text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                <span className="max-w-[110px] truncate">{itemLabel}</span>
                <span className={`font-mono tabular-nums text-[11px] ${statusTimeColor}`}>
                  {formatCompactDuration(itemDisplaySecs)}
                </span>
              </button>

              {hasMultipleTimers && (
                <button
                  type="button"
                  onClick={() => onDeleteTimer(item.id)}
                  aria-label={`Закрити ${itemLabel}`}
                  title={`Видалити ${itemLabel}`}
                  className="min-h-[38px] pr-2 pl-1 text-[#8f98a0] hover:text-[#f06b55] transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })}

        {timers.length < 10 && (
          <button
            type="button"
            onClick={onAddTimer}
            aria-label="Додати ще один таймер"
            title="Додати новий таймер"
            className="min-h-[38px] px-3 py-1.5 rounded bg-[#141c26] hover:bg-[#2a475e] border border-[#2a3f5a] hover:border-[#66c0f4]/60 text-[#66c0f4] hover:text-white text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{timers.length === 1 ? 'Додати таймер' : 'Ще'}</span>
          </button>
        )}
      </div>

      <GeminiVoiceAssistantBar
        isOpen={isVoiceOpen}
        triggerRecordNonce={voiceTriggerNonce}
        timerStatus={status}
        initialSeconds={initialSeconds}
        remainingSeconds={remainingSeconds}
        timerLabel={timerLabel}
        onListeningChange={setIsVoiceListening}
        onExecuteActions={onExecuteAssistantActions}
        onClose={() => {
          setIsVoiceListening(false);
          setIsVoiceOpen(false);
        }}
      />

      {/* Directional Cursor-Aware Timer Viewport */}
      <div
        ref={stageRef}
        tabIndex={hasMultipleTimers ? 0 : undefined}
        onMouseMove={handleStageMouseMove}
        onMouseLeave={handleStageMouseLeave}
        onPointerDown={handleStagePointerDown}
        onPointerUp={handleStagePointerUp}
        onWheel={handleStageWheel}
        onKeyDown={handleStageKeyDown}
        className="relative overflow-hidden outline-none"
      >
        {/* Left & Right Cursor-Responsive Navigation Controls */}
        {hasMultipleTimers && (
          <>
            <button
              type="button"
              onClick={() => stepTimerWindow(-1)}
              aria-label="Попередній таймер"
              title="Попередній таймер (вліво)"
              className={`hidden sm:flex absolute left-0 top-[140px] z-20 w-10 h-14 items-center justify-center rounded border transition-all duration-150 cursor-pointer ${
                cursorEdge === 'left'
                  ? 'opacity-100 translate-x-0 bg-[#233a51]/95 border-[#66c0f4] text-white shadow-md shadow-black/35'
                  : 'opacity-45 -translate-x-0.5 bg-[#111822]/80 hover:opacity-100 border-[#2a3f5a] text-[#8f98a0] hover:text-white'
              }`}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => stepTimerWindow(1)}
              aria-label="Наступний таймер"
              title="Наступний таймер (вправо)"
              className={`hidden sm:flex absolute right-0 top-[140px] z-20 w-10 h-14 items-center justify-center rounded border transition-all duration-150 cursor-pointer ${
                cursorEdge === 'right'
                  ? 'opacity-100 translate-x-0 bg-[#233a51]/95 border-[#66c0f4] text-white shadow-md shadow-black/35'
                  : 'opacity-45 translate-x-0.5 bg-[#111822]/80 hover:opacity-100 border-[#2a3f5a] text-[#8f98a0] hover:text-white'
              }`}
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}

        <AnimatePresence mode="popLayout" custom={slideDirection} initial={false}>
          <motion.div
            key={activeTimer.id}
            custom={slideDirection}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{
              x: {
                duration: prefersReducedMotion ? 0.01 : 0.24,
                ease: [0.16, 1, 0.3, 1],
              },
              opacity: { duration: prefersReducedMotion ? 0.01 : 0.18 },
            }}
            className="w-full"
          >
            {/* Steam Notification-Style Completion Alert */}
            {status === 'completed' && (
              <div
                role="alert"
                className="mt-5 rounded bg-[#141c26] border border-[#cd412b]/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md shadow-black/25"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded bg-[#cd412b] text-white flex items-center justify-center shrink-0">
                    <BellRing className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="font-display font-semibold text-white">
                      {timerLabel.trim()
                        ? `${timerLabel.trim()} — час вийшов!`
                        : 'Час вийшов!'}
                    </p>
                    <p className="text-xs text-[#c7d5e0] mt-0.5">
                      {soundEnabled
                        ? 'Відтворюється звукове сповіщення'
                        : 'Звук вимкнено в налаштуваннях'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onAdjustRemaining(60)}
                    className="min-h-[40px] px-3.5 py-2 text-xs font-medium rounded bg-[#2a475e] hover:bg-[#365c7a] text-[#66c0f4] hover:text-white border border-[#3d6c8d]/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    +1 хв
                  </button>
                  <button
                    type="button"
                    onClick={onStopAlarm}
                    className="min-h-[40px] px-4 py-2 text-xs font-semibold rounded bg-[#cd412b] hover:bg-[#e04b33] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Зупинити сигнал
                  </button>
                </div>
              </div>
            )}

            {/* Main Circular Steam Gauge */}
            <div className="my-7 flex flex-col items-center justify-center">
              <div
                style={{
                  transform: hasMultipleTimers
                    ? `translate3d(${cursorParallaxX}px, 0, 0)`
                    : undefined,
                  transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
                className="relative w-64 h-64 sm:w-72 sm:h-72 flex items-center justify-center"
              >
                <svg
                  viewBox="0 0 288 288"
                  className="w-full h-full -rotate-90"
                  aria-hidden="true"
                >
                  {/* Recessed inner bezel */}
                  <circle cx="144" cy="144" r="136" fill="#0e141b" />

                  {/* Outer graduation ticks */}
                  {GAUGE_TICKS.map((tick) => (
                    <line
                      key={tick.key}
                      x1={tick.x1}
                      y1={tick.y1}
                      x2={tick.x2}
                      y2={tick.y2}
                      stroke={tick.isMajor ? '#3d6c8d' : '#233346'}
                      strokeWidth={tick.isMajor ? 1.75 : 1}
                      strokeLinecap="round"
                    />
                  ))}

                  {/* Track circle */}
                  <circle
                    cx="144"
                    cy="144"
                    r={radius}
                    fill="none"
                    stroke="#1e2a38"
                    strokeWidth="8"
                  />

                  {/* Active progress arc */}
                  <circle
                    cx="144"
                    cy="144"
                    r={radius}
                    fill="none"
                    stroke={
                      status === 'completed'
                        ? '#cd412b'
                        : status === 'paused'
                        ? '#e5a93c'
                        : status === 'running'
                        ? '#66c0f4'
                        : '#1a9fff'
                    }
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    style={{
                      transition:
                        status === 'running'
                          ? 'stroke-dashoffset 120ms linear, stroke 200ms ease'
                          : 'stroke-dashoffset 220ms cubic-bezier(0.16, 1, 0.3, 1), stroke 200ms ease',
                    }}
                  />
                </svg>

                {/* Center Readout */}
                <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                  {timerLabel.trim() && (
                    <span className="mb-1.5 text-xs font-medium text-[#66c0f4] max-w-[180px] truncate">
                      {timerLabel.trim()}
                    </span>
                  )}
                  <div
                    aria-live="off"
                    className={`font-mono text-4xl sm:text-5xl font-semibold tracking-tight tabular-nums ${
                      status === 'completed' ? 'text-[#f06b55]' : 'text-white'
                    }`}
                  >
                    {formatDuration(displaySeconds)}
                  </div>
                  <span className="mt-2 text-xs text-[#8f98a0] flex items-center gap-1.5">
                    {!soundEnabled && (
                      <>
                        <VolumeX className="w-3.5 h-3.5 text-[#8f98a0]" />
                        <span>Без звуку</span>
                      </>
                    )}
                    {soundEnabled && status === 'idle' && (
                      <span>Встановлено · {formatDuration(initialSeconds)}</span>
                    )}
                    {soundEnabled && status === 'running' && (
                      <span className="text-[#66c0f4]">Відлік активний</span>
                    )}
                    {soundEnabled && status === 'paused' && (
                      <span className="text-[#e5a93c]">
                        Пауза · {formatDuration(remainingSeconds)}
                      </span>
                    )}
                    {soundEnabled && status === 'completed' && (
                      <span className="text-[#f06b55]">Завершено</span>
                    )}
                  </span>
                </div>
              </div>

              {/* Mobile / Compact Window Switcher Hint */}
              {hasMultipleTimers && (
                <div className="mt-3 flex sm:hidden items-center justify-center gap-3 text-xs text-[#8f98a0]">
                  <button
                    type="button"
                    onClick={() => stepTimerWindow(-1)}
                    aria-label="Попередній таймер"
                    className="min-h-[36px] px-3 py-1 rounded bg-[#141c26] border border-[#2a3f5a] text-[#c7d5e0] flex items-center gap-1 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Вліво</span>
                  </button>
                  <span className="font-mono tabular-nums">
                    {activeIndex + 1} / {timers.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => stepTimerWindow(1)}
                    aria-label="Наступний таймер"
                    className="min-h-[36px] px-3 py-1 rounded bg-[#141c26] border border-[#2a3f5a] text-[#c7d5e0] flex items-center gap-1 cursor-pointer"
                  >
                    <span>Вправо</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Recessed Steam Time Steppers (Editable in Idle state) */}
              {status === 'idle' && (
                <div
                  className="mt-7 grid grid-cols-3 gap-3 sm:gap-4 w-full max-w-md"
                  aria-label="Налаштування годин, хвилин та секунд"
                >
                  {(
                    [
                      { key: 'hours', label: 'Години', value: hours, max: 99 },
                      { key: 'minutes', label: 'Хвилини', value: minutes, max: 59 },
                      { key: 'seconds', label: 'Секунди', value: seconds, max: 59 },
                    ] as const
                  ).map((unit) => (
                    <div
                      key={unit.key}
                      className="flex flex-col items-center rounded bg-[#0e141b] border border-[#243447] p-2.5"
                    >
                      <span className="text-xs font-medium text-[#8f98a0] mb-1.5">
                        {unit.label}
                      </span>
                      <div className="flex items-center justify-between w-full gap-1">
                        <button
                          type="button"
                          onClick={() => stepUnit(unit.key, -1)}
                          aria-label={`Зменшити ${unit.label.toLowerCase()}`}
                          className="w-10 h-10 flex items-center justify-center rounded text-[#8f98a0] hover:text-white hover:bg-[#1e2c3d] active:scale-95 transition-all cursor-pointer"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={unit.max}
                          aria-label={unit.label}
                          value={String(unit.value).padStart(2, '0')}
                          onChange={(e) =>
                            updateUnit(unit.key, parseInt(e.target.value, 10))
                          }
                          className="w-12 text-center font-mono text-lg font-semibold tabular-nums bg-transparent text-white focus:outline-none focus:text-[#66c0f4]"
                        />
                        <button
                          type="button"
                          onClick={() => stepUnit(unit.key, 1)}
                          aria-label={`Збільшити ${unit.label.toLowerCase()}`}
                          className="w-10 h-10 flex items-center justify-center rounded text-[#8f98a0] hover:text-white hover:bg-[#1e2c3d] active:scale-95 transition-all cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Bottom Controls Row */}
      <div className="flex flex-col gap-4 pt-5 border-t border-[#2a3f5a]/80">
        {/* Quick Time Additions (Customizable) */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="text-xs text-[#8f98a0] mr-1">Швидко додати:</span>

            {quickAddOptions.map((item) => {
              const isBeingEdited =
                quickAddFormMode === 'edit' && editingQuickAddId === item.id;
              return isEditingQuickAdd ? (
                <div
                  key={item.id}
                  className={`inline-flex items-center rounded border overflow-hidden transition-colors ${
                    isBeingEdited
                      ? 'bg-[#253f58] border-[#66c0f4]'
                      : 'bg-[#141c26] border-[#35506d]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openEditQuickAddForm(item)}
                    title={`Змінити «${item.label}»`}
                    className="min-h-[38px] pl-3 pr-2 py-1 text-xs font-medium text-[#c7d5e0] hover:text-white flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Pencil className="w-3 h-3 text-[#66c0f4]" />
                    <span>{item.label}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (editingQuickAddId === item.id) {
                        closeQuickAddForm();
                      }
                      onDeleteQuickAddOption(item.id);
                    }}
                    aria-label={`Видалити кнопку ${item.label}`}
                    title="Видалити кнопку"
                    className="min-h-[38px] px-2 text-[#8f98a0] hover:text-[#f06b55] hover:bg-[#1e2937] transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    status === 'idle'
                      ? onSetDuration(
                          Math.min(99 * 3600 + 3599, initialSeconds + item.deltaSeconds)
                        )
                      : onAdjustRemaining(item.deltaSeconds)
                  }
                  className="min-h-[40px] px-3 py-1.5 text-xs font-medium rounded bg-[#141c26] hover:bg-[#2a475e] border border-[#2a3f5a] text-[#c7d5e0] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {item.label}
                </button>
              );
            })}

            {/* "+" Button to add custom quick-add button */}
            <button
              type="button"
              onClick={() =>
                quickAddFormMode === 'add' ? closeQuickAddForm() : openAddQuickAddForm()
              }
              aria-expanded={quickAddFormMode === 'add'}
              aria-label="Додати свою кнопку швидкого часу"
              title="Додати свій час з назвою кнопки"
              className={`min-h-[40px] min-w-[40px] px-2.5 py-1.5 rounded border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                quickAddFormMode === 'add'
                  ? 'bg-[#2a475e] border-[#66c0f4] text-white'
                  : 'bg-[#141c26] hover:bg-[#2a475e] border-[#2a3f5a] hover:border-[#66c0f4]/60 text-[#66c0f4] hover:text-white'
              }`}
            >
              <Plus className="w-4 h-4" />
            </button>

            {/* Toggle Edit Mode Button */}
            <button
              type="button"
              onClick={() => {
                const next = !isEditingQuickAdd;
                setIsEditingQuickAdd(next);
                if (!next && quickAddFormMode === 'edit') {
                  closeQuickAddForm();
                }
              }}
              aria-pressed={isEditingQuickAdd}
              aria-label={
                isEditingQuickAdd
                  ? 'Завершити редагування швидкого додавання'
                  : 'Змінити кнопки швидкого додавання'
              }
              title={
                isEditingQuickAdd
                  ? 'Завершити редагування'
                  : 'Змінити або видалити кнопки'
              }
              className={`min-h-[40px] px-2.5 py-1.5 rounded border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isEditingQuickAdd
                  ? 'bg-[#2a475e] border-[#66c0f4]/70 text-white'
                  : 'bg-[#141c26] hover:bg-[#2a475e] border-[#2a3f5a] text-[#8f98a0] hover:text-white'
              }`}
            >
              {isEditingQuickAdd ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#8ed629]" />
                  <span>Готово</span>
                </>
              ) : (
                <Pencil className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {isEditingQuickAdd && (
            <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-[#8f98a0]">
              <span>Натисніть на кнопку, щоб змінити назву та час, або × для видалення.</span>
              <button
                type="button"
                onClick={() => {
                  closeQuickAddForm();
                  onResetQuickAddOptions();
                }}
                className="text-[#66c0f4] hover:text-white underline underline-offset-2 cursor-pointer"
              >
                Відновити стандартні
              </button>
            </div>
          )}

          {/* Inline Form for Adding / Editing Quick-Add Button */}
          {quickAddFormMode !== 'closed' && (
            <form
              onSubmit={handleSaveQuickAdd}
              className="rounded steam-well border border-[#2a475e] p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">
                  {quickAddFormMode === 'edit'
                    ? 'Редагувати кнопку часу'
                    : 'Нова кнопка швидкого додавання'}
                </span>
                <button
                  type="button"
                  onClick={closeQuickAddForm}
                  aria-label="Закрити форму"
                  className="text-[#8f98a0] hover:text-white p-1 rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-5">
                  <label
                    htmlFor="quick-add-label-input"
                    className="block text-[11px] text-[#8f98a0] mb-1"
                  >
                    Назва кнопки
                  </label>
                  <input
                    id="quick-add-label-input"
                    type="text"
                    value={qaLabel}
                    onChange={(e) => setQaLabel(e.target.value)}
                    maxLength={24}
                    autoFocus
                    placeholder="Напр. +2 хв або Перерва"
                    className="w-full h-9 px-2.5 text-xs rounded bg-[#0e141b] border border-[#2a3f5a] text-[#f3f4f6] placeholder:text-[#5c6874] focus:outline-none focus:border-[#66c0f4]"
                  />
                </div>

                <div className="sm:col-span-7 grid grid-cols-3 gap-2">
                  <div>
                    <label
                      htmlFor="quick-add-hours"
                      className="block text-[11px] text-[#8f98a0] mb-1"
                    >
                      Години
                    </label>
                    <input
                      id="quick-add-hours"
                      type="number"
                      min={0}
                      max={99}
                      value={qaHours}
                      onChange={(e) => setQaHours(parseInt(e.target.value, 10) || 0)}
                      className="w-full h-9 px-2 text-center font-mono text-xs rounded bg-[#0e141b] border border-[#2a3f5a] text-white focus:outline-none focus:border-[#66c0f4]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="quick-add-minutes"
                      className="block text-[11px] text-[#8f98a0] mb-1"
                    >
                      Хвилини
                    </label>
                    <input
                      id="quick-add-minutes"
                      type="number"
                      min={0}
                      max={59}
                      value={qaMinutes}
                      onChange={(e) => setQaMinutes(parseInt(e.target.value, 10) || 0)}
                      className="w-full h-9 px-2 text-center font-mono text-xs rounded bg-[#0e141b] border border-[#2a3f5a] text-white focus:outline-none focus:border-[#66c0f4]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="quick-add-seconds"
                      className="block text-[11px] text-[#8f98a0] mb-1"
                    >
                      Секунди
                    </label>
                    <input
                      id="quick-add-seconds"
                      type="number"
                      min={0}
                      max={59}
                      value={qaSeconds}
                      onChange={(e) => setQaSeconds(parseInt(e.target.value, 10) || 0)}
                      className="w-full h-9 px-2 text-center font-mono text-xs rounded bg-[#0e141b] border border-[#2a3f5a] text-white focus:outline-none focus:border-[#66c0f4]"
                    />
                  </div>
                </div>
              </div>

              {qaError && (
                <p className="text-xs text-[#f06b55]" role="alert">
                  {qaError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div>
                  {quickAddFormMode === 'edit' && editingQuickAddId && (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteQuickAddOption(editingQuickAddId);
                        closeQuickAddForm();
                      }}
                      className="min-h-[34px] px-3 py-1 rounded bg-[#2b1a1d] hover:bg-[#3d2226] border border-[#cd412b]/40 text-[#f06b55] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Видалити</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeQuickAddForm}
                    className="min-h-[34px] px-3 py-1 rounded bg-[#1e252e] hover:bg-[#27303c] text-xs text-[#c7d5e0] cursor-pointer"
                  >
                    Скасувати
                  </button>
                  <button
                    type="submit"
                    className="min-h-[34px] px-4 py-1 rounded bg-gradient-to-b from-[#75b022] to-[#588a1b] hover:from-[#8ed629] hover:to-[#6aa621] text-[#e5f8c8] hover:text-white text-xs font-medium border border-[#8ed629]/40 cursor-pointer"
                  >
                    {quickAddFormMode === 'edit' ? 'Зберегти зміни' : 'Додати кнопку'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>

        {/* Steam Launch Green & Steel Blue Action Buttons */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          {status === 'idle' && (
            <button
              type="button"
              disabled={!canStart}
              onClick={onStart}
              className="min-h-[46px] min-w-[176px] px-6 py-2.5 rounded bg-gradient-to-b from-[#75b022] to-[#588a1b] hover:from-[#8ed629] hover:to-[#6aa621] disabled:from-[#232d39] disabled:to-[#1d2530] disabled:text-[#5c6874] disabled:border-[#2a3442] text-[#e5f8c8] hover:text-white font-medium text-sm border border-[#8ed629]/40 shadow-md shadow-black/30 flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Запустити таймер</span>
            </button>
          )}

          {status === 'running' && (
            <button
              type="button"
              onClick={onPause}
              className="min-h-[46px] min-w-[160px] px-6 py-2.5 rounded bg-gradient-to-b from-[#2f88d6] to-[#1d6ab0] hover:from-[#439ceb] hover:to-[#287cc9] text-white font-medium text-sm border border-[#66c0f4]/40 shadow-md shadow-black/30 flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Pause className="w-4 h-4 fill-current" />
              <span>Пауза</span>
            </button>
          )}

          {status === 'paused' && (
            <button
              type="button"
              onClick={onResume}
              className="min-h-[46px] min-w-[160px] px-6 py-2.5 rounded bg-gradient-to-b from-[#75b022] to-[#588a1b] hover:from-[#8ed629] hover:to-[#6aa621] text-[#e5f8c8] hover:text-white font-medium text-sm border border-[#8ed629]/40 shadow-md shadow-black/30 flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Продовжити</span>
            </button>
          )}

          {status === 'completed' && (
            <button
              type="button"
              onClick={onRestartAfterComplete}
              className="min-h-[46px] min-w-[176px] px-6 py-2.5 rounded bg-gradient-to-b from-[#75b022] to-[#588a1b] hover:from-[#8ed629] hover:to-[#6aa621] text-[#e5f8c8] hover:text-white font-medium text-sm border border-[#8ed629]/40 shadow-md shadow-black/30 flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Повторити відлік</span>
            </button>
          )}

          {(status !== 'idle' || initialSeconds > 0) && (
            <button
              type="button"
              onClick={onReset}
              className="min-h-[46px] px-5 py-2.5 rounded bg-[#2a475e] hover:bg-[#365c7a] text-[#66c0f4] hover:text-white font-medium text-sm border border-[#3d6c8d]/50 flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{status === 'idle' ? 'Очистити' : 'Скинути'}</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
