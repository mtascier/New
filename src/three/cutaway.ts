import * as THREE from 'three';

/**
 * See-through cutaway: fragments of buildings/trees that sit between the camera
 * and the player are dithered away, so the player is never hidden behind a wall.
 */
export const cutUniforms = {
  uCutA: { value: new THREE.Vector3() },
  uCutB: { value: new THREE.Vector3() },
  uCutR: { value: 2.8 },
  uCutOn: { value: 1 },
};

export function addCutaway(m: THREE.Material): void {
  if (m.userData.cutaway) return;
  m.userData.cutaway = true;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    prev?.call(m, shader, renderer);
    Object.assign(shader.uniforms, cutUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCutPos;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 cutP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cutP = instanceMatrix * cutP;
        #endif
        vCutPos = (modelMatrix * cutP).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCutPos;
        uniform vec3 uCutA;
        uniform vec3 uCutB;
        uniform float uCutR;
        uniform float uCutOn;`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        if (uCutOn > 0.5) {
          vec3 ab = uCutB - uCutA;
          float L = length(ab);
          vec3 dir = ab / L;
          vec3 ap = vCutPos - uCutA;
          float along = dot(ap, dir);
          if (along > 0.0 && along < L - 0.7) {
            float r = uCutR * (0.55 + 0.45 * smoothstep(L * 0.2, L * 0.85, along));
            float dist = length(ap - dir * along);
            float edge = clamp((dist - (r - 1.0)) / 1.0, 0.0, 1.0);
            // 4x4 ordered (Bayer) dither: a clean screen-door fade.
            ivec2 bp = ivec2(mod(floor(gl_FragCoord.xy), 4.0));
            int bi = bp.x + bp.y * 4;
            float bayer[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
            float n = (bayer[bi] + 0.5) / 16.0;
            if (dist < r && n > edge) discard;
          }
        }`,
      );
  };
  m.customProgramCacheKey = () => 'cutaway';
  m.needsUpdate = true;
}
