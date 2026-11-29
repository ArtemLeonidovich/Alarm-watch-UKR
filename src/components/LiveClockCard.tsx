import { useEffect, useState } from 'react';

interface LiveClockCardProps {
  use24Hour: boolean;
  onToggle24Hour: () => void;
}

export function LiveClockCard({ use24Hour, onToggle24Hour }: LiveClockCardProps) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    let rafId: number;
    const tick = () => {
      setNow(new Date());
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const hours24 = now.getHours();
  const minutes = now.getMinutes();
  const seconds = now.getSeconds();
  const ms = now.getMilliseconds();

  const secondAngle = (seconds + ms / 1000) * 6;
  const minuteAngle = (minutes + seconds / 60) * 6;
  const hourAngle = ((hours24 % 12) + minutes / 60) * 30;

  const displayHours = use24Hour ? hours24 : hours24 % 12 || 12;
  const amPm = hours24 >= 12 ? 'PM' : 'AM';

  const timeString = `${String(displayHours).padStart(2, '0')}:${String(minutes).padStart(
    2,
    '0'
  )}:${String(seconds).padStart(2, '0')}`;

  const dateFormatter = new Intl.DateTimeFormat('uk-UA', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const formattedDateRaw = dateFormatter.format(now);
  const formattedDate =
    formattedDateRaw.charAt(0).toUpperCase() + formattedDateRaw.slice(1);

  const timeZoneName =
    Intl.DateTimeFormat('uk-UA', { timeZoneName: 'short' })
      .formatToParts(now)
      .find((part) => part.type === 'timeZoneName')?.value ?? 'Місцевий час';

  return (
    <section
      id="clock-section"
      aria-label="Поточний час"
      className="rounded-md bg-gradient-to-b from-[#1e2938] to-[#17202b] border border-[#2a3f5a] p-5 shadow-lg shadow-black/25"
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

      <div className="flex items-center gap-5">
        {/* Steam-styled Dark Precision Analog Dial */}
        <div className="relative w-24 h-24 shrink-0" aria-hidden="true">
          <svg viewBox="0 0 120 120" className="w-full h-full">
            <circle
              cx="60"
              cy="60"
              r="56"
              fill="#0e141b"
              stroke="#2a475e"
              strokeWidth="2"
            />
            {Array.from({ length: 12 }).map((_, i) => {
              const angle = (i * 30 * Math.PI) / 180;
              const isQuarter = i % 3 === 0;
              const r1 = isQuarter ? 44 : 47;
              const r2 = 52;
              return (
                <line
                  key={i}
                  x1={60 + r1 * Math.sin(angle)}
                  y1={60 - r1 * Math.cos(angle)}
                  x2={60 + r2 * Math.sin(angle)}
                  y2={60 - r2 * Math.cos(angle)}
                  stroke={isQuarter ? '#66c0f4' : '#3d546e'}
                  strokeWidth={isQuarter ? 2 : 1.2}
                  strokeLinecap="round"
                />
              );
            })}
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
            {/* Second hand */}
            <line
              x1={60 - 9 * Math.sin((secondAngle * Math.PI) / 180)}
              y1={60 + 9 * Math.cos((secondAngle * Math.PI) / 180)}
              x2={60 + 45 * Math.sin((secondAngle * Math.PI) / 180)}
              y2={60 - 45 * Math.cos((secondAngle * Math.PI) / 180)}
              stroke="#66c0f4"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <circle cx="60" cy="60" r="3.2" fill="#66c0f4" />
          </svg>
        </div>

        {/* Digital Readout + Metadata */}
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-3xl sm:text-4xl font-semibold tracking-tight tabular-nums text-white">
              {timeString}
            </span>
            {!use24Hour && (
              <span className="font-mono text-xs font-medium text-[#66c0f4]">
                {amPm}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-sm text-[#c7d5e0] leading-snug">
            {formattedDate}
          </p>
          <p className="mt-1 text-xs text-[#8f98a0]">
            Часовий пояс · {timeZoneName}
          </p>
        </div>
      </div>
    </section>
  );
}
