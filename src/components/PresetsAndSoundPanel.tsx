import { useRef, useState } from 'react';
import { Bell, Music, Plus, Square, Trash2, Upload, Volume2, VolumeX } from 'lucide-react';
import {
  CustomSoundMeta,
  SOUND_PRESETS,
  SoundPresetId,
  SoundSettings,
  TimerPreset,
  formatCompactDuration,
} from '../types/timer';

interface PresetsAndSoundPanelProps {
  presets: TimerPreset[];
  activeDurationSeconds: number;
  isTimerRunning: boolean;
  soundSettings: SoundSettings;
  customSoundMeta: CustomSoundMeta | null;
  previewingPresetId: SoundPresetId | null;
  notificationPermission: NotificationPermission | 'unsupported';
  onSelectPreset: (preset: TimerPreset) => void;
  onAddCustomPreset: (label: string, totalSeconds: number) => void;
  onDeleteCustomPreset: (id: string) => void;
  onUpdateSoundSettings: (next: Partial<SoundSettings>) => void;
  onToggleTestSound: (presetId: SoundPresetId) => void;
  onUploadCustomMp3: (file: File) => Promise<void>;
  onDeleteCustomMp3: () => Promise<void>;
  onRequestNotifications: () => void;
}

const MAX_MP3_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export function PresetsAndSoundPanel({
  presets,
  activeDurationSeconds,
  isTimerRunning,
  soundSettings,
  customSoundMeta,
  previewingPresetId,
  notificationPermission,
  onSelectPreset,
  onAddCustomPreset,
  onDeleteCustomPreset,
  onUpdateSoundSettings,
  onToggleTestSound,
  onUploadCustomMp3,
  onDeleteCustomMp3,
  onRequestNotifications,
}: PresetsAndSoundPanelProps) {
  const [newPresetLabel, setNewPresetLabel] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSavePreset = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeDurationSeconds <= 0) return;
    const label =
      newPresetLabel.trim() || formatCompactDuration(activeDurationSeconds);
    onAddCustomPreset(label, activeDurationSeconds);
    setNewPresetLabel('');
    setShowAddForm(false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError(null);

    const isMp3Name = file.name.toLowerCase().endsWith('.mp3');
    const isMp3Mime =
      file.type === 'audio/mpeg' ||
      file.type === 'audio/mp3' ||
      file.type === 'audio/x-mpeg';

    if (!isMp3Name && !isMp3Mime) {
      setUploadError('Будь ласка, виберіть аудіофайл у форматі MP3.');
      return;
    }

    if (file.size > MAX_MP3_SIZE_BYTES) {
      setUploadError('Файл занадто великий. Максимальний розмір — 25 МБ.');
      return;
    }

    try {
      await onUploadCustomMp3(file);
    } catch {
      setUploadError('Не вдалося зберегти MP3-файл у браузері.');
    }
  };

  const isCustomActive = soundSettings.presetId === 'custom' && customSoundMeta !== null;
  const isCustomPreviewing = previewingPresetId === 'custom';

  return (
    <div className="flex flex-col gap-5">
      {/* Steam Library-Style Quick Presets */}
      <section
        id="presets-section"
        aria-label="Швидкі інтервали"
        className="rounded-md bg-gradient-to-b from-[#1e2938] to-[#17202b] border border-[#2a3f5a] p-5 shadow-lg shadow-black/25"
      >
        <div className="flex items-center justify-between gap-3 pb-3.5 mb-4 border-b border-[#2a3f5a]/80">
          <h2 className="font-display text-base font-semibold tracking-tight text-[#f3f4f6]">
            Бібліотека інтервалів
          </h2>
          {activeDurationSeconds > 0 && (
            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="min-h-[36px] px-2.5 py-1 text-xs font-medium rounded bg-[#2a475e]/70 hover:bg-[#2a475e] text-[#66c0f4] hover:text-white flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Зберегти поточний</span>
            </button>
          )}
        </div>

        {showAddForm && (
          <form
            onSubmit={handleSavePreset}
            className="mb-4 flex items-center gap-2 pb-4 border-b border-[#2a3f5a]/70"
          >
            <input
              type="text"
              value={newPresetLabel}
              onChange={(e) => setNewPresetLabel(e.target.value)}
              maxLength={24}
              placeholder={`Назва (${formatCompactDuration(activeDurationSeconds)})`}
              className="flex-1 min-w-0 h-10 px-3 text-sm rounded bg-[#0e141b] border border-[#2a3f5a] text-white placeholder:text-[#5c6874] focus:outline-none focus:border-[#66c0f4]"
            />
            <button
              type="submit"
              className="min-h-[40px] px-4 py-2 text-xs font-medium rounded bg-gradient-to-b from-[#75b022] to-[#588a1b] hover:from-[#8ed629] hover:to-[#6aa621] text-white transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              Додати
            </button>
          </form>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2">
          {presets.map((preset) => {
            const isSelected =
              !isTimerRunning && activeDurationSeconds === preset.totalSeconds;
            return (
              <div key={preset.id} className="relative flex items-stretch">
                <button
                  type="button"
                  onClick={() => onSelectPreset(preset)}
                  className={`w-full min-h-[44px] px-3 py-2 text-left rounded border text-sm transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                    isSelected
                      ? 'bg-[#253f58] border-[#66c0f4]/70 text-white font-medium'
                      : 'bg-[#111822] border-[#233346] text-[#c7d5e0] hover:bg-[#1e2c3d] hover:text-white hover:border-[#35506d]'
                  }`}
                >
                  <span className="truncate">{preset.label}</span>
                  <span
                    className={`font-mono text-xs tabular-nums shrink-0 ${
                      isSelected ? 'text-[#66c0f4]' : 'text-[#8f98a0]'
                    }`}
                  >
                    {formatCompactDuration(preset.totalSeconds)}
                  </span>
                </button>
                {preset.isCustom && (
                  <button
                    type="button"
                    onClick={() => onDeleteCustomPreset(preset.id)}
                    aria-label={`Видалити інтервал ${preset.label}`}
                    className="ml-1 min-w-[36px] flex items-center justify-center rounded bg-[#111822] border border-[#233346] text-[#8f98a0] hover:text-[#f06b55] hover:border-[#cd412b]/60 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Steam Audio & Notification Settings */}
      <section
        id="sound-section"
        aria-label="Звукові сповіщення"
        className="rounded-md bg-gradient-to-b from-[#1e2938] to-[#17202b] border border-[#2a3f5a] p-5 shadow-lg shadow-black/25"
      >
        <div className="flex items-center justify-between gap-4 pb-3.5 mb-4 border-b border-[#2a3f5a]/80">
          <h2 className="font-display text-base font-semibold tracking-tight text-[#f3f4f6]">
            Звукові сповіщення
          </h2>

          <button
            type="button"
            onClick={() =>
              onUpdateSoundSettings({ enabled: !soundSettings.enabled })
            }
            className={`min-h-[36px] px-3 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              soundSettings.enabled
                ? 'bg-[#2a475e] border-[#3d6c8d] text-[#66c0f4]'
                : 'bg-[#111822] border-[#233346] text-[#8f98a0]'
            }`}
          >
            {soundSettings.enabled ? (
              <>
                <Volume2 className="w-3.5 h-3.5" />
                <span>Увімкнено</span>
              </>
            ) : (
              <>
                <VolumeX className="w-3.5 h-3.5" />
                <span>Вимкнено</span>
              </>
            )}
          </button>
        </div>

        {/* Built-in Sound Presets + Custom MP3 Selector */}
        <div className="space-y-2">
          {SOUND_PRESETS.map((sound) => {
            const isActive = soundSettings.presetId === sound.id;
            const isPreviewing = previewingPresetId === sound.id;
            return (
              <div
                key={sound.id}
                className={`flex items-center justify-between gap-2 rounded border px-3.5 py-2.5 transition-colors ${
                  isActive
                    ? 'bg-[#22394f] border-[#66c0f4]/70'
                    : 'bg-[#111822] border-[#233346] hover:border-[#35506d]'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSoundSettings({ presetId: sound.id, enabled: true })
                  }
                  className="flex-1 text-left min-w-0 cursor-pointer"
                >
                  <p
                    className={`text-sm font-medium truncate ${
                      isActive ? 'text-white' : 'text-[#c7d5e0]'
                    }`}
                  >
                    {sound.name}
                  </p>
                  <p className="text-xs text-[#8f98a0] truncate">
                    {sound.description}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleTestSound(sound.id)}
                  className="min-h-[36px] px-3 py-1.5 text-xs font-medium rounded bg-[#2a475e] hover:bg-[#365c7a] border border-[#3d6c8d]/50 text-[#66c0f4] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isPreviewing ? 'Стоп' : 'Перевірити'}
                </button>
              </div>
            );
          })}

          {/* Custom MP3 Slot */}
          <div
            className={`rounded border px-3.5 py-3 transition-colors ${
              isCustomActive
                ? 'bg-[#22394f] border-[#66c0f4]/70'
                : 'bg-[#111822] border-[#233346] hover:border-[#35506d]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".mp3,audio/mpeg,audio/mp3"
              onChange={handleFileChange}
              className="hidden"
            />

            {customSoundMeta ? (
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSoundSettings({ presetId: 'custom', enabled: true })
                    }
                    className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <Music className="w-4 h-4 text-[#66c0f4] shrink-0" />
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-medium truncate ${
                          isCustomActive ? 'text-white' : 'text-[#c7d5e0]'
                        }`}
                      >
                        {customSoundMeta.name}
                      </p>
                      <p className="text-xs text-[#8f98a0] tabular-nums">
                        Власний MP3 · {formatFileSize(customSoundMeta.size)}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleTestSound('custom')}
                      className="min-h-[36px] px-3 py-1.5 text-xs font-medium rounded bg-[#2a475e] hover:bg-[#365c7a] border border-[#3d6c8d]/50 text-[#66c0f4] hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isCustomPreviewing ? (
                        <>
                          <Square className="w-3 h-3 fill-current" />
                          <span>Стоп</span>
                        </>
                      ) : (
                        <span>Перевірити</span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      title="Замінити MP3-файл"
                      aria-label="Замінити MP3-файл"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded bg-[#18222e] hover:bg-[#2a475e] border border-[#2a3f5a] text-[#8f98a0] hover:text-white transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteCustomMp3()}
                      title="Видалити MP3-файл"
                      aria-label="Видалити MP3-файл"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded bg-[#18222e] hover:bg-[#3a1f24] border border-[#2a3f5a] hover:border-[#cd412b]/60 text-[#8f98a0] hover:text-[#f06b55] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#c7d5e0] truncate">
                    Свій звуковий сигнал (MP3)
                  </p>
                  <p className="text-xs text-[#8f98a0] truncate">
                    Завантажте мелодію з пристрою
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[36px] px-3 py-1.5 text-xs font-medium rounded bg-[#2a475e] hover:bg-[#365c7a] border border-[#3d6c8d]/50 text-[#66c0f4] hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Вибрати MP3</span>
                </button>
              </div>
            )}

            {uploadError && (
              <p className="mt-2 text-xs text-[#f06b55]" role="alert">
                {uploadError}
              </p>
            )}
          </div>
        </div>

        {/* Volume Slider */}
        <div className="mt-5 pt-4 border-t border-[#2a3f5a]/80">
          <div className="flex items-center justify-between text-xs mb-2">
            <label
              htmlFor="alarm-volume"
              className="font-medium text-[#c7d5e0]"
            >
              Гучність сигналу
            </label>
            <span className="font-mono tabular-nums text-[#66c0f4]">
              {Math.round(soundSettings.volume * 100)}%
            </span>
          </div>
          <input
            id="alarm-volume"
            type="range"
            min={0}
            max={100}
            value={Math.round(soundSettings.volume * 100)}
            onChange={(e) =>
              onUpdateSoundSettings({
                volume: Number(e.target.value) / 100,
                enabled: Number(e.target.value) > 0,
              })
            }
            className="w-full h-2 rounded appearance-none cursor-pointer accent-[#66c0f4] bg-[#0e141b]"
          />
        </div>

        {/* Loop Toggle & Browser Notifications */}
        <div className="mt-4 pt-4 border-t border-[#2a3f5a]/80 space-y-3">
          <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[40px]">
            <span className="text-sm text-[#c7d5e0]">
              Повторювати сигнал до зупинки
            </span>
            <input
              type="checkbox"
              checked={soundSettings.loopUntilStopped}
              onChange={(e) =>
                onUpdateSoundSettings({ loopUntilStopped: e.target.checked })
              }
              className="w-4 h-4 rounded accent-[#66c0f4] cursor-pointer"
            />
          </label>

          {notificationPermission !== 'unsupported' && (
            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2 min-w-0">
                <Bell className="w-4 h-4 text-[#66c0f4] shrink-0" />
                <span className="text-sm text-[#c7d5e0] truncate">
                  Сповіщення браузера
                </span>
              </div>
              {notificationPermission === 'granted' ? (
                <span className="text-xs font-medium text-[#8ed629] whitespace-nowrap shrink-0">
                  Дозволено
                </span>
              ) : notificationPermission === 'denied' ? (
                <span className="text-xs text-[#8f98a0] whitespace-nowrap shrink-0">
                  Заблоковано
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onRequestNotifications}
                  className="min-h-[36px] px-3 py-1.5 text-xs font-medium rounded bg-[#2a475e] hover:bg-[#365c7a] text-[#66c0f4] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Увімкнути
                </button>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
