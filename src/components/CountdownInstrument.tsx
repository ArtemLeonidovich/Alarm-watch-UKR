import { useState } from 'react';
import { BellRing, Mic, Minus, Pause, Play, Plus, RotateCcw, VolumeX } from 'lucide-react';
import { TimerStatus, formatDuration, splitSeconds } from '../types/timer';
import { unlockVoicePlayback } from '../utils/voiceRecorder';
import {
  AssistantClientAction,
  GeminiVoiceAssistantBar,
} from './GeminiVoiceAssistantBar';

interface CountdownInstrumentProps {
  status: TimerStatus;
  initialSeconds: number;
  remainingMs: number;
  timerLabel: string;
  use24Hour: boolean;
  soundEnabled: boolean;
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
}

export function CountdownInstrument({
  status,
  initialSeconds,
  remainingMs,
  timerLabel,
  use24Hour,
  soundEnabled,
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
}: CountdownInstrumentProps) {
  const [isVoiceOpen, setIsVoiceOpen] = useState(false);
  const [isVoiceListening, setIsVoiceListening] = useState(false);
  const [voiceTriggerNonce, setVoiceTriggerNonce] = useState(0);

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

  const targetFinishTime =
    status === 'running' || status === 'paused'
      ? new Date(Date.now() + remainingMs)
      : null;

  const formattedFinishTime = targetFinishTime
    ? new Intl.DateTimeFormat('uk-UA', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: !use24Hour,
      }).format(targetFinishTime)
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
                {timerLabel.trim() ? `${timerLabel.trim()} — час вийшов!` : 'Час вийшов!'}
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
        <div className="relative w-64 h-64 sm:w-72 sm:h-72 flex items-center justify-center">
          <svg
            viewBox="0 0 288 288"
            className="w-full h-full -rotate-90"
            aria-hidden="true"
          >
            {/* Recessed inner bezel */}
            <circle cx="144" cy="144" r="136" fill="#0e141b" />

            {/* Outer graduation ticks */}
            {Array.from({ length: 60 }).map((_, idx) => {
              const angle = (idx * 6 * Math.PI) / 180;
              const isMajor = idx % 5 === 0;
              const r1 = isMajor ? 136 : 139;
              const r2 = 143;
              return (
                <line
                  key={idx}
                  x1={144 + r1 * Math.cos(angle)}
                  y1={144 + r1 * Math.sin(angle)}
                  x2={144 + r2 * Math.cos(angle)}
                  y2={144 + r2 * Math.sin(angle)}
                  stroke={isMajor ? '#3d6c8d' : '#233346'}
                  strokeWidth={isMajor ? 1.75 : 1}
                  strokeLinecap="round"
                />
              );
            })}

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
                    onChange={(e) => updateUnit(unit.key, parseInt(e.target.value, 10))}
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

      {/* Bottom Controls Row */}
      <div className="flex flex-col gap-4 pt-5 border-t border-[#2a3f5a]/80">
        {/* Quick Time Additions */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="text-xs text-[#8f98a0] mr-1">Швидко додати:</span>
          {[
            { label: '+30 сек', delta: 30 },
            { label: '+1 хв', delta: 60 },
            { label: '+5 хв', delta: 300 },
            { label: '+10 хв', delta: 600 },
          ].map((item) => (
            <button
              key={item.delta}
              type="button"
              onClick={() =>
                status === 'idle'
                  ? onSetDuration(Math.min(99 * 3600 + 3599, initialSeconds + item.delta))
                  : onAdjustRemaining(item.delta)
              }
              className="min-h-[40px] px-3 py-1.5 text-xs font-medium rounded bg-[#141c26] hover:bg-[#2a475e] border border-[#2a3f5a] text-[#c7d5e0] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {item.label}
            </button>
          ))}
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
