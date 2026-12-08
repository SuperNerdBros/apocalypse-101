export type MusicMood = 'title' | 'day' | 'night' | 'boss' | 'silent';

// MIDI note number to frequency helper
function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Upbeat Nintendo-tactical Daytime melody & bass (G major pentatonic groove)
const DAY_LEAD = [74, 0, 76, 79, 0, 76, 74, 71, 74, 0, 79, 81, 79, 76, 74, 0];
const DAY_BASS = [43, 0, 43, 50, 47, 0, 45, 0, 43, 0, 48, 0, 50, 0, 47, 45];

// Driving Night Siege tactical defense theme (E minor energetic synth)
const NIGHT_LEAD = [64, 0, 67, 71, 74, 0, 71, 67, 69, 0, 71, 72, 71, 69, 67, 66];
const NIGHT_BASS = [40, 40, 52, 40, 43, 43, 47, 45, 40, 40, 48, 48, 47, 47, 45, 43];

// Pack Alpha Boss high-tension riff
const BOSS_LEAD = [76, 76, 0, 79, 75, 76, 0, 81, 79, 76, 75, 76, 71, 0, 74, 75];
const BOSS_BASS = [40, 40, 40, 43, 40, 40, 46, 45, 40, 40, 40, 47, 45, 43, 42, 39];

// Sunlit Diorama Title arpeggio
const TITLE_LEAD = [67, 71, 74, 79, 76, 74, 71, 0, 69, 72, 76, 81, 79, 76, 74, 0];
const TITLE_BASS = [43, 0, 0, 50, 48, 0, 0, 48, 45, 0, 0, 50, 43, 0, 47, 0];

