import {
  Check,
  GitBranch,
  Lock,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { GitHubUpdateCheckResult } from '../utils/githubUpdate';

interface InterfaceSettingsCardProps {
  uiScale: number;
  uiTransparency: number;
  onChangeScale: (scale: number) => void;
  onChangeTransparency: (transparency: number) => void;
  onResetAppearance: () => void;
  // GitHub Update Props
  githubRepo: string;
  githubBranch: string;
  autoUpdateEnabled: boolean;
  installedSha: string;
  isCheckingUpdate: boolean;
  isUpdatingApp: boolean;
  updateCheckResult: GitHubUpdateCheckResult | null;
  updateStatusMessage: string | null;
  updateError: string | null;
  hasUpdateAvailable: boolean;
  onChangeGithubBranch: (branch: string) => void;
  onToggleAutoUpdate: (enabled: boolean) => void;
  onCheckForUpdates: () => Promise<void>;
  onApplyUpdate: () => Promise<void>;
}

const SCALE_PRESETS = [80, 90, 100, 110, 125];
const TRANSPARENCY_PRESETS = [0, 20, 45, 70];

function formatCommitDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('uk-UA', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function InterfaceSettingsCard({
  uiScale,
  uiTransparency,
  onChangeScale,
  onChangeTransparency,
  onResetAppearance,
  githubRepo,
  githubBranch,
  autoUpdateEnabled,
  installedSha,
  isCheckingUpdate,
  isUpdatingApp,
  updateCheckResult,
  updateStatusMessage,
  updateError,
  hasUpdateAvailable,
  onChangeGithubBranch,
  onToggleAutoUpdate,
  onCheckForUpdates,
  onApplyUpdate,
}: InterfaceSettingsCardProps) {
  const isModified = uiScale !== 100 || uiTransparency !== 0;

  return (
    <section
      id="appearance-section"
      aria-label="Налаштування інтерфейсу та оновлення"
      className="rounded-md steam-panel border border-[#2a3f5a] p-5 sm:p-6 shadow-lg shadow-black/25"
    >
      {/* Scaling & Transparency Header */}
      <div className="flex items-center justify-between gap-4 pb-3.5 mb-4 border-b border-[#2a3f5a]/80">
        <div className="flex items-center gap-2.5 min-w-0">
          <SlidersHorizontal className="w-5 h-5 text-[#66c0f4] shrink-0" />
          <h2 className="font-display text-base font-semibold tracking-tight text-[#f3f4f6] truncate">
            Налаштування інтерфейсу
          </h2>
        </div>
        {isModified && (
          <button
            type="button"
            onClick={onResetAppearance}
            className="min-h-[34px] px-2.5 py-1 text-xs font-medium rounded bg-[#2a475e]/70 hover:bg-[#2a475e] text-[#66c0f4] hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Скинути</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* UI Scaling Control */}
        <div className="rounded steam-well border border-[#233346] p-4 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between text-xs mb-2.5">
              <label
                htmlFor="ui-scale-range"
                className="font-medium text-[#f3f4f6]"
              >
                Масштаб інтерфейсу
              </label>
              <span className="font-mono tabular-nums text-[#66c0f4]">
                {uiScale}%
              </span>
            </div>
            <input
              id="ui-scale-range"
              type="range"
              min={75}
              max={125}
              step={5}
              value={uiScale}
              onChange={(e) => onChangeScale(Number(e.target.value))}
              className="w-full h-2 rounded appearance-none cursor-pointer accent-[#66c0f4] bg-[#0a0f15]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {SCALE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onChangeScale(preset)}
                className={`min-h-[32px] px-2.5 py-1 text-xs font-mono tabular-nums rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  uiScale === preset
                    ? 'bg-[#253f58] border-[#66c0f4]/70 text-white'
                    : 'bg-[#0e141b] border-[#233346] text-[#8f98a0] hover:text-white hover:border-[#35506d]'
                }`}
              >
                {preset}%
              </button>
            ))}
          </div>
        </div>

        {/* UI Transparency Control */}
        <div className="rounded steam-well border border-[#233346] p-4 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between text-xs mb-2.5">
              <label
                htmlFor="ui-transparency-range"
                className="font-medium text-[#f3f4f6]"
              >
                Прозорість панелей
              </label>
              <span className="font-mono tabular-nums text-[#66c0f4]">
                {uiTransparency}%
              </span>
            </div>
            <input
              id="ui-transparency-range"
              type="range"
              min={0}
              max={70}
              step={5}
              value={uiTransparency}
              onChange={(e) => onChangeTransparency(Number(e.target.value))}
              className="w-full h-2 rounded appearance-none cursor-pointer accent-[#66c0f4] bg-[#0a0f15]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {TRANSPARENCY_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onChangeTransparency(preset)}
                className={`min-h-[32px] px-2.5 py-1 text-xs font-mono tabular-nums rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  uiTransparency === preset
                    ? 'bg-[#253f58] border-[#66c0f4]/70 text-white'
                    : 'bg-[#0e141b] border-[#233346] text-[#8f98a0] hover:text-white hover:border-[#35506d]'
                }`}
              >
                {preset}%
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* GitHub Auto-Update & Update Program Section */}
      <div
        id="updates-section"
        className="mt-6 pt-5 border-t border-[#2a3f5a]/80 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-[#66c0f4] shrink-0" />
            <h3 className="font-display text-sm font-semibold text-[#f3f4f6]">
              Оновлення програми з GitHub
            </h3>
          </div>
          <span className="text-xs text-[#8f98a0] font-mono tabular-nums">
            Версія 1.0.0{installedSha ? ` · ${installedSha.slice(0, 7)}` : ''}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-8">
            <label
              htmlFor="github-repo-input"
              className="flex items-center justify-between gap-2 text-xs text-[#8f98a0] mb-1.5"
            >
              <span>Репозиторій GitHub</span>
              <span className="inline-flex items-center gap-1 text-[#66c0f4]">
                <Lock className="w-3 h-3" />
                <span>Зафіксовано</span>
              </span>
            </label>
            <div className="relative">
              <input
                id="github-repo-input"
                type="text"
                value={githubRepo}
                readOnly
                disabled
                aria-readonly="true"
                title="Офіційний репозиторій зафіксовано"
                className="w-full h-10 pl-3 pr-9 text-sm rounded bg-[#0a0f15] border border-[#233346] text-[#9fb2c7] cursor-not-allowed select-all focus:outline-none"
              />
              <Lock
                aria-hidden="true"
                className="w-3.5 h-3.5 text-[#5c6874] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
            </div>
          </div>
          <div className="sm:col-span-4">
            <label
              htmlFor="github-branch-input"
              className="block text-xs text-[#8f98a0] mb-1.5"
            >
              Гілка
            </label>
            <input
              id="github-branch-input"
              type="text"
              value={githubBranch}
              onChange={(e) => onChangeGithubBranch(e.target.value)}
              placeholder="main"
              className="w-full h-10 px-3 text-sm font-mono rounded bg-[#0e141b] border border-[#2a3f5a] text-[#f3f4f6] placeholder:text-[#5c6874] focus:outline-none focus:border-[#66c0f4] transition-colors"
            />
          </div>
        </div>

        {/* Auto-update Checkbox */}
        <label className="flex items-center justify-between gap-3 rounded steam-well border border-[#233346] hover:border-[#35506d] px-4 py-3 cursor-pointer transition-colors">
          <div className="min-w-0">
            <p className="text-sm font-medium text-[#f3f4f6]">
              Автоматичне оновлення з GitHub
            </p>
            <p className="text-xs text-[#8f98a0] mt-0.5">
              Автоматично оновлювати програму, якщо в репозиторії на GitHub з’являться нові зміни
            </p>
          </div>
          <span
            className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
              autoUpdateEnabled
                ? 'bg-[#1a9fff] border-[#66c0f4] text-white'
                : 'bg-[#0e141b] border-[#3d546e] text-transparent'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
          </span>
          <input
            type="checkbox"
            checked={autoUpdateEnabled}
            onChange={(e) => onToggleAutoUpdate(e.target.checked)}
            className="sr-only"
          />
        </label>

        {/* Update Status / Result */}
        {updateCheckResult && (
          <div className="rounded steam-well border border-[#233346] px-4 py-3 text-xs space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-[#f3f4f6]">
                {updateCheckResult.repo} · {updateCheckResult.branch}
                {updateCheckResult.releaseTag
                  ? ` · ${updateCheckResult.releaseTag}`
                  : ''}
              </span>
              <span className="font-mono tabular-nums text-[#66c0f4]">
                {updateCheckResult.shortSha}
                {updateCheckResult.commitDate
                  ? ` · ${formatCommitDate(updateCheckResult.commitDate)}`
                  : ''}
              </span>
            </div>
            {updateCheckResult.commitMessage && (
              <p className="text-[#8f98a0] truncate">
                Останній коміт: {updateCheckResult.commitMessage}
              </p>
            )}
          </div>
        )}

        {updateStatusMessage && (
          <p className="text-xs text-[#8ed629]" role="status">
            {updateStatusMessage}
          </p>
        )}

        {updateError && (
          <p className="text-xs text-[#f06b55]" role="alert">
            {updateError}
          </p>
        )}

        {/* Update Buttons */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={isCheckingUpdate || isUpdatingApp}
            onClick={() => void onCheckForUpdates()}
            className="min-h-[42px] px-4 py-2 rounded bg-[#2a475e] hover:bg-[#365c7a] disabled:opacity-60 text-[#66c0f4] hover:text-white border border-[#3d6c8d]/50 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isCheckingUpdate ? 'Перевірка...' : 'Перевірити оновлення'}
          </button>

          <button
            type="button"
            disabled={isUpdatingApp || isCheckingUpdate}
            onClick={() => void onApplyUpdate()}
            className="min-h-[42px] px-5 py-2 rounded bg-gradient-to-b from-[#75b022] to-[#588a1b] hover:from-[#8ed629] hover:to-[#6aa621] disabled:opacity-60 text-[#e5f8c8] hover:text-white border border-[#8ed629]/40 shadow-md shadow-black/25 text-xs font-medium flex items-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isUpdatingApp ? 'animate-spin' : ''}`}
            />
            <span>
              {isUpdatingApp
                ? 'Оновлення...'
                : hasUpdateAvailable
                ? 'Оновити зараз'
                : 'Оновити програму'}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
