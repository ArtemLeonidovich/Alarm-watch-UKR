import { ReactNode, memo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronDown,
  Clock,
  GitBranch,
  Monitor,
  Settings,
  SlidersHorizontal,
  Volume2,
  X,
} from 'lucide-react';
import {
  SOUND_PRESETS,
  SoundPresetId,
  SoundSettings,
  TimerPreset,
  CustomSoundMeta,
} from '../types/timer';
import { GitHubUpdateCheckResult } from '../utils/githubUpdate';
import {
  AppUpdateSettingsBody,
  AppearanceSettingsBody,
} from './InterfaceSettingsCard';
import { PresetsLibraryBody, SoundAlertsBody } from './PresetsAndSoundPanel';
import { WindowsPortableBody } from './WindowsPortableCard';

export type SettingsDropdownId =
  | 'presets'
  | 'sound'
  | 'appearance'
  | 'updates'
  | 'windows';

interface SettingsDropdownPanelProps {
  openSections: Record<SettingsDropdownId, boolean>;
  onToggleSection: (id: SettingsDropdownId) => void;
  onClose?: () => void;
  // Presets
  presets: TimerPreset[];
  activeDurationSeconds: number;
  isTimerRunning: boolean;
  onSelectPreset: (preset: TimerPreset) => void;
  onAddCustomPreset: (label: string, totalSeconds: number) => void;
  onDeleteCustomPreset: (id: string) => void;
  // Sound
  soundSettings: SoundSettings;
  customSoundMeta: CustomSoundMeta | null;
  previewingPresetId: SoundPresetId | null;
  notificationPermission: NotificationPermission | 'unsupported';
  onUpdateSoundSettings: (next: Partial<SoundSettings>) => void;
  onToggleTestSound: (presetId: SoundPresetId) => void;
  onUploadCustomMp3: (file: File) => Promise<void>;
  onDeleteCustomMp3: () => Promise<void>;
  onRequestNotifications: () => void;
  // Appearance
  uiScale: number;
  uiTransparency: number;
  onChangeScale: (scale: number) => void;
  onChangeTransparency: (transparency: number) => void;
  onResetAppearance: () => void;
  // Updates
  appVersion: string;
  autoUpdateEnabled: boolean;
  installedSha: string;
  isCheckingUpdate: boolean;
  isUpdatingApp: boolean;
  updateCheckResult: GitHubUpdateCheckResult | null;
  updateStatusMessage: string | null;
  updateError: string | null;
  hasUpdateAvailable: boolean;
  onToggleAutoUpdate: (enabled: boolean) => void;
  onCheckForUpdates: () => Promise<void>;
  onApplyUpdate: () => Promise<void>;
  // Windows Portable
  isWindowsHost: boolean;
  autostartEnabled: boolean;
  autostartLoading: boolean;
  githubRepo: string;
  githubBranch: string;
  onToggleLiveAutostart: (enabled: boolean) => Promise<void>;
}

interface DropdownRowProps {
  id: SettingsDropdownId;
  sectionAnchorId: string;
  title: string;
  summary: string;
  summaryHighlight?: boolean;
  icon: ReactNode;
  isOpen: boolean;
  onToggle: (id: SettingsDropdownId) => void;
  children: ReactNode;
}

