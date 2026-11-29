import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Send, Square, Volume2, X } from 'lucide-react';
import { TimerStatus } from '../types/timer';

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
  onExecuteActions: (actions: AssistantClientAction[]) => void;
  onClose: () => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Помилка читання аудіо.'));
    reader.readAsDataURL(blob);
  });
}

export function GeminiVoiceAssistantBar({
  isOpen,
  triggerRecordNonce,
  timerStatus,
  initialSeconds,
  remainingSeconds,
  timerLabel,
  onExecuteActions,
  onClose,
}: GeminiVoiceBarProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [textInput, setTextInput] = useState('');
  const [transcript, setTranscript] = useState<string | null>(null);
  const [replyText, setReplyText] = useState<string | null>(null);
  const [replyAudioBase64, setReplyAudioBase64] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const cancelledRef = useRef<boolean>(false);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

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

  const stopMediaTracks = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  };

  const stopReplyPlayback = () => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current = null;
    }
  };

  const playReplyWav = (base64: string) => {
    stopReplyPlayback();
    const audio = new Audio(`data:audio/wav;base64,${base64}`);
    audioPlayerRef.current = audio;
    void audio.play().catch(() => {
      // Ignore autoplay blocks
    });
  };

  const sendCommand = async (payload: {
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
      if (data.audioBase64) {
        playReplyWav(data.audioBase64);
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
  };

  const startRecording = async () => {
    if (isRecording || isProcessing) return;
    stopReplyPlayback();
    setErrorMsg(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setErrorMsg('Мікрофон не підтримується у цьому браузері. Введіть команду текстом.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      cancelledRef.current = false;

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stopMediaTracks();
        setIsRecording(false);
        if (cancelledRef.current) {
          chunksRef.current = [];
          return;
        }
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];
        if (blob.size < 256) {
          setErrorMsg('Запис занадто короткий. Спробуйте ще раз.');
          return;
        }
        void blobToBase64(blob).then((audioBase64) =>
          sendCommand({ audioBase64, mimeType })
        );
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordSeconds(0);
      setIsRecording(true);
    } catch {
      stopMediaTracks();
      setErrorMsg('Доступ до мікрофона відхилено. Ви можете ввести команду текстом нижче.');
    }
  };

  const stopRecording = (cancel = false) => {
    cancelledRef.current = cancel;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopMediaTracks();
      setIsRecording(false);
    }
  };

  // Trigger recording automatically when button clicked
  useEffect(() => {
    if (isOpen && triggerRecordNonce > 0) {
      void startRecording();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [triggerRecordNonce]);

  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => {
      setRecordSeconds((prev) => {
        if (prev >= 29) {
          stopRecording(false);
          return prev;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRecording]);

  useEffect(() => {
    if (!isOpen) {
      stopRecording(true);
      stopReplyPlayback();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    return () => {
      stopRecording(true);
      stopReplyPlayback();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = textInput.trim();
    if (!cmd || isProcessing) return;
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
          <Mic className="w-4 h-4 text-[#66c0f4] shrink-0" />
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

      {/* Live Recording / Processing Controls */}
      {isRecording ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded bg-[#16202d] border border-[#cd412b]/60 px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-medium text-[#f06b55]">
              Запис голосу...
            </span>
            <span className="font-mono text-xs tabular-nums text-[#c7d5e0]">
              00:{String(recordSeconds).padStart(2, '0')}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => stopRecording(true)}
              className="min-h-[36px] px-3 py-1.5 text-xs font-medium rounded bg-[#1e252e] hover:bg-[#27303c] text-[#8f98a0] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Скасувати
            </button>
            <button
              type="button"
              onClick={() => stopRecording(false)}
              className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded bg-[#cd412b] hover:bg-[#e04b33] text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>Стоп і надіслати</span>
            </button>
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
            onClick={() => void startRecording()}
            className="min-h-[40px] px-4 py-2 rounded bg-gradient-to-b from-[#2f88d6] to-[#1d6ab0] hover:from-[#439ceb] hover:to-[#287cc9] text-white text-xs font-medium border border-[#66c0f4]/40 flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Mic className="w-4 h-4" />
            <span>Говорити</span>
          </button>

          <form onSubmit={handleTextSubmit} className="flex-1 flex items-center gap-2">
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Або введіть команду (напр. Постав таймер на 5 хвилин)"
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
              {replyAudioBase64 && (
                <button
                  type="button"
                  onClick={() => playReplyWav(replyAudioBase64)}
                  title="Повторити озвучення"
                  aria-label="Повторити озвучення відповіді"
                  className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded bg-[#18222e] hover:bg-[#2a475e] text-[#66c0f4] shrink-0 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                </button>
              )}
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
