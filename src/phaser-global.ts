// Used only by the "artifact" build: Phaser is loaded from a CDN <script> tag
// and read from the global, so the published bundle contains only game code.
import type PhaserNS from 'phaser';

const P = (window as unknown as { Phaser: typeof PhaserNS }).Phaser;
export default P;
