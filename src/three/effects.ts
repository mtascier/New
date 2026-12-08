import * as THREE from 'three';

interface Particle {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  age: number;
  s0: number;
  s1: number;
  a0: number;
  spin: number;
  alive: boolean;
}

/** Pooled billboard particles (smoke, flames). */
export class SpriteParticles {
  private pool: Particle[] = [];
  private cursor = 0;
  private additive: boolean;
  private baseColor: THREE.Color;

  constructor(parent: THREE.Object3D, texture: THREE.Texture, max: number, opts: { additive?: boolean; color?: THREE.ColorRepresentation } = {}) {
    this.additive = !!opts.additive;
    this.baseColor = new THREE.Color(opts.color ?? 0xffffff);
    for (let i = 0; i < max; i++) {
      const mat = new THREE.SpriteMaterial({
        map: texture,
        color: this.baseColor.clone(),
        transparent: true,
        depthWrite: false,
        blending: this.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        fog: !this.additive,
        opacity: 0,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.renderOrder = this.additive ? 6 : 5;
      parent.add(sprite);
      this.pool.push({ sprite, vel: new THREE.Vector3(), life: 1, age: 0, s0: 1, s1: 1, a0: 1, spin: 0, alive: false });
    }
  }

  emit(pos: THREE.Vector3, vel: THREE.Vector3, life: number, s0: number, s1: number, a0: number): void {
    const p = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    p.sprite.position.copy(pos);
    p.vel.copy(vel);
    p.life = life;
    p.age = 0;
    p.s0 = s0;
    p.s1 = s1;
    p.a0 = a0;
    p.spin = (Math.random() - 0.5) * 0.6;
    p.alive = true;
    p.sprite.visible = true;
    (p.sprite.material as THREE.SpriteMaterial).rotation = Math.random() * Math.PI * 2;
  }

  /** brightness scales unlit smoke so it is not glowing at night. */
  update(dt: number, wind: THREE.Vector3, brightness = 1): void {
    for (const p of this.pool) {
      if (!p.alive) continue;
      p.age += dt;
      const t = p.age / p.life;
      if (t >= 1) {
        p.alive = false;
        p.sprite.visible = false;
        continue;
      }
      p.sprite.position.addScaledVector(p.vel, dt).addScaledVector(wind, dt * t);
      const s = p.s0 + (p.s1 - p.s0) * Math.sqrt(t);
      p.sprite.scale.set(s, s, s);
      const m = p.sprite.material as THREE.SpriteMaterial;
      m.rotation += p.spin * dt;
      const fadeIn = Math.min(1, t * 6);
      m.opacity = p.a0 * fadeIn * (1 - t);
      if (!this.additive) m.color.copy(this.baseColor).multiplyScalar(brightness);
    }
  }
}

export class SmokeColumn {
  private acc = 0;
  constructor(private ps: SpriteParticles, private pos: THREE.Vector3, private rate: number, private scale: number, private dark = 1) {}
  update(dt: number): void {
    this.acc += dt * this.rate;
    while (this.acc > 1) {
      this.acc -= 1;
      const j = new THREE.Vector3((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6).multiplyScalar(this.scale);
      const v = new THREE.Vector3((Math.random() - 0.5) * 0.4, 1.6 + Math.random() * 0.8, (Math.random() - 0.5) * 0.4);
      this.ps.emit(this.pos.clone().add(j), v, 10 + Math.random() * 6, 1.6 * this.scale, 9 * this.scale, 0.55 * this.dark);
    }
  }
}

export class Fire {
  readonly light: THREE.PointLight;
  private acc = 0;
  private t = Math.random() * 10;
  active = true;
  constructor(parent: THREE.Object3D, private flames: SpriteParticles, private pos: THREE.Vector3, private size: number, intensity: number) {
    this.light = new THREE.PointLight(0xff8a3c, intensity, 12 * size, 1.8);
    this.light.position.copy(pos).add(new THREE.Vector3(0, 0.6 * size, 0));
    this.baseIntensity = intensity;
    parent.add(this.light);
  }
  private baseIntensity: number;

  update(dt: number): void {
    this.t += dt;
    if (!this.active) {
      this.light.intensity = 0;
      return;
    }
    this.light.intensity = this.baseIntensity * (0.8 + 0.2 * Math.sin(this.t * 13) * Math.sin(this.t * 7.3) + Math.random() * 0.1);
    this.acc += dt * 26 * this.size;
    while (this.acc > 1) {
      this.acc -= 1;
      const j = new THREE.Vector3((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5).multiplyScalar(this.size);
      const v = new THREE.Vector3((Math.random() - 0.5) * 0.3, 1.0 + Math.random() * 0.9, (Math.random() - 0.5) * 0.3).multiplyScalar(this.size);
      this.flames.emit(this.pos.clone().add(j), v, 0.5 + Math.random() * 0.4, 0.7 * this.size, 0.15 * this.size, 0.9);
    }
  }

  dispose(): void {
    this.light.removeFromParent();
  }
}

/** Rain streaks in a box that follows the camera target. */
export class Rain {
  readonly lines: THREE.LineSegments;
  private pos: Float32Array;
  private readonly n = 1800;
  private readonly box = new THREE.Vector3(46, 26, 46);
  intensity = 0;

  constructor(parent: THREE.Object3D) {
    this.pos = new Float32Array(this.n * 6);
    for (let i = 0; i < this.n; i++) this.respawn(i, new THREE.Vector3(), true);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const m = new THREE.LineBasicMaterial({ color: 0x9aaab6, transparent: true, opacity: 0, depthWrite: false });
    this.lines = new THREE.LineSegments(g, m);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 7;
    parent.add(this.lines);
  }

  private respawn(i: number, c: THREE.Vector3, anyHeight: boolean): void {
    const x = c.x + (Math.random() - 0.5) * this.box.x;
    const z = c.z + (Math.random() - 0.5) * this.box.z;
    const y = anyHeight ? Math.random() * this.box.y : this.box.y * (0.8 + Math.random() * 0.2);
    const o = i * 6;
    this.pos[o] = x;
    this.pos[o + 1] = y;
    this.pos[o + 2] = z;
    this.pos[o + 3] = x + 0.08;
    this.pos[o + 4] = y + 0.55;
    this.pos[o + 5] = z + 0.03;
  }

  update(dt: number, center: THREE.Vector3): void {
    const m = this.lines.material as THREE.LineBasicMaterial;
    m.opacity = 0.32 * this.intensity;
    this.lines.visible = this.intensity > 0.01;
    if (!this.lines.visible) return;
    const fall = 17 * dt;
    for (let i = 0; i < this.n; i++) {
      const o = i * 6;
      this.pos[o] -= fall * 0.14;
      this.pos[o + 3] -= fall * 0.14;
      this.pos[o + 1] -= fall;
      this.pos[o + 4] -= fall;
      const dx = this.pos[o] - center.x;
      const dz = this.pos[o + 2] - center.z;
      if (this.pos[o + 1] < 0 || Math.abs(dx) > this.box.x / 2 || Math.abs(dz) > this.box.z / 2) this.respawn(i, center, false);
    }
    (this.lines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
}
