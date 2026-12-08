/** Procedural ambience with Web Audio: wind, rain and campfire crackle. No audio files. */
export class Ambience {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private rainGain!: GainNode;
  private fireGain!: GainNode;
  private rain = 0;
  private night = 0;
  private fire = 0;
  muted = false;

  /** Must be called from a user gesture. */
  start(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);

    const noise = (seconds: number, brown: boolean) => {
      const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        if (brown) {
          last = (last + 0.02 * w) / 1.02;
          d[i] = last * 3.5;
        } else d[i] = w;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      return src;
    };

    // Wind: brown noise through a slowly wandering low-pass.
    const wind = noise(6, true);
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 420;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.25;
    wind.connect(this.windFilter).connect(this.windGain).connect(this.master);
    wind.start();

    // Rain: white noise, band-limited.
    const rain = noise(4, false);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 900;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 7000;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rain.connect(hp).connect(lp).connect(this.rainGain).connect(this.master);
    rain.start();

    // Fire: soft roar + random crackles.
    const roar = noise(3, true);
    const roarF = ctx.createBiquadFilter();
    roarF.type = 'lowpass';
    roarF.frequency.value = 260;
    this.fireGain = ctx.createGain();
    this.fireGain.gain.value = 0;
    roar.connect(roarF).connect(this.fireGain).connect(this.master);
    roar.start();

    const crackle = () => {
      if (!this.ctx) return;
      if (this.fire > 0.05 && Math.random() < 0.7) {
        const t = ctx.currentTime;
        const len = 0.004 + Math.random() * 0.012;
        const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate);
        const d = b.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
        const s = ctx.createBufferSource();
        s.buffer = b;
        const g = ctx.createGain();
        g.gain.value = this.fire * (0.15 + Math.random() * 0.35);
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = 1500 + Math.random() * 3000;
        s.connect(f).connect(g).connect(this.master);
        s.start(t);
      }
      setTimeout(crackle, 40 + Math.random() * 220);
    };
    crackle();

    const drift = () => {
      if (!this.ctx) return;
      const t = ctx.currentTime;
      this.windFilter.frequency.setTargetAtTime(250 + Math.random() * 500 + this.rain * 300, t, 2.5);
      this.windGain.gain.setTargetAtTime((0.14 + Math.random() * 0.16) * (1 + this.night * 0.4 + this.rain * 0.5), t, 2.5);
      setTimeout(drift, 2500 + Math.random() * 2500);
    };
    drift();
  }

  setWeather(rain: number, night: number): void {
    this.rain = rain;
    this.night = night;
    if (this.ctx) this.rainGain.gain.setTargetAtTime(rain * 0.22, this.ctx.currentTime, 1.5);
  }

  setFire(level: number): void {
    this.fire = level;
    if (this.ctx) this.fireGain.gain.setTargetAtTime(level * 0.35, this.ctx.currentTime, 0.4);
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.2);
  }

  suspend(): void {
    void this.ctx?.suspend();
  }

  resume(): void {
    void this.ctx?.resume();
  }
}
