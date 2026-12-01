import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Send, Square, Volume2, X } from 'lucide-react';
import { TimerStatus } from '../types/timer';
import {
  VoiceCaptureSession,
  playReplyAudio,
  startAutoVoiceCapture,
  stopVoicePlayback,
  unlockVoicePlayback,
} from '../utils/voiceRecorder';

export interface AssistantClientAction {
  type:
    | 'set_timer'
    | 'start_timer'
    | 'pause_timer'
    | 'reset_timer'
    | 'add_time'
    | 'stop_alarm'
    | 'set_sound_enabled';
  args: Record<string, unknown>;
}

interface GeminiVoiceBarProps {
  isOpen: boolean;
  triggerRecordNonce: number;
  timerStatus: TimerStatus;
  initialSeconds: number;
  remainingSeconds: number;
  timerLabel: string;
  onListeningChange: (listening: boolean) => void;
  onExecuteActions: (actions: AssistantClientAction[]) => void;
  onClose: () => void;
}

export function GeminiVoiceAssistantBar({
  isOpen,
  triggerRecordNonce,
  timerStatus,
  initialSeconds,
  remainingSeconds,
  timerLabel,
  onListeningChange,
  onExecuteActions,
  onClose,
}: GeminiVoiceBarProps) {
  const [isListening, setIsListening] = useState(false);
  const [speechDetected, setSpeechDetected] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [textInput, setTextInput] = useState('');
  const [transcript, setTranscript] = useState<string | null>(null);
  const [replyText, setReplyText] = useState<string | null>(null);
  const [replyAudioBase64, setReplyAudioBase64] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const captureSessionRef = useRef<VoiceCaptureSession | null>(null);
  const isListeningRef = useRef(false);
  const speechDetectedRef = useRef(false);

  const timerContextRef = useRef({
    status: timerStatus,
    initialSeconds,
    remainingSeconds,
    timerLabel,
  });
  timerContextRef.current = {
    status: timerStatus,
    initialSeconds,
    remainingSeconds,
    timerLabel,
  };

  useEffect(() => {
    isListeningRef.current = isListening;
    onListeningChange(isListening);
  }, [isListening, onListeningChange]);

  const sendCommand = useCallback(
    async (payload: {
      audioBase64?: string;
      mimeType?: string;
      textCommand?: string;
    }) => {
      setIsProcessing(true);
      setErrorMsg(null);
      try {
        const ctx = timerContextRef.current;
        const resp = await fetch('/api/gemini/voice-assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            speakReply: true,
            context: {
              ...ctx,
              currentTime: new Date().toLocaleTimeString('uk-UA'),
            },
          }),
        });
        const data = (await resp.json()) as {
          transcript?: string;
          replyText?: string;
          actions?: AssistantClientAction[];
          audioBase64?: string | null;
          error?: string;
        };
        if (!resp.ok) {
          throw new Error(data.error || 'Помилка голосового помічника Gemini.');
        }

        setTranscript(data.transcript ?? null);
        setReplyText(data.replyText ?? null);
        setReplyAudioBase64(data.audioBase64 ?? null);

        if (data.actions && data.actions.length > 0) {
          onExecuteActions(data.actions);
        }
        if (data.audioBase64 || data.replyText) {
          void playReplyAudio(data.audioBase64 ?? null, data.replyText ?? undefined);
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Не вдалося виконати голосову команду.'
        );
      } finally {
        setIsProcessing(false);
      }
    },
    [onExecuteActions]
  );

  const startAutoListening = useCallback(async () => {
    if (isListeningRef.current || isProcessing) return;

    unlockVoicePlayback();
    stopVoicePlayback();
    setErrorMsg(null);
    setSpeechDetected(false);
    speechDetectedRef.current = false;
    setAudioLevel(0);

    try {
      setIsListening(true);
      const session = await startAutoVoiceCapture({
        onLevel: (level) => {
          setAudioLevel(level);
        },
        onSpeechDetected: () => {
          speechDetectedRef.current = true;
          setSpeechDetected(true);
        },
        onComplete: (wavBase64) => {
          captureSessionRef.current = null;
          setIsListening(false);
          setAudioLevel(0);
          void sendCommand({ audioBase64: wavBase64, mimeType: 'audio/wav' });
        },
        onNoSpeech: () => {
          captureSessionRef.current = null;
          setIsListening(false);
          setAudioLevel(0);
          setErrorMsg('Голосової команди не виявлено. Натисніть кнопку Gemini та говоріть одразу.');
        },
        onError: (msg) => {
          captureSessionRef.current = null;
          setIsListening(false);
          setAudioLevel(0);
          setErrorMsg(msg);
        },
      });
      captureSessionRef.current = session;
    } catch (err) {
      captureSessionRef.current = null;
      setIsListening(false);
      setAudioLevel(0);
      const raw = err instanceof Error ? err.message : '';
      if (raw.includes('підтримується')) {
        setErrorMsg(raw);
      } else {
        setErrorMsg(
          'Немає доступу до мікрофона. Надайте дозвіл або введіть команду текстом нижче.'
        );
      }
    }
  }, [isProcessing, sendCommand]);

  // Handle button click from CountdownInstrument:
  // If idle -> start listening automatically; if already listening -> stop & send (or cancel if silent)
  useEffect(() => {
    if (!isOpen || triggerRecordNonce === 0) return;

    if (isListeningRef.current && captureSessionRef.current) {
      if (speechDetectedRef.current) {
        captureSessionRef.current.stopAndSend();
      } else {
        captureSessionRef.current.cancel();
        captureSessionRef.current = null;
        setIsListening(false);
        setAudioLevel(0);
      }
      return;
    }

    void startAutoListening();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [triggerRecordNonce]);

  useEffect(() => {
    if (!isOpen) {
      if (captureSessionRef.current) {
        captureSessionRef.current.cancel();
        captureSessionRef.current = null;
      }
      setIsListening(false);
      stopVoicePlayback();
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (captureSessionRef.current) {
        captureSessionRef.current.cancel();
        captureSessionRef.current = null;
      }
      stopVoicePlayback();
    };
  }, []);

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = textInput.trim();
    if (!cmd || isProcessing) return;
    unlockVoicePlayback();
    setTextInput('');
    void sendCommand({ textCommand: cmd });
  };

  if (!isOpen) return null;

  return (
    <div
      role="region"
      aria-label="Голосовий помічник Gemini"
      className="mt-4 rounded steam-well border border-[#2a475e] p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <svg
            viewBox="0 0 24 24"
            className="w-4 h-4 shrink-0"
            aria-hidden="true"
          >
            <defs>
              <linearGradient
                id="gemini-bar-sparkle"
                x1="2"
                y1="2"
                x2="22"
                y2="22"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#9B72CB" />
                <stop offset="50%" stopColor="#4285F4" />
                <stop offset="100%" stopColor="#66C0F4" />
              </linearGradient>
            </defs>
            <path
              d="M12 2C12.45 7.35 16.65 11.55 22 12C16.65 12.45 12.45 16.65 12 22C11.55 16.65 7.35 12.45 2 12C7.35 11.55 11.55 7.35 12 2Z"
              fill="url(#gemini-bar-sparkle)"
            />
          </svg>
          <span className="font-display text-sm font-semibold text-white truncate">
            Голосовий помічник Gemini
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Закрити голосового помічника"
          className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded text-[#8f98a0] hover:text-white hover:bg-[#1e2c3d] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Auto-Recording with Silence Detection / Processing / Ready */}
      {isListening ? (
        <div className="rounded bg-[#16202d] border border-[#1a9fff]/60 px-3.5 py-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#66c0f4]">
              {speechDetected
                ? 'Запис голосу... Надішлю автоматично після паузи'
                : 'Слухаю... Скажіть команду зараз'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  captureSessionRef.current?.cancel();
                  captureSessionRef.current = null;
                  setIsListening(false);
                  setAudioLevel(0);
                }}
                className="min-h-[34px] px-3 py-1 text-xs font-medium rounded bg-[#1e252e] hover:bg-[#27303c] text-[#8f98a0] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Скасувати
              </button>
              <button
                type="button"
                onClick={() => captureSessionRef.current?.stopAndSend()}
                className="min-h-[34px] px-3 py-1 text-xs font-semibold rounded bg-[#2a475e] hover:bg-[#365c7a] text-[#66c0f4] hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Надіслати зараз</span>
              </button>
            </div>
          </div>

          {/* Live Voice Input Level Meter */}
          <div className="h-1.5 w-full rounded bg-[#0e141b] overflow-hidden">
            <div
              className="h-full bg-[#66c0f4] transition-transform duration-75 origin-left"
              style={{ transform: `scaleX(${Math.max(0.04, audioLevel)})` }}
            />
          </div>
        </div>
      ) : isProcessing ? (
        <div className="flex items-center gap-2.5 rounded bg-[#16202d] border border-[#2a475e] px-3.5 py-2.5 text-xs text-[#66c0f4]">
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          <span>Gemini розпізнає команду та виконує дію...</span>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <button
            type="button"
            onClick={() => void startAutoListening()}
            className="min-h-[40px] px-4 py-2 rounded bg-gradient-to-b from-[#2f88d6] to-[#1d6ab0] hover:from-[#439ceb] hover:to-[#287cc9] text-white text-xs font-medium border border-[#66c0f4]/40 flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Mic className="w-4 h-4" />
            <span>Сказати команду</span>
          </button>

          <form onSubmit={handleTextSubmit} className="flex-1 flex items-center gap-2">
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Або введіть текстом (напр. Постав таймер на 5 хвилин)"
              className="flex-1 min-w-0 h-10 px-3 text-xs rounded bg-[#0e141b] border border-[#2a3f5a] text-[#f3f4f6] placeholder:text-[#5c6874] focus:outline-none focus:border-[#66c0f4]"
            />
            <button
              type="submit"
              disabled={!textInput.trim()}
              aria-label="Надіслати текстову команду"
              className="min-h-[40px] min-w-[40px] px-3 rounded bg-[#2a475e] hover:bg-[#365c7a] disabled:opacity-50 text-[#66c0f4] hover:text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Transcript & Reply Display */}
      {(transcript || replyText) && (
        <div className="rounded bg-[#0e141b] border border-[#233346] px-3.5 py-2.5 text-xs space-y-1.5">
          {transcript && (
            <p className="text-[#8f98a0]">
              Ви: <span className="text-[#c7d5e0]">«{transcript}»</span>
            </p>
          )}
          {replyText && (
            <div className="flex items-start justify-between gap-2">
              <p className="text-[#66c0f4] leading-relaxed">
                Gemini: <span className="text-white">{replyText}</span>
              </p>
              <button
                type="button"
                onClick={() => {
                  unlockVoicePlayback();
                  void playReplyAudio(replyAudioBase64, replyText);
                }}
                title="Повторити озвучення"
                aria-label="Повторити озвучення відповіді"
                className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded bg-[#18222e] hover:bg-[#2a475e] text-[#66c0f4] shrink-0 cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <p className="text-xs text-[#f06b55]" role="alert">
          {errorMsg}
        </p>
      )}
    </div>
  );
}