function SettingsDropdownRow({
  id,
  sectionAnchorId,
  title,
  summary,
  summaryHighlight = false,
  icon,
  isOpen,
  onToggle,
  children,
}: DropdownRowProps) {
  const contentId = `settings-dropdown-content-${id}`;

  return (
    <div id={sectionAnchorId}>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={contentId}
        onClick={() => onToggle(id)}
        className={`w-full min-h-[52px] px-5 py-3 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer ${
          isOpen
            ? 'bg-[#1b2b3d]/70 text-white'
            : 'hover:bg-[#192636]/75 text-[#e2e8f0]'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-[#66c0f4] shrink-0">{icon}</span>
          <span className="font-display text-sm sm:text-base font-medium truncate">
            {title}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span
            className={`hidden sm:inline text-xs font-mono tabular-nums ${
              summaryHighlight ? 'text-[#8ed629]' : 'text-[#8f98a0]'
            }`}
          >
            {summary}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-[#8f98a0] transition-transform duration-200 ${
              isOpen ? 'rotate-180 text-[#66c0f4]' : ''
            }`}
          />
        </div>
      </button>

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            id={contentId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{
              height: { duration: 0.28, ease: [0.16, 1, 0.3, 1] },
              opacity: { duration: 0.22, ease: 'easeOut' },
            }}
            className="overflow-hidden border-t border-[#233346]/70 bg-[#101822]/45"
          >
            <div className="px-5 pb-5 pt-3.5">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export const SettingsDropdownPanel = memo(function SettingsDropdownPanel({
  openSections,
  onToggleSection,
  onClose,
  presets,
  activeDurationSeconds,
  isTimerRunning,
  onSelectPreset,
  onAddCustomPreset,
  onDeleteCustomPreset,
  soundSettings,
  customSoundMeta,
  previewingPresetId,
  notificationPermission,
  onUpdateSoundSettings,
  onToggleTestSound,
  onUploadCustomMp3,
  onDeleteCustomMp3,
  onRequestNotifications,
  uiScale,
  uiTransparency,
  onChangeScale,
  onChangeTransparency,
  onResetAppearance,
  appVersion,
  autoUpdateEnabled,
  installedSha,
  isCheckingUpdate,
  isUpdatingApp,
  updateCheckResult,
  updateStatusMessage,
  updateError,
  hasUpdateAvailable,
  onToggleAutoUpdate,
  onCheckForUpdates,
  onApplyUpdate,
  isWindowsHost,
  autostartEnabled,
  autostartLoading,
  githubRepo,
  githubBranch,
  onToggleLiveAutostart,
}: SettingsDropdownPanelProps) {
  const activeSoundName =
    soundSettings.presetId === 'custom' && customSoundMeta
      ? customSoundMeta.name
      : SOUND_PRESETS.find((p) => p.id === soundSettings.presetId)?.name ??
        'Сигнал';

  const soundSummary = soundSettings.enabled
    ? `${activeSoundName} · ${Math.round(soundSettings.volume * 100)}%`
    : 'Без звуку';

  const updatesSummary = hasUpdateAvailable
    ? `Версія ${appVersion} · Доступне оновлення`
    : `Версія ${appVersion}`;

  const windowsSummary = isWindowsHost
    ? autostartEnabled
      ? 'Chronometer.exe · Автозапуск увімк.'
      : 'Chronometer.exe · Автозапуск вимк.'
    : 'Chronometer.exe · Windows 10 / 11';

  return (
    <section
      id="settings-section"
      aria-label="Налаштування"
      className="rounded-md steam-panel border border-[#2a3f5a] shadow-lg shadow-black/25 overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-[#2a3f5a]/80 flex items-center justify-between gap-4 bg-[#171d25]/90">
        <div className="flex items-center gap-2.5 min-w-0">
          <Settings className="w-5 h-5 text-[#66c0f4] shrink-0" />
          <h2 className="font-display text-base font-semibold tracking-tight text-[#f3f4f6]">
            Налаштування
          </h2>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs text-[#8f98a0] font-mono tabular-nums whitespace-nowrap">
            Версія {appVersion}
          </span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрити налаштування"
              className="w-7 h-7 rounded flex items-center justify-center text-[#8f98a0] hover:text-white hover:bg-[#2a475e]/60 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="divide-y divide-[#2a3f5a]/70">
        <SettingsDropdownRow
          id="presets"
          sectionAnchorId="presets-section"
          title="Бібліотека інтервалів"
          summary={`${presets.length} інтервалів`}
          icon={<Clock className="w-4 h-4" />}
          isOpen={openSections.presets}
          onToggle={onToggleSection}
        >
          <PresetsLibraryBody
            presets={presets}
            activeDurationSeconds={activeDurationSeconds}
            isTimerRunning={isTimerRunning}
            onSelectPreset={onSelectPreset}
            onAddCustomPreset={onAddCustomPreset}
            onDeleteCustomPreset={onDeleteCustomPreset}
          />
        </SettingsDropdownRow>

        <SettingsDropdownRow
          id="sound"
          sectionAnchorId="sound-section"
          title="Звукові сповіщення"
          summary={soundSummary}
          icon={<Volume2 className="w-4 h-4" />}
          isOpen={openSections.sound}
          onToggle={onToggleSection}
        >
          <SoundAlertsBody
            soundSettings={soundSettings}
            customSoundMeta={customSoundMeta}
            previewingPresetId={previewingPresetId}
            notificationPermission={notificationPermission}
            onUpdateSoundSettings={onUpdateSoundSettings}
            onToggleTestSound={onToggleTestSound}
            onUploadCustomMp3={onUploadCustomMp3}
            onDeleteCustomMp3={onDeleteCustomMp3}
            onRequestNotifications={onRequestNotifications}
          />
        </SettingsDropdownRow>

        <SettingsDropdownRow
          id="appearance"
          sectionAnchorId="appearance-section"
          title="Масштаб і прозорість інтерфейсу"
          summary={`${uiScale}% · Прозорість ${uiTransparency}%`}
          icon={<SlidersHorizontal className="w-4 h-4" />}
          isOpen={openSections.appearance}
          onToggle={onToggleSection}
        >
          <AppearanceSettingsBody
            uiScale={uiScale}
            uiTransparency={uiTransparency}
            onChangeScale={onChangeScale}
            onChangeTransparency={onChangeTransparency}
            onResetAppearance={onResetAppearance}
          />
        </SettingsDropdownRow>

        <SettingsDropdownRow
          id="updates"
          sectionAnchorId="updates-section"
          title="Оновлення програми"
          summary={updatesSummary}
          summaryHighlight={hasUpdateAvailable}
          icon={<GitBranch className="w-4 h-4" />}
          isOpen={openSections.updates}
          onToggle={onToggleSection}
        >
          <AppUpdateSettingsBody
            appVersion={appVersion}
            autoUpdateEnabled={autoUpdateEnabled}
            installedSha={installedSha}
            isCheckingUpdate={isCheckingUpdate}
            isUpdatingApp={isUpdatingApp}
            updateCheckResult={updateCheckResult}
            updateStatusMessage={updateStatusMessage}
            updateError={updateError}
            hasUpdateAvailable={hasUpdateAvailable}
            onToggleAutoUpdate={onToggleAutoUpdate}
            onCheckForUpdates={onCheckForUpdates}
            onApplyUpdate={onApplyUpdate}
          />
        </SettingsDropdownRow>

        <SettingsDropdownRow
          id="windows"
          sectionAnchorId="windows-section"
          title={
            isWindowsHost
              ? 'Програма Windows · Системні параметри'
              : 'Програма для Windows (без встановлення)'
          }
          summary={windowsSummary}
          icon={<Monitor className="w-4 h-4" />}
          isOpen={openSections.windows}
          onToggle={onToggleSection}
        >
          <WindowsPortableBody
            isWindowsHost={isWindowsHost}
            autostartEnabled={autostartEnabled}
            autostartLoading={autostartLoading}
            githubRepo={githubRepo}
            githubBranch={githubBranch}
            autoUpdateEnabled={autoUpdateEnabled}
            onToggleLiveAutostart={onToggleLiveAutostart}
          />
        </SettingsDropdownRow>
      </div>
    </section>
  );
});
