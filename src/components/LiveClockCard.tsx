import { memo, useEffect, useRef, useState } from 'react';

interface LiveClockCardProps {
  use24Hour: boolean;
  onToggle24Hour: () => void;
}

const DATE_FORMATTER = new Intl.DateTimeFormat('uk-UA', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const TIME_ZONE_NAME =
  new Intl.DateTimeFormat('uk-UA', { timeZoneName: 'short' })
    .formatToParts(new Date())
    .find((part) => part.type === 'timeZoneName')?.value ?? 'Місцевий час';

const DIAL_HOUR_TICKS = Array.from({ length: 12 }, (_, i) => {
  const angle = (i * 30 * Math.PI) / 180;
  const isQuarter = i % 3 === 0;
  const r1 = isQuarter ? 44 : 47;
  const r2 = 52;
  return {
    key: i,
    x1: 60 + r1 * Math.sin(angle),
    y1: 60 - r1 * Math.cos(angle),
    x2: 60 + r2 * Math.sin(angle),
    y2: 60 - r2 * Math.cos(angle),
    isQuarter,
  };
});

export const LiveClockCard = memo(function LiveClockCard({
  use24Hour,
  onToggle24Hour,
}: LiveClockCardProps) {
  const [epochSec, setEpochSec] = useState<number>(() =>
    Math.floor(Date.now() / 1000)
  );
  const secondHandRef = useRef<SVGLineElement | null>(null);

  useEffect(() => {
    let rafId: number;
    let lastSec = Math.floor(Date.now() / 1000);

    const tick = () => {
      const nowMs = Date.now();
      const currentSec = Math.floor(nowMs / 1000);
      if (currentSec !== lastSec) {
        lastSec = currentSec;
        setEpochSec(currentSec);
      }
      if (secondHandRef.current) {
        const secWithMs = (nowMs % 60000) / 1000;
        const angle = secWithMs * 6;
        secondHandRef.current.setAttribute('transform', `rotate(${angle} 60 60)`);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const now = new Date(epochSec * 1000);
  const hours24 = now.getHours();
  const minutes = now.getMinutes();
  const seconds = now.getSeconds();

  const minuteAngle = (minutes + seconds / 60) * 6;
  const hourAngle = ((hours24 % 12) + minutes / 60) * 30;

  const displayHours = use24Hour ? hours24 : hours24 % 12 || 12;
  const amPm = hours24 >= 12 ? 'PM' : 'AM';

  const timeString = `${String(displayHours).padStart(2, '0')}:${String(minutes).padStart(
    2,
    '0'
  )}:${String(seconds).padStart(2, '0')}`;

  const formattedDateRaw = DATE_FORMATTER.format(now);
  const formattedDate =
    formattedDateRaw.charAt(0).toUpperCase() + formattedDateRaw.slice(1);

  return (
    <section
      id="clock-section"
      aria-label="Поточний час"
      className="rounded-md steam-panel border border-[#2a3f5a] p-5 shadow-lg shadow-black/25"
    >
      <div className="flex items-center justify-between gap-4 pb-3.5 mb-4 border-b border-[#2a3f5a]/80">
        <h2 className="font-display text-base font-semibold tracking-tight text-[#f3f4f6]">
          Поточний час
        </h2>
        <div className="flex items-center p-0.5 rounded bg-[#0e141b] border border-[#243447]">
          <button
            type="button"
            onClick={() => use24Hour && onToggle24Hour()}
            className={`px-2.5 py-1 text-xs font-medium rounded-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              !use24Hour
                ? 'bg-[#2a475e] text-[#66c0f4]'
                : 'text-[#8f98a0] hover:text-[#c7d5e0]'
            }`}
          >
            12 год
          </button>
          <button
            type="button"
            onClick={() => !use24Hour && onToggle24Hour()}
            className={`px-2.5 py-1 text-xs font-medium rounded-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              use24Hour
                ? 'bg-[#2a475e] text-[#66c0f4]'
                : 'text-[#8f98a0] hover:text-[#c7d5e0]'
            }`}
          >
            24 год
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-5 min-w-0">
          {/* Steam-styled Dark Precision Analog Dial */}
          <div className="relative w-20 h-20 sm:w-24 sm:h-24 shrink-0" aria-hidden="true">
            <svg viewBox="0 0 120 120" className="w-full h-full">
              <circle
                cx="60"
                cy="60"
                r="56"
                fill="#0e141b"
                stroke="#2a475e"
                strokeWidth="2"
              />
              {DIAL_HOUR_TICKS.map((tick) => (
                <line
                  key={tick.key}
                  x1={tick.x1}
                  y1={tick.y1}
                  x2={tick.x2}
                  y2={tick.y2}
                  stroke={tick.isQuarter ? '#66c0f4' : '#3d546e'}
                  strokeWidth={tick.isQuarter ? 2 : 1.2}
                  strokeLinecap="round"
                />
              ))}
              {/* Hour hand */}
              <line
                x1="60"
                y1="60"
                x2={60 + 28 * Math.sin((hourAngle * Math.PI) / 180)}
                y2={60 - 28 * Math.cos((hourAngle * Math.PI) / 180)}
                stroke="#f3f4f6"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              {/* Minute hand */}
              <line
                x1="60"
                y1="60"
                x2={60 + 40 * Math.sin((minuteAngle * Math.PI) / 180)}
                y2={60 - 40 * Math.cos((minuteAngle * Math.PI) / 180)}
                stroke="#c7d5e0"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              {/* Second hand (animated at 60fps without React re-render) */}
              <line
                ref={secondHandRef}
                x1="60"
                y1="69"
                x2="60"
                y2="15"
                stroke="#66c0f4"
                strokeWidth="1.6"
                strokeLinecap="round"
                transform={`rotate(${seconds * 6} 60 60)`}
              />
              <circle cx="60" cy="60" r="3.2" fill="#66c0f4" />
            </svg>
          </div>

          {/* Digital Readout */}
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-3xl sm:text-5xl font-semibold tracking-tight tabular-nums text-white">
                {timeString}
              </span>
              {!use24Hour && (
                <span className="font-mono text-xs sm:text-sm font-medium text-[#66c0f4]">
                  {amPm}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[#8f98a0] sm:hidden">
              {formattedDate} · {TIME_ZONE_NAME}
            </p>
          </div>
        </div>

        {/* Date & Timezone (Desktop right column) */}
        <div className="hidden sm:block text-right shrink-0">
          <p className="text-sm font-medium text-[#c7d5e0] leading-snug">
            {formattedDate}
          </p>
          <p className="mt-1 text-xs text-[#8f98a0]">
            Часовий пояс · {TIME_ZONE_NAME}
          </p>
        </div>
      </div>
    </section>
  );
});
