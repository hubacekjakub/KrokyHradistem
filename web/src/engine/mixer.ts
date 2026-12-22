/**
 * Safari/iPadOS-safe Web Audio ambient engine.
 * - Unlocks AudioContext synchronously on user tap.
 * - Uses procedural filtered warm room/river ambience via AudioBufferSourceNode -> GainNode
 *   so Phase 1–2 runs cleanly with zero audio downloads or HTMLAudioElement.volume issues.
 */
export class AmbientMixer {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private muted = false;

  unlock(): boolean {
    if (typeof window === 'undefined') return false;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = 0;
      this.gainNode.connect(this.ctx.destination);
      this.startLoop();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return true;
  }

  private startLoop(): void {
    if (!this.ctx || !this.gainNode) return;
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 4;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    // Gentle brown-noise breeze (warm, non-harsh, seamless fade)
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 0.6;
    }

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(filter);
    filter.connect(this.gainNode);
    src.start();
    this.source = src;
  }

  setPlaying(isPlaying: boolean, targetGain = 0.14): void {
    if (!this.ctx || !this.gainNode) return;
    const now = this.ctx.currentTime;
    const desired = isPlaying && !this.muted ? targetGain : 0;
    this.gainNode.gain.cancelScheduledValues(now);
    this.gainNode.gain.setTargetAtTime(desired, now, 0.25);
  }

  setMuted(muted: boolean, isPlaying: boolean, targetGain = 0.14): void {
    this.muted = muted;
    this.setPlaying(isPlaying, targetGain);
  }

  isMuted(): boolean {
    return this.muted;
  }

  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend();
    }
  }

  dispose(): void {
    try {
      this.source?.stop();
      this.source?.disconnect();
      void this.ctx?.close();
    } catch {
      // ignore teardown errors
    }
    this.source = null;
    this.gainNode = null;
    this.ctx = null;
  }
}
