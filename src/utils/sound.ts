class SoundEffects {
  private ctx: AudioContext | null = null;
  public muted: boolean = false;

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainVal = 0.08,
    delay = 0
  ) {
    const ctx = this.getCtx();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);

    gain.gain.setValueAtTime(0.001, ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(gainVal, ctx.currentTime + delay + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + duration + 0.02);
  }

  public playAccepted() {
    this.playTone(587.33, 0.11, 'triangle', 0.09, 0);
    this.playTone(880, 0.15, 'triangle', 0.09, 0.06);
  }

  public playKrillion() {
    this.playTone(523.25, 0.14, 'sine', 0.1, 0);
    this.playTone(659.25, 0.14, 'sine', 0.1, 0.06);
    this.playTone(783.99, 0.16, 'sine', 0.1, 0.12);
    this.playTone(1046.5, 0.32, 'sine', 0.11, 0.18);
  }

  public playRejected() {
    this.playTone(185, 0.11, 'sawtooth', 0.05, 0);
    this.playTone(145, 0.14, 'sawtooth', 0.05, 0.06);
  }

  public playLifeLost() {
    this.playTone(240, 0.14, 'sawtooth', 0.09, 0);
    this.playTone(150, 0.28, 'sawtooth', 0.1, 0.1);
  }

  public playYourTurn() {
    this.playTone(740, 0.08, 'sine', 0.06, 0);
  }

  public playTick() {
    this.playTone(940, 0.045, 'sine', 0.04, 0);
  }

  public playRoundStart() {
    this.playTone(440, 0.11, 'triangle', 0.07, 0);
    this.playTone(659.25, 0.2, 'triangle', 0.08, 0.08);
  }

  public playVictory() {
    this.playTone(523.25, 0.15, 'triangle', 0.09, 0);
    this.playTone(659.25, 0.15, 'triangle', 0.09, 0.09);
    this.playTone(783.99, 0.15, 'triangle', 0.09, 0.18);
    this.playTone(1046.5, 0.42, 'triangle', 0.11, 0.27);
  }

  public playJokerGain() {
    this.playTone(659.25, 0.09, 'sine', 0.08, 0);
    this.playTone(987.77, 0.11, 'sine', 0.08, 0.06);
    this.playTone(1318.5, 0.18, 'triangle', 0.08, 0.12);
  }

  public playJokerUse() {
    this.playTone(440, 0.08, 'triangle', 0.09, 0);
    this.playTone(660, 0.09, 'triangle', 0.09, 0.05);
    this.playTone(880, 0.16, 'sine', 0.1, 0.1);
  }
}

export const soundFX = new SoundEffects();
