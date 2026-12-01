import { Flag, Pause, Play, RotateCcw } from 'lucide-react';

export interface StopwatchLap {
  id: number;
  totalMs: number;
  lapMs: number;
}

export type StopwatchStatus = 'idle' | 'running' | 'paused';

interface StopwatchViewProps {
  status: StopwatchStatus;
  elapsedMs: number;
  laps: StopwatchLap[];
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onLap: () => void;
  onReset: () => void;
}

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

export function formatStopwatchParts(ms: number): {
  main: string;
  centis: string;
} {
  const safeMs = Math.max(0, Math.floor(ms));
  const totalCentis = Math.floor(safeMs / 10);
  const centis = String(totalCentis % 100).padStart(2, '0');
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const main =
    hours > 0
      ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
      : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  return { main, centis };
}

function formatStopwatchInline(ms: number): string {
  const { main, centis } = formatStopwatchParts(ms);
  return `${main}.${centis}`;
}

export function StopwatchView({
  status,
  elapsedMs,
  laps,
  onStart,
  onPause,
  onResume,
  onLap,
  onReset,
}: StopwatchViewProps) {
  const radius = 128;
  const circumference = 2 * Math.PI * radius;
  const cycleProgress = status === 'idle' ? 0 : (elapsedMs % 60000) / 60000;
  const strokeDashoffset = circumference * (1 - cycleProgress);

  const { main, centis } = formatStopwatchParts(elapsedMs);
  const hasHours = elapsedMs >= 3600000;

  let fastestLapId: number | null = null;
  let slowestLapId: number | null = null;
  if (laps.length >= 2) {
    let minLap = laps[0];
    let maxLap = laps[0];
    for (const lap of laps) {
      if (lap.lapMs < minLap.lapMs) minLap = lap;
      if (lap.lapMs > maxLap.lapMs) maxLap = lap;
    }
    if (minLap.lapMs !== maxLap.lapMs) {
      fastestLapId = minLap.id;
      slowestLapId = maxLap.id;
    }
  }

  return (
    <div className="flex flex-col">
      {/* Main Circular Steam Stopwatch Gauge */}
      <div className="my-7 flex flex-col items-center justify-center">
        <div className="relative w-64 h-64 sm:w-72 sm:h-72 flex items-center justify-center">
          <svg
            viewBox="0 0 288 288"
            className="w-full h-full -rotate-90"
            aria-hidden="true"
          >
            <circle cx="144" cy="144" r="136" fill="#0e141b" />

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

            <circle
              cx="144"
              cy="144"
              r={radius}
              fill="none"
              stroke="#1e2a38"
              strokeWidth="8"
            />

            {status !== 'idle' && (
              <circle
                cx="144"
                cy="144"
                r={radius}
                fill="none"
                stroke={status === 'paused' ? '#e5a93c' : '#66c0f4'}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
              />
            )}
          </svg>

          {/* Center Readout */}
          <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
            <div
              aria-live="off"
              className="font-mono font-semibold tracking-tight tabular-nums text-white flex items-baseline justify-center"
            >
              <span className={hasHours ? 'text-3xl sm:text-4xl' : 'text-4xl sm:text-5xl'}>
                {main}
              </span>
              <span
                className={`ml-0.5 ${
                  hasHours ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-3xl'
                } ${status === 'paused' ? 'text-[#e5a93c]' : 'text-[#66c0f4]'}`}
              >
                .{centis}
              </span>
            </div>

            <span className="mt-2 text-xs text-[#8f98a0]">
              {status === 'idle' && 'Готово до запуску'}
              {status === 'running' && (
                <span className="text-[#66c0f4]">Секундомір працює</span>
              )}
              {status === 'paused' && (
                <span className="text-[#e5a93c]">Пауза</span>
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Laps List */}
      {laps.length > 0 && (
        <div className="mb-5 rounded steam-well border border-[#233346] overflow-hidden">
          <div className="px-4 py-2 border-b border-[#233346]/80 flex items-center justify-between text-[11px] font-medium text-[#8f98a0]">
            <span>Коло</span>
            <div className="flex items-center gap-6 sm:gap-10">
              <span>Час кола</span>
              <span className="w-20 text-right">Загальний</span>
            </div>
          </div>
          <ul className="max-h-44 overflow-y-auto divide-y divide-[#233346]/60">
            {laps.map((lap) => {
              const isFastest = lap.id === fastestLapId;
              const isSlowest = lap.id === slowestLapId;
              return (
                <li
                  key={lap.id}
                  className="px-4 py-2 flex items-center justify-between text-xs font-mono tabular-nums"
                >
                  <span className="text-[#8f98a0] flex items-center gap-2">
                    <span>#{String(lap.id).padStart(2, '0')}</span>
                    {isFastest && (
                      <span className="text-[10px] font-sans font-medium text-[#8ed629]">
                        Найкраще
                      </span>
                    )}
                    {isSlowest && (
                      <span className="text-[10px] font-sans font-medium text-[#f06b55]">
                        Найдовше
                      </span>
                    )}
                  </span>
                  <div className="flex items-center gap-6 sm:gap-10">
                    <span
                      className={
                        isFastest
                          ? 'text-[#8ed629]'
                          : isSlowest
                          ? 'text-[#f06b55]'
                          : 'text-[#66c0f4]'
                      }
                    >
                      +{formatStopwatchInline(lap.lapMs)}
                    </span>
                    <span className="w-20 text-right text-white">
                      {formatStopwatchInline(lap.totalMs)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Stopwatch Controls */}
      <div className="pt-5 border-t border-[#2a3f5a]/80 flex flex-wrap items-center justify-center gap-3">
        {status === 'idle' && (
          <button
            type="button"
            onClick={onStart}
            className="min-h-[46px] min-w-[176px] px-6 py-2.5 rounded bg-gradient-to-b from-[#75b022] to-[#588a1b] hover:from-[#8ed629] hover:to-[#6aa621] text-[#e5f8c8] hover:text-white font-medium text-sm border border-[#8ed629]/40 shadow-md shadow-black/30 flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Старт</span>
          </button>
        )}

        {status === 'running' && (
          <>
            <button
              type="button"
              onClick={onPause}
              className="min-h-[46px] min-w-[152px] px-6 py-2.5 rounded bg-gradient-to-b from-[#2f88d6] to-[#1d6ab0] hover:from-[#439ceb] hover:to-[#287cc9] text-white font-medium text-sm border border-[#66c0f4]/40 shadow-md shadow-black/30 flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Pause className="w-4 h-4 fill-current" />
              <span>Пауза</span>
            </button>

            <button
              type="button"
              onClick={onLap}
              className="min-h-[46px] px-5 py-2.5 rounded bg-[#2a475e] hover:bg-[#365c7a] text-[#66c0f4] hover:text-white font-medium text-sm border border-[#3d6c8d]/50 flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Flag className="w-4 h-4" />
              <span>Коло</span>
            </button>
          </>
        )}

        {status === 'paused' && (
          <>
            <button
              type="button"
              onClick={onResume}
              className="min-h-[46px] min-w-[160px] px-6 py-2.5 rounded bg-gradient-to-b from-[#75b022] to-[#588a1b] hover:from-[#8ed629] hover:to-[#6aa621] text-[#e5f8c8] hover:text-white font-medium text-sm border border-[#8ed629]/40 shadow-md shadow-black/30 flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Продовжити</span>
            </button>

            <button
              type="button"
              onClick={onReset}
              className="min-h-[46px] px-5 py-2.5 rounded bg-[#2a475e] hover:bg-[#365c7a] text-[#66c0f4] hover:text-white font-medium text-sm border border-[#3d6c8d]/50 flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Скинути</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