export class TacticalAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;

  private musicMuted = false;
  private sfxMuted = false;
  private mood: MusicMood = 'title';
  private slowMo = false;
  private lastShotTime = 0;

  private seqTimer: number | null = null;
  private stepIndex = 0;

  public setInitialPrefs(musicMuted: boolean, sfxMuted: boolean): void {
    this.musicMuted = musicMuted;
    this.sfxMuted = sfxMuted;
    this.syncBusGains();
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.connect(this.ctx.destination);

      this.musicFilter = this.ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.setValueAtTime(14000, this.ctx.currentTime);
      this.musicFilter.Q.setValueAtTime(0.8, this.ctx.currentTime);

      this.musicBus = this.ctx.createGain();
      this.musicBus.connect(this.musicFilter);
      this.musicFilter.connect(this.ctx.destination);

      this.syncBusGains();
      this.startSequencer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public isMusicMuted(): boolean {
    return this.musicMuted;
  }

  public isSfxMuted(): boolean {
    return this.sfxMuted;
  }

  public toggleMusicMute(): boolean {
    this.musicMuted = !this.musicMuted;
    this.syncBusGains();
    return this.musicMuted;
  }

  public toggleSfxMute(): boolean {
    this.sfxMuted = !this.sfxMuted;
    this.syncBusGains();
    return this.sfxMuted;
  }

  public setMusicMood(mood: MusicMood): void {
    if (this.mood === mood) return;
    this.mood = mood;
    if (this.seqTimer !== null) {
      this.restartSequencerTempo();
    }
  }

  public setSlowMoFilter(active: boolean): void {
    if (this.slowMo === active) return;
    this.slowMo = active;
    if (this.ctx && this.musicFilter) {
      const now = this.ctx.currentTime;
      this.musicFilter.frequency.cancelScheduledValues(now);
      this.musicFilter.frequency.setTargetAtTime(active ? 680 : 14500, now, 0.08);
    }
    this.playSlowMoCue(active);
  }

  private syncBusGains(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.sfxBus) {
      this.sfxBus.gain.setTargetAtTime(this.sfxMuted ? 0 : 1.0, now, 0.02);
    }
    if (this.musicBus) {
      this.musicBus.gain.setTargetAtTime(this.musicMuted ? 0 : 0.34, now, 0.05);
    }
  }

  private getStepDurationMs(): number {
    if (this.mood === 'boss') return 145;
    if (this.mood === 'night') return 165;
    if (this.mood === 'day') return 195;
    return 240;
  }

  private startSequencer(): void {
    if (this.seqTimer !== null) window.clearInterval(this.seqTimer);
    this.seqTimer = window.setInterval(() => {
      this.playSequencerStep();
    }, this.getStepDurationMs());
  }

  private restartSequencerTempo(): void {
    if (this.seqTimer !== null) {
      window.clearInterval(this.seqTimer);
      this.seqTimer = window.setInterval(() => {
        this.playSequencerStep();
      }, this.getStepDurationMs());
    }
  }

  private playSequencerStep(): void {
    if (!this.ctx || !this.musicBus || this.musicMuted || this.mood === 'silent') return;
    if (this.ctx.state !== 'running') return;

    const step = this.stepIndex % 16;
    this.stepIndex++;
    const now = this.ctx.currentTime;

    const leadSeq =
      this.mood === 'boss'
        ? BOSS_LEAD
        : this.mood === 'night'
        ? NIGHT_LEAD
        : this.mood === 'day'
        ? DAY_LEAD
        : TITLE_LEAD;
    const bassSeq =
      this.mood === 'boss'
        ? BOSS_BASS
        : this.mood === 'night'
        ? NIGHT_BASS
        : this.mood === 'day'
        ? DAY_BASS
        : TITLE_BASS;

    const leadNote = leadSeq[step];
    const bassNote = bassSeq[step];

    // Warm Nintendo-tactical marimba/triangle lead
    if (leadNote > 0) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = this.mood === 'boss' || this.mood === 'night' ? 'sawtooth' : 'triangle';
      const noteFilter = this.ctx.createBiquadFilter();
      noteFilter.type = 'lowpass';
      noteFilter.frequency.setValueAtTime(
        this.mood === 'night' || this.mood === 'boss' ? 1850 : 2800,
        now
      );
      osc.frequency.setValueAtTime(midiToHz(leadNote), now);
      const dur = this.mood === 'title' ? 0.24 : 0.16;
      const peak = this.mood === 'night' || this.mood === 'boss' ? 0.14 : 0.19;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);

      osc.connect(noteFilter);
      noteFilter.connect(g);
      g.connect(this.musicBus);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    // Punchy tactical bassline
    if (bassNote > 0) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = this.mood === 'title' ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(midiToHz(bassNote), now);
      const dur = 0.2;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.24, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(g);
      g.connect(this.musicBus);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    // Light snare / kick percussion (Day groove, Night/Boss drive)
    if (this.mood !== 'title' && this.noiseBuffer) {
      const isKick = step % 4 === 0 || (this.mood === 'boss' && step % 4 === 2);
      const isHat = step % 2 === 1;
      const isSnare = step === 4 || step === 12;

      if (isKick) {
        const k = this.ctx.createOscillator();
        const kg = this.ctx.createGain();
        k.type = 'sine';
        k.frequency.setValueAtTime(115, now);
        k.frequency.exponentialRampToValueAtTime(38, now + 0.09);
        kg.gain.setValueAtTime(0.24, now);
        kg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        k.connect(kg);
        kg.connect(this.musicBus);
        k.start(now);
        k.stop(now + 0.12);
      }

      if (isSnare || (isHat && (this.mood === 'night' || this.mood === 'boss'))) {
        const n = this.ctx.createBufferSource();
        n.buffer = this.noiseBuffer;
        const f = this.ctx.createBiquadFilter();
        f.type = 'highpass';
        f.frequency.setValueAtTime(isSnare ? 1400 : 5200, now);
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(isSnare ? 0.12 : 0.045, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + (isSnare ? 0.09 : 0.035));
        n.connect(f);
        f.connect(ng);
        ng.connect(this.musicBus);
        n.start(now);
        n.stop(now + 0.1);
      }
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public playGunshot(
    style: 'rifle' | 'shotgun' | 'hmg' | 'sniper' | 'cannon' | 'mortar'
  ): void {
    if (this.sfxMuted || !this.ctx || !this.noiseBuffer || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShotTime < 0.03 && style !== 'cannon' && style !== 'mortar') return;
    this.lastShotTime = now;

    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    if (style === 'mortar') {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.18);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 0.23);
      return;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    let dur = 0.07;
    let vol = 0.11;
    let freq = 1450;

    if (style === 'shotgun') {
      dur = 0.14;
      vol = 0.21;
      freq = 780;
    } else if (style === 'hmg') {
      dur = 0.062;
      vol = 0.095;
      freq = 1150;
    } else if (style === 'sniper') {
      dur = 0.16;
      vol = 0.22;
      freq = 2200;
    } else if (style === 'cannon') {
      dur = 0.25;
      vol = 0.26;
      freq = 440;
    }

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(style === 'cannon' ? 0.7 : 1.1, now);

    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    noise.start(now);
    noise.stop(now + dur + 0.02);

    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(
      style === 'cannon' ? 118 : style === 'shotgun' ? 165 : 245,
      now
    );
    osc.frequency.exponentialRampToValueAtTime(38, now + dur * 0.8);
    oscGain.gain.setValueAtTime(vol * 0.6, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.85);
    osc.connect(oscGain);
    oscGain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + dur);
  }

  public playExplosion(scale: 'small' | 'medium' | 'heavy'): void {
    if (this.sfxMuted || !this.ctx || !this.noiseBuffer || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const dur = scale === 'heavy' ? 0.88 : scale === 'medium' ? 0.46 : 0.26;
    const vol = scale === 'heavy' ? 0.34 : scale === 'medium' ? 0.24 : 0.16;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(scale === 'heavy' ? 560 : 900, now);
    filter.frequency.exponentialRampToValueAtTime(92, now + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    noise.start(now);
    noise.stop(now + dur + 0.04);

    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(scale === 'heavy' ? 95 : 124, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + dur * 0.85);
    subGain.gain.setValueAtTime(vol * 0.9, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.9);
    sub.connect(subGain);
    subGain.connect(this.sfxBus);
    sub.start(now);
    sub.stop(now + dur);
  }

  public playJetFlyover(): void {
    if (this.sfxMuted || !this.ctx || !this.noiseBuffer || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(1650, now + 0.55);
    filter.frequency.exponentialRampToValueAtTime(240, now + 1.35);
    filter.Q.setValueAtTime(1.8, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.5);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.4);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    noise.start(now);
    noise.stop(now + 1.45);
  }

  public playThunder(): void {
    if (this.sfxMuted || !this.ctx || !this.noiseBuffer || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280, now);
    filter.frequency.exponentialRampToValueAtTime(65, now + 1.2);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.35);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    noise.start(now);
    noise.stop(now + 1.4);
  }

  public playBuild(): void {
    if (this.sfxMuted || !this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    // Tactile Nintendo pop-clack + crisp fifth chime
    [392, 587.33].forEach((freq, idx) => {
      if (!this.ctx || !this.sfxBus) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      gain.gain.setValueAtTime(0.14, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.11);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.12);
    });
  }

  public playPickup(): void {
    if (this.sfxMuted || !this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      if (!this.ctx || !this.sfxBus) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.045);
      gain.gain.setValueAtTime(0.12, now + idx * 0.045);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.045 + 0.14);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.15);
    });
  }

  public playComboChime(streak: number): void {
    if (this.sfxMuted || !this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const baseMidi = Math.min(84, 67 + Math.floor(streak / 2));
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(midiToHz(baseMidi), now);
    osc.frequency.exponentialRampToValueAtTime(midiToHz(baseMidi + 4), now + 0.11);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playSlowMoCue(entering: boolean): void {
    if (this.sfxMuted || !this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(entering ? 520 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(entering ? 190 : 540, now + 0.16);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playPhaseKlaxon(isNight: boolean): void {
    if (this.sfxMuted || !this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    if (isNight) {
      [0, 0.26].forEach((offset) => {
        if (!this.ctx || !this.sfxBus) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now + offset);
        osc.frequency.linearRampToValueAtTime(192, now + offset + 0.22);
        gain.gain.setValueAtTime(0.11, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.24);
        osc.connect(gain);
        gain.connect(this.sfxBus);
        osc.start(now + offset);
        osc.stop(now + offset + 0.25);
      });
    } else {
      [392, 493.88, 587.33, 783.99].forEach((freq, idx) => {
        if (!this.ctx || !this.sfxBus) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.085);
        gain.gain.setValueAtTime(0.13, now + idx * 0.085);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.085 + 0.28);
        osc.connect(gain);
        gain.connect(this.sfxBus);
        osc.start(now + idx * 0.085);
        osc.stop(now + idx * 0.085 + 0.3);
      });
    }
  }

  public playVictoryFanfare(): void {
    if (this.sfxMuted || !this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const notes = [
      { f: 523.25, t: 0, d: 0.14 },
      { f: 659.25, t: 0.12, d: 0.14 },
      { f: 783.99, t: 0.24, d: 0.16 },
      { f: 1046.5, t: 0.4, d: 0.48 },
    ];
    notes.forEach(({ f, t, d }) => {
      if (!this.ctx || !this.sfxBus) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + t);
      gain.gain.setValueAtTime(0.16, now + t);
      gain.gain.exponentialRampToValueAtTime(0.001, now + t + d);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(now + t);
      osc.stop(now + t + d + 0.02);
    });
  }

  public playUiClick(): void {
    if (this.sfxMuted || !this.ctx || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(490, now + 0.04);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public dispose(): void {
    if (this.seqTimer !== null) {
      window.clearInterval(this.seqTimer);
      this.seqTimer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
