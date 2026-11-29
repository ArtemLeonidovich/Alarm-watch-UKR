// Browser voice capture with real-time Voice Activity Detection (auto-stop on silence)
// and 16kHz mono 16-bit PCM WAV encoding + unlocked AudioContext playback.

let sharedPlaybackCtx: AudioContext | null = null;
let currentSourceNode: AudioBufferSourceNode | null = null;

function getAudioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

export function unlockVoicePlayback(): void {
  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) return;
  if (!sharedPlaybackCtx || sharedPlaybackCtx.state === 'closed') {
    sharedPlaybackCtx = new AudioCtx();
  }
  if (sharedPlaybackCtx.state === 'suspended') {
    void sharedPlaybackCtx.resume();
  }
}

export function stopVoicePlayback(): void {
  if (currentSourceNode) {
    try {
      currentSourceNode.stop();
      currentSourceNode.disconnect();
    } catch {
      // Ignore already stopped
    }
    currentSourceNode = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export async function playReplyAudio(
  wavBase64: string | null,
  fallbackText?: string
): Promise<void> {
  stopVoicePlayback();

  if (wavBase64) {
    const AudioCtx = getAudioContextClass();
    if (AudioCtx) {
      try {
        if (!sharedPlaybackCtx || sharedPlaybackCtx.state === 'closed') {
          sharedPlaybackCtx = new AudioCtx();
        }
        if (sharedPlaybackCtx.state === 'suspended') {
          await sharedPlaybackCtx.resume();
        }
        const binaryStr = window.atob(wavBase64);
        const bytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) {
          bytes[i] = binaryStr.charCodeAt(i);
        }
        const audioBuffer = await sharedPlaybackCtx.decodeAudioData(bytes.buffer.slice(0));
        const source = sharedPlaybackCtx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(sharedPlaybackCtx.destination);
        currentSourceNode = source;
        source.onended = () => {
          if (currentSourceNode === source) {
            currentSourceNode = null;
          }
        };
        source.start(0);
        return;
      } catch {
        // Fallback to HTMLAudioElement below
      }
    }

    try {
      const audio = new Audio(`data:audio/wav;base64,${wavBase64}`);
      await audio.play();
      return;
    } catch {
      // Fallback to SpeechSynthesis below
    }
  }

  if (fallbackText && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      const utter = new SpeechSynthesisUtterance(fallbackText);
      utter.lang = 'uk-UA';
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore synthesis unavailability
    }
  }
}

function downsampleTo16k(samples: Float32Array, sourceRate: number): Int16Array {
  const targetRate = 16000;
  if (sourceRate === targetRate) {
    const out = new Int16Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = sourceRate / targetRate;
  const newLength = Math.max(1, Math.floor(samples.length / ratio));
  const out = new Int16Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += samples[j];
      count++;
    }
    const avg = count > 0 ? sum / count : 0;
    const s = Math.max(-1, Math.min(1, avg));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

function encodeWavBase64(pcm16: Int16Array, sampleRate = 16000): string {
  const byteLength = pcm16.length * 2;
  const buffer = new ArrayBuffer(44 + byteLength);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + byteLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, byteLength, true);

  let offset = 44;
  for (let i = 0; i < pcm16.length; i++) {
    view.setInt16(offset, pcm16[i], true);
    offset += 2;
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return window.btoa(binary);
}

export interface VoiceCaptureCallbacks {
  onLevel: (level: number) => void;
  onSpeechDetected: () => void;
  onComplete: (wavBase64: string) => void;
  onNoSpeech: () => void;
  onError: (message: string) => void;
}

export interface VoiceCaptureSession {
  stopAndSend: () => void;
  cancel: () => void;
}

export async function startAutoVoiceCapture(
  callbacks: VoiceCaptureCallbacks
): Promise<VoiceCaptureSession> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    !navigator.mediaDevices.getUserMedia
  ) {
    throw new Error('Мікрофон не підтримується у цьому браузері.');
  }

  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) {
    throw new Error('AudioContext недоступний у цьому браузері.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  const captureCtx = new AudioCtx();
  if (captureCtx.state === 'suspended') {
    await captureCtx.resume();
  }

  const source = captureCtx.createMediaStreamSource(stream);
  const processor = captureCtx.createScriptProcessor(4096, 1, 1);
  const silentGain = captureCtx.createGain();
  silentGain.gain.value = 0;

  source.connect(processor);
  processor.connect(silentGain);
  silentGain.connect(captureCtx.destination);

  const chunks: Float32Array[] = [];
  const startTime = Date.now();
  let lastSpeechAt = 0;
  let speechFrames = 0;
  let hasSpoken = false;
  let noiseFloorSum = 0;
  let noiseFloorCount = 0;
  let finished = false;

  const cleanup = () => {
    processor.onaudioprocess = null;
    try {
      source.disconnect();
      processor.disconnect();
      silentGain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    for (const track of stream.getTracks()) {
      track.stop();
    }
    if (captureCtx.state !== 'closed') {
      void captureCtx.close();
    }
  };

  const finalize = (sendAudio: boolean) => {
    if (finished) return;
    finished = true;
    cleanup();

    if (!sendAudio) return;

    if (!hasSpoken || chunks.length === 0) {
      callbacks.onNoSpeech();
      return;
    }

    let totalLen = 0;
    for (const c of chunks) totalLen += c.length;
    const merged = new Float32Array(totalLen);
    let pos = 0;
    for (const c of chunks) {
      merged.set(c, pos);
      pos += c.length;
    }

    const pcm16 = downsampleTo16k(merged, captureCtx.sampleRate);
    const wavBase64 = encodeWavBase64(pcm16, 16000);
    callbacks.onComplete(wavBase64);
  };

  processor.onaudioprocess = (event) => {
    if (finished) return;
    const input = event.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(input));

    // Calculate RMS volume
    let sumSq = 0;
    for (let i = 0; i < input.length; i++) {
      sumSq += input[i] * input[i];
    }
    const rms = Math.sqrt(sumSq / input.length);
    const normalized = Math.min(1, rms * 10);
    callbacks.onLevel(normalized);

    const now = Date.now();
    const elapsed = now - startTime;

    // Calibrate room noise during the first 250ms
    if (elapsed < 250) {
      noiseFloorSum += rms;
      noiseFloorCount++;
      return;
    }

    const avgNoise = noiseFloorCount > 0 ? noiseFloorSum / noiseFloorCount : 0.004;
    const threshold = Math.max(0.009, Math.min(0.06, avgNoise * 2.8));

    if (rms > threshold) {
      speechFrames++;
      lastSpeechAt = now;
      if (!hasSpoken && (speechFrames >= 2 || rms > threshold * 1.6)) {
        hasSpoken = true;
        callbacks.onSpeechDetected();
      }
    } else if (!hasSpoken) {
      speechFrames = 0;
    }

    // Auto-send 1.25s after user stops speaking
    if (hasSpoken && now - lastSpeechAt >= 1250) {
      finalize(true);
      return;
    }

    // Stop cleanly if no speech detected within 6 seconds
    if (!hasSpoken && elapsed >= 6000) {
      finalize(false);
      callbacks.onNoSpeech();
      return;
    }

    // Max single command duration 20 seconds
    if (elapsed >= 20000) {
      finalize(true);
    }
  };

  return {
    stopAndSend: () => finalize(true),
    cancel: () => finalize(false),
  };
}
