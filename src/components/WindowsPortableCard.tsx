import { memo, useState } from 'react';
import { Check, Download, Monitor, Power } from 'lucide-react';

interface WindowsPortableCardProps {
  isWindowsHost: boolean;
  autostartEnabled: boolean;
  autostartLoading: boolean;
  githubRepo: string;
  githubBranch: string;
  autoUpdateEnabled: boolean;
  onToggleLiveAutostart: (enabled: boolean) => Promise<void>;
}

export const WindowsPortableCard = memo(function WindowsPortableCard({
  isWindowsHost,
  autostartEnabled,
  autostartLoading,
  githubRepo,
  githubBranch,
  autoUpdateEnabled,
  onToggleLiveAutostart,
}: WindowsPortableCardProps) {
  const [downloadWithAutostart, setDownloadWithAutostart] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleDownload = async () => {
    setIsDownloading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({
        autostart: downloadWithAutostart ? '1' : '0',
        autoUpdate: autoUpdateEnabled ? '1' : '0',
        repo: githubRepo.trim(),
        branch: githubBranch.trim() || 'main',
      });
      const url = `/api/download-windows?${params.toString()}`;
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error('Помилка завантаження');
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = 'Chronometer-Windows-Portable.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      setErrorMsg('Не вдалося сформувати архів для Windows. Спробуйте ще раз.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <section
      id="windows-section"
      aria-label="Програма для Windows"
      className="rounded-md steam-panel border border-[#2a3f5a] p-5 sm:p-6 shadow-lg shadow-black/25"
    >
      <div className="flex items-center justify-between gap-4 pb-3.5 mb-4 border-b border-[#2a3f5a]/80">
        <div className="flex items-center gap-2.5 min-w-0">
          <Monitor className="w-5 h-5 text-[#66c0f4] shrink-0" />
          <h2 className="font-display text-base font-semibold tracking-tight text-[#f3f4f6] truncate">
            {isWindowsHost
              ? 'Програма Windows · Системні параметри'
              : 'Програма для Windows (без встановлення)'}
          </h2>
        </div>
        <span className="text-xs text-[#8f98a0] whitespace-nowrap shrink-0">
          Windows 10 / 11
        </span>
      </div>

      {isWindowsHost ? (
        <div className="space-y-4">
          <p className="text-sm text-[#c7d5e0] leading-relaxed">
            Додаток запущено локально у портативному режимі без інсталяції. Усі
            таймери, інтервали та власні MP3-мелодії зберігаються на вашому ПК.
          </p>

          <div className="rounded steam-well border border-[#233346] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Power
                className={`w-4 h-4 mt-0.5 shrink-0 ${
                  autostartEnabled ? 'text-[#8ed629]' : 'text-[#8f98a0]'
                }`}
              />
              <div>
                <p className="text-sm font-medium text-white">
                  Автоматичний запуск із Windows
                </p>
                <p className="text-xs text-[#8f98a0] mt-0.5">
                  {autostartEnabled
                    ? 'Увімкнено · Програма стартує після входу в систему'
                    : 'Вимкнено · Запуск лише вручну через Chronometer.exe'}
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={autostartEnabled}
              disabled={autostartLoading}
              onClick={() => void onToggleLiveAutostart(!autostartEnabled)}
              className={`min-h-[40px] px-4 py-2 rounded text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                autostartEnabled
                  ? 'bg-gradient-to-b from-[#75b022] to-[#588a1b] border-[#8ed629]/40 text-white'
                  : 'bg-[#2a475e] hover:bg-[#365c7a] border-[#3d6c8d]/50 text-[#66c0f4] hover:text-white'
              }`}
            >
              {autostartLoading
                ? 'Збереження...'
                : autostartEnabled
                ? 'Увімкнено'
                : 'Увімкнути'}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-[#c7d5e0] leading-relaxed">
            Завантажте портативну версію для Windows: розпакуйте архів у будь-яку
            папку або на флешку та запускайте без інсталяції. Програма працює
            офлайн в окремому вікні й підтримує керування автозапуском Windows.
          </p>

          <label className="flex items-center justify-between gap-3 rounded steam-well border border-[#233346] hover:border-[#35506d] px-4 py-3 cursor-pointer transition-colors">
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#f3f4f6]">
                Автоматичний запуск із Windows
              </p>
              <p className="text-xs text-[#8f98a0] mt-0.5">
                Активувати автозапуск при першому відкритті програми (можна змінити пізніше)
              </p>
            </div>
            <span
              className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                downloadWithAutostart
                  ? 'bg-[#1a9fff] border-[#66c0f4] text-white'
                  : 'bg-[#0e141b] border-[#3d546e] text-transparent'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
            </span>
            <input
              type="checkbox"
              checked={downloadWithAutostart}
              onChange={(e) => setDownloadWithAutostart(e.target.checked)}
              className="sr-only"
            />
          </label>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
            <p className="text-xs text-[#8f98a0] leading-relaxed">
              Після завантаження розпакуйте архів і запустіть{' '}
              <span className="font-mono text-[#c7d5e0]">Chronometer.exe</span>
            </p>

            <button
              type="button"
              disabled={isDownloading}
              onClick={() => void handleDownload()}
              className="min-h-[44px] px-5 py-2.5 rounded bg-gradient-to-b from-[#2f88d6] to-[#1d6ab0] hover:from-[#439ceb] hover:to-[#287cc9] disabled:opacity-60 text-white font-medium text-sm border border-[#66c0f4]/40 shadow-md shadow-black/25 flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>
                {isDownloading
                  ? 'Підготовка архіву...'
                  : 'Завантажити для Windows (.zip)'}
              </span>
            </button>
          </div>

          {errorMsg && (
            <p className="text-xs text-[#f06b55]" role="alert">
              {errorMsg}
            </p>
          )}
        </div>
      )}
    </section>
  );
});
