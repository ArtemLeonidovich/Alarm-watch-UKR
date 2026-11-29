export type TimerStatus = 'idle' | 'running' | 'paused' | 'completed';

export interface CountdownTimerItem {
  id: string;
  label: string;
  initialSeconds: number;
  remainingMs: number;
  status: TimerStatus;
  endTimestamp: number | null;
}

export type SoundPresetId = 'bell' | 'digital' | 'marimba' | 'urgent' | 'custom';

export interface CustomSoundMeta {
  name: string;
  size: number;
}

export interface SoundPreset {
  id: SoundPresetId;
  name: string;
  description: string;
}

export interface TimerPreset {
  id: string;
  label: string;
  totalSeconds: number;
  isCustom?: boolean;
}

export interface QuickAddOption {
  id: string;
  label: string;
  deltaSeconds: number;
}

export interface SoundSettings {
  enabled: boolean;
  presetId: SoundPresetId;
  volume: number; // 0 to 1
  loopUntilStopped: boolean;
}

export const SOUND_PRESETS: SoundPreset[] = [
  {
    id: 'bell',
    name: 'Класичний дзвінок',
    description: 'Чистий гармонійний передзвін',
  },
  {
    id: 'digital',
    name: 'Цифровий сигнал',
    description: 'Чіткий подвійний імпульс',
  },
  {
    id: 'marimba',
    name: 'М’який акорд',
    description: 'Теплий арпеджіо-тон',
  },
  {
    id: 'urgent',
    name: 'Будильник',
    description: 'Виразний ритмічний сигнал',
  },
];

export const DEFAULT_QUICK_ADD_OPTIONS: QuickAddOption[] = [
  { id: 'qa-30s', label: '+30 сек', deltaSeconds: 30 },
  { id: 'qa-1m', label: '+1 хв', deltaSeconds: 60 },
  { id: 'qa-5m', label: '+5 хв', deltaSeconds: 300 },
  { id: 'qa-10m', label: '+10 хв', deltaSeconds: 600 },
];

export const DEFAULT_TIMER_PRESETS: TimerPreset[] = [
  { id: '1m', label: '1 хв', totalSeconds: 60 },
  { id: '3m', label: '3 хв', totalSeconds: 180 },
  { id: '5m', label: '5 хв', totalSeconds: 300 },
  { id: '10m', label: '10 хв', totalSeconds: 600 },
  { id: '15m', label: '15 хв', totalSeconds: 900 },
  { id: '25m', label: '25 хв · Фокус', totalSeconds: 1500 },
  { id: '45m', label: '45 хв', totalSeconds: 2700 },
  { id: '60m', label: '60 хв', totalSeconds: 3600 },
];

export function splitSeconds(totalSeconds: number): {
  hours: number;
  minutes: number;
  seconds: number;
} {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  return { hours, minutes, seconds };
}

export function formatDuration(totalSeconds: number): string {
  const { hours, minutes, seconds } = splitSeconds(totalSeconds);
  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function formatCompactDuration(totalSeconds: number): string {
  const { hours, minutes, seconds } = splitSeconds(totalSeconds);
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
