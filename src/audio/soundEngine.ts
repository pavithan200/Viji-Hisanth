/**
 * Procedural Web Audio synthesizer for Farm Day:
 * - Cheerful acoustic-country background music loop (plucked banjo/guitar, bass, bright marimba melody)
 * - Tactile farming sound effects (plant, swipe harvest combo, coin clinks, bakery oven, truck horn, level up)
 */

class FarmSoundEngine {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;

  public musicEnabled = true;
  public sfxEnabled = true;
  private isMusicPlaying = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicEnabled ? 0.24 : 0;
      this.musicGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxEnabled ? 0.42 : 0;
      this.sfxGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Pre-warms the Web Audio context and gain graph asynchronously during loading
   * so first-tap audio playback and farming SFX trigger with zero latency.
   */
  public async preloadAudio(): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = this.musicEnabled ? 0.24 : 0;
        this.musicGain.connect(this.ctx.destination);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.sfxEnabled ? 0.42 : 0;
        this.sfxGain.connect(this.ctx.destination);
      }
    } catch {
      // Some browsers restrict AudioContext before a user gesture; ensureContext handles it later
    }
  }

  public unlockAndStartMusic() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.musicEnabled && !this.isMusicPlaying) {
      this.startMusicLoop();
    }
  }

  public setMusicEnabled(enabled: boolean) {
    this.musicEnabled = enabled;
    const ctx = this.ensureContext();
    if (this.musicGain && ctx) {
      this.musicGain.gain.setTargetAtTime(enabled ? 0.24 : 0, ctx.currentTime, 0.06);
    }
    if (enabled && !this.isMusicPlaying) {
      this.startMusicLoop();
    } else if (!enabled && this.isMusicPlaying) {
      this.stopMusicLoop();
    }
  }

  public setSfxEnabled(enabled: boolean) {
    this.sfxEnabled = enabled;
    const ctx = this.ensureContext();
    if (this.sfxGain && ctx) {
      this.sfxGain.gain.setTargetAtTime(enabled ? 0.42 : 0, ctx.currentTime, 0.04);
    }
  }

  private stopMusicLoop() {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    this.isMusicPlaying = false;
  }

  private startMusicLoop() {
    if (this.isMusicPlaying) return;
    this.isMusicPlaying = true;
    this.musicStep = 0;

    // Sunny Hay Day–style country folk loop in G major (32 eighth-note steps, ~122 BPM)
    const stepMs = 245;

    // Bass root notes (Hz) across 4-bar I - IV - V - I progression (G - C - D - G)
    const bassPattern = [
      196.0, 0, 146.83, 0, 196.0, 0, 146.83, 0, // G / D
      130.81, 0, 196.0, 0, 130.81, 0, 196.0, 0, // C / G
      146.83, 0, 220.0, 0, 146.83, 0, 220.0, 0, // D / A
      196.0, 0, 146.83, 0, 196.0, 0, 146.83, 196.0, // G / D / G
    ];

    // Cheerful acoustic banjo/guitar strum chord notes on offbeats
    const chordStrums: (number[] | null)[] = [
      null, [392.0, 493.88, 587.33], null, [392.0, 493.88],
      null, [392.0, 493.88, 587.33], null, [392.0, 493.88],
      null, [329.63, 392.0, 523.25], null, [329.63, 523.25],
      null, [329.63, 392.0, 523.25], null, [392.0, 523.25],
      null, [293.66, 369.99, 440.0], null, [369.99, 440.0],
      null, [293.66, 369.99, 587.33], null, [369.99, 440.0],
      null, [392.0, 493.88, 587.33], null, [392.0, 493.88],
      null, [392.0, 493.88, 587.33], null, null,
    ];

    // Playful marimba / country whistle melody
    const melodyPattern = [
      587.33, 0, 659.25, 783.99, 0, 659.25, 587.33, 493.88,
      523.25, 0, 659.25, 783.99, 880.0, 0, 783.99, 0,
      739.99, 0, 659.25, 587.33, 659.25, 0, 739.99, 880.0,
      783.99, 0, 587.33, 493.88, 392.0, 0, 0, 0,
    ];

    const playTick = () => {
      if (!this.musicEnabled || !this.ctx || !this.musicGain) return;
      if (this.ctx.state !== 'running') return;

      const t = this.ctx.currentTime + 0.015;
      const idx = this.musicStep % 32;

      // 1. Warm upright bass pluck
      const bassFreq = bassPattern[idx];
      if (bassFreq > 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(bassFreq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.26, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(g);
        g.connect(this.musicGain);
        osc.start(t);
        osc.stop(t + 0.24);
      }

      // 2. Crisp offbeat banjo/guitar strum
      const chord = chordStrums[idx];
      if (chord) {
        chord.forEach((freq, i) => {
          if (!this.ctx || !this.musicGain) return;
          const osc = this.ctx.createOscillator();
          const filter = this.ctx.createBiquadFilter();
          const g = this.ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, t + i * 0.009);
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(1650, t + i * 0.009);
          filter.frequency.exponentialRampToValueAtTime(520, t + i * 0.009 + 0.14);
          g.gain.setValueAtTime(0.001, t + i * 0.009);
          g.gain.linearRampToValueAtTime(0.065, t + i * 0.009 + 0.008);
          g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.009 + 0.16);
          osc.connect(filter);
          filter.connect(g);
          g.connect(this.musicGain);
          osc.start(t + i * 0.009);
          osc.stop(t + i * 0.009 + 0.18);
        });
      }

      // 3. Bright wooden marimba melody
      const melFreq = melodyPattern[idx];
      if (melFreq > 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(melFreq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.16, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
        osc.connect(g);
        g.connect(this.musicGain);
        osc.start(t);
        osc.stop(t + 0.28);
      }

      this.musicStep++;
    };

    playTick();
    this.musicTimer = window.setInterval(playTick, stepMs);
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.28,
    delay = 0
  ) {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const t = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + duration);
    }
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(volume, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  public playClick() {
    this.tone(540, 680, 0.06, 'triangle', 0.22);
  }

  public playPlant() {
    // Warm earth pat + rising sprout pop
    this.tone(180, 110, 0.08, 'sine', 0.3);
    this.tone(380, 620, 0.09, 'triangle', 0.22, 0.03);
  }

  public playHarvest(combo = 0) {
    // Scythe crisp swish + ascending pentatonic harp chime
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
    const pitch = pentatonic[combo % pentatonic.length];
    this.tone(900, 320, 0.07, 'sawtooth', 0.07);
    this.tone(pitch, pitch * 1.03, 0.18, 'triangle', 0.3, 0.02);
    this.tone(pitch * 1.5, pitch * 1.5, 0.14, 'sine', 0.16, 0.045);
  }

  public playCoin() {
    this.tone(987.77, 987.77, 0.09, 'sine', 0.26, 0);
    this.tone(1318.51, 1318.51, 0.18, 'sine', 0.28, 0.07);
  }

  public playBakeryStart() {
    this.tone(320, 440, 0.11, 'triangle', 0.24, 0);
    this.tone(440, 560, 0.12, 'sine', 0.2, 0.07);
  }

  public playBakeryCollect() {
    this.tone(659.25, 659.25, 0.1, 'triangle', 0.26, 0);
    this.tone(783.99, 783.99, 0.1, 'triangle', 0.26, 0.07);
    this.tone(1046.5, 1046.5, 0.22, 'sine', 0.3, 0.14);
  }

  public playTruckDeliver() {
    // Cheerful double truck horn "beep-beep!" + coins
    this.tone(440, 440, 0.1, 'sawtooth', 0.12, 0);
    this.tone(554.37, 554.37, 0.1, 'sawtooth', 0.12, 0);
    this.tone(440, 440, 0.14, 'sawtooth', 0.12, 0.14);
    this.tone(554.37, 554.37, 0.14, 'sawtooth', 0.12, 0.14);
    this.tone(987.77, 1318.51, 0.16, 'sine', 0.24, 0.32);
  }

  public playBuild() {
    this.tone(240, 170, 0.09, 'square', 0.12, 0);
    this.tone(440, 660, 0.14, 'triangle', 0.25, 0.06);
    this.tone(660, 880, 0.18, 'sine', 0.24, 0.13);
  }

  public playLevelUp() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((n, idx) => {
      this.tone(n, n, 0.24, 'triangle', 0.26, idx * 0.085);
    });
  }

  public playAnimal(kind: 'chicken' | 'sheep' | 'cow') {
    if (kind === 'chicken') {
      this.tone(740, 980, 0.07, 'triangle', 0.22, 0);
      this.tone(860, 620, 0.09, 'triangle', 0.22, 0.08);
    } else if (kind === 'sheep') {
      this.tone(420, 390, 0.14, 'sawtooth', 0.1, 0);
      this.tone(410, 370, 0.14, 'sawtooth', 0.1, 0.12);
    } else {
      this.tone(175, 145, 0.32, 'sawtooth', 0.12, 0);
    }
  }

  public playPickup() {
    // Bouncy cartoon pop + rising lift chime when entering Move Mode
    this.tone(330, 580, 0.11, 'triangle', 0.28, 0);
    this.tone(660, 880, 0.14, 'sine', 0.24, 0.06);
  }

  public playGridSnap(valid: boolean) {
    // Crisp soft wooden tick when snapping onto a new isometric tile
    if (valid) {
      this.tone(520, 640, 0.045, 'triangle', 0.12, 0);
    } else {
      this.tone(240, 195, 0.055, 'triangle', 0.11, 0);
    }
  }

  public playFeedChicken() {
    // Grain scatter + cheerful chicken peck chirp
    this.tone(640, 820, 0.055, 'triangle', 0.2, 0);
    this.tone(880, 720, 0.06, 'sine', 0.18, 0.045);
  }

  public playEggCollect(combo = 0) {
    // Crisp pop + joyful ascending bell for collecting each egg
    const notes = [659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
    const pitch = notes[combo % notes.length];
    this.tone(420, 680, 0.06, 'sine', 0.22, 0);
    this.tone(pitch, pitch * 1.04, 0.16, 'triangle', 0.28, 0.03);
  }

  public playSawing() {
    // Rhythmic back-and-forth hand-saw rasp over ~1.45s
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const strokeCount = 7;
    for (let i = 0; i < strokeCount; i++) {
      const start = now + i * 0.2;
      const dur = 0.14;
      const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let s = 0; s < bufferSize; s++) {
        data[s] = (Math.random() * 2 - 1) * 0.7;
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      const baseFreq = i % 2 === 0 ? 1150 : 920;
      filter.frequency.setValueAtTime(baseFreq, start);
      filter.frequency.linearRampToValueAtTime(baseFreq * 1.35, start + dur * 0.5);
      filter.frequency.linearRampToValueAtTime(baseFreq * 0.85, start + dur);
      filter.Q.value = 3.2;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.28, start + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, start + dur);

      src.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      src.start(start);
      src.stop(start + dur + 0.01);
    }
  }

  public playTreeFall() {
    // Wood crack + leafy swoosh + warm satisfying clear chime
    this.tone(240, 95, 0.22, 'sawtooth', 0.14, 0);
    this.tone(150, 68, 0.28, 'triangle', 0.28, 0.18);
    this.tone(587.33, 880, 0.18, 'triangle', 0.22, 0.34);
  }

  public playCashRegister() {
    // Crisp shop bell + double golden coin chime for Roadside Shop sales & purchases
    this.tone(1174.66, 1174.66, 0.08, 'triangle', 0.24, 0);
    this.tone(1567.98, 1567.98, 0.14, 'sine', 0.28, 0.065);
    this.tone(2093.0, 2093.0, 0.2, 'sine', 0.2, 0.14);
  }

  public playNewspaperOpen() {
    // Soft crisp paper flip flutter
    this.tone(420, 640, 0.06, 'triangle', 0.14, 0);
    this.tone(580, 480, 0.07, 'sine', 0.12, 0.05);
  }

  public playVisitFarm() {
    // Cheerful ascending travel chord when visiting a friend's farm or returning home
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => {
      this.tone(n, n, 0.18, 'triangle', 0.2, idx * 0.06);
    });
  }

  public playError() {
    this.tone(230, 170, 0.14, 'triangle', 0.24, 0);
  }
}

export const soundEngine = new FarmSoundEngine();
