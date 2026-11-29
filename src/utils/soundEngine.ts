import { SoundPresetId } from '../types/timer';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private loopTimerId: number | null = null;
  private activeNodes: AudioNode[] = [];
  private customAudio: HTMLAudioElement | null = null;
  private customObjectUrl: string | null = null;

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setCustomAudio(blob: Blob | null): void {
    this.stopCustomAudio();
    if (this.customObjectUrl) {
      URL.revokeObjectURL(this.customObjectUrl);
      this.customObjectUrl = null;
    }
    this.customAudio = null;

    if (blob && typeof window !== 'undefined') {
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.preload = 'auto';
      this.customObjectUrl = url;
      this.customAudio = audio;
    }
  }

  public hasCustomAudio(): boolean {
    return this.customAudio !== null;
  }

  public setLiveVolume(volume: number): void {
    if (this.customAudio) {
      this.customAudio.volume = Math.min(1, Math.max(0, volume));
    }
  }

  public unlock(): void {
    const ctx = this.getContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  }

  private stopCustomAudio(): void {
    if (this.customAudio) {
      this.customAudio.onended = null;
      this.customAudio.pause();
      this.customAudio.currentTime = 0;
      this.customAudio.loop = false;
    }
  }

  public stop(): void {
    if (this.loopTimerId !== null) {
      window.clearInterval(this.loopTimerId);
      this.loopTimerId = null;
    }
    for (const node of this.activeNodes) {
      try {
        if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
          (node as OscillatorNode).stop();
        }
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeNodes = [];
    this.stopCustomAudio();
  }

  public playOnce(
    presetId: SoundPresetId,
    volume: number,
    onEnded?: () => void
  ): void {
    if (volume <= 0) {
      onEnded?.();
      return;
    }

    if (presetId === 'custom') {
      if (this.customAudio) {
        this.stopCustomAudio();
        this.customAudio.volume = Math.min(1, Math.max(0.01, volume));
        this.customAudio.loop = false;
        this.customAudio.currentTime = 0;
        this.customAudio.onended = () => {
          onEnded?.();
        };
        void this.customAudio.play().catch(() => {
          this.playSynthOnce('bell', volume);
          onEnded?.();
        });
        return;
      }
      // Graceful fallback if custom preset is active without file
      this.playSynthOnce('bell', volume);
      onEnded?.();
      return;
    }

    this.playSynthOnce(presetId, volume);
    if (onEnded) {
      window.setTimeout(onEnded, 950);
    }
  }

  public startAlarm(presetId: SoundPresetId, volume: number, loop: boolean): void {
    this.stop();
    if (volume <= 0) return;

    if (presetId === 'custom' && this.customAudio) {
      this.customAudio.volume = Math.min(1, Math.max(0.01, volume));
      this.customAudio.loop = loop;
      this.customAudio.currentTime = 0;
      void this.customAudio.play().catch(() => {
        // Fallback to Web Audio bell if browser blocks HTMLAudioElement playback
        this.playSynthOnce('bell', volume);
        if (loop) {
          this.loopTimerId = window.setInterval(() => {
            this.playSynthOnce('bell', volume);
          }, 2100);
        }
      });
      return;
    }

    const effectivePreset = presetId === 'custom' ? 'bell' : presetId;
    this.playSynthOnce(effectivePreset, volume);

    if (loop) {
      const intervalMs = effectivePreset === 'urgent' ? 1400 : 2100;
      this.loopTimerId = window.setInterval(() => {
        this.playSynthOnce(effectivePreset, volume);
      }, intervalMs);
    }
  }

  private playSynthOnce(
    presetId: Exclude<SoundPresetId, 'custom'>,
    volume: number
  ): void {
    const ctx = this.getContext();
    if (!ctx || volume <= 0) return;

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(Math.min(1, Math.max(0.01, volume)), now);
    masterGain.connect(ctx.destination);

    switch (presetId) {
      case 'bell':
        this.playBell(ctx, masterGain, now);
        break;
      case 'digital':
        this.playDigital(ctx, masterGain, now);
        break;
      case 'marimba':
        this.playMarimba(ctx, masterGain, now);
        break;
      case 'urgent':
        this.playUrgent(ctx, masterGain, now);
        break;
    }
  }

  private playTone(
    ctx: AudioContext,
    destination: AudioNode,
    frequency: number,
    startTime: number,
    duration: number,
    type: OscillatorType,
    peakGain: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(frequency, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(destination);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);

    this.activeNodes.push(osc, gain);
    osc.onended = () => {
      this.activeNodes = this.activeNodes.filter((n) => n !== osc && n !== gain);
    };
  }

  private playBell(ctx: AudioContext, dest: AudioNode, now: number): void {
    const strikes = [0, 0.36];
    for (const offset of strikes) {
      const t = now + offset;
      this.playTone(ctx, dest, 659.25, t, 0.9, 'sine', 0.45);
      this.playTone(ctx, dest, 1318.5, t, 0.55, 'sine', 0.18);
      this.playTone(ctx, dest, 1975.5, t, 0.35, 'triangle', 0.07);
    }
  }

  private playDigital(ctx: AudioContext, dest: AudioNode, now: number): void {
    const pulses = [0, 0.16, 0.32];
    for (const offset of pulses) {
      const t = now + offset;
      this.playTone(ctx, dest, 1046.5, t, 0.1, 'square', 0.2);
      this.playTone(ctx, dest, 2093.0, t, 0.09, 'sine', 0.18);
    }
  }

  private playMarimba(ctx: AudioContext, dest: AudioNode, now: number): void {
    const notes = [523.25, 659.25, 783.99, 987.77];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.12;
      this.playTone(ctx, dest, freq, t, 0.65, 'triangle', 0.35);
      this.playTone(ctx, dest, freq * 2, t, 0.25, 'sine', 0.1);
    });
  }

  private playUrgent(ctx: AudioContext, dest: AudioNode, now: number): void {
    const pattern = [
      { offset: 0, freq: 880 },
      { offset: 0.15, freq: 1174.66 },
      { offset: 0.3, freq: 880 },
      { offset: 0.45, freq: 1174.66 },
    ];
    for (const step of pattern) {
      this.playTone(ctx, dest, step.freq, now + step.offset, 0.12, 'sawtooth', 0.22);
    }
  }
}

export const soundEngine = new SoundEngine();
