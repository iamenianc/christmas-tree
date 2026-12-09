import * as THREE from 'three';
import { DOME_R, SEAM_Y } from './planet';

/**
 * The snow-globe shell: a hemispherical glass dome on a wide flat base. It stays invisible until the
 * glass stays invisible until the camera pulls far back: a fresnel term draws
 * only the rim and grazing angles, and a reveal factor keyed to camera
 * distance fades the whole thing in near maximum zoom.
 */


const VERT = /* glsl */ `
varying vec3 vNormalW;
varying vec3 vWorld;
void main() {
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */ `
uniform float uReveal;
varying vec3 vNormalW;
varying vec3 vWorld;
void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  float facing = abs(dot(normalize(vNormalW), V));
  float rim = pow(1.0 - facing, 3.0);
  // faint body tint plus a bright grazing-angle shell
  float a = uReveal * (0.035 + 0.9 * rim);
  vec3 col = mix(vec3(0.62, 0.78, 1.0), vec3(1.0, 0.98, 0.92), rim);
  gl_FragColor = vec4(col * a, a);
}
`;

export interface Globe {
  mesh: THREE.Mesh;
  /** Drive the reveal from camera distance; 0 = invisible, 1 = full shell. */
  setReveal(reveal: number): void;
}

export function createGlobe(): Globe {
  const reveal = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    uniforms: { uReveal: reveal },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(DOME_R, 96, 32, 0, Math.PI * 2, 0, Math.PI / 2), mat);
  mesh.position.y = SEAM_Y;
  mesh.renderOrder = 5;
  mesh.visible = false;
  return {
    mesh,
    setReveal(revealValue: number): void {
      const r = Math.max(0, Math.min(1, revealValue));
      reveal.value = r;
      mesh.visible = r > 0.001;
    },
  };
}

/** Reveal curve: nothing until well past mid zoom, full shell at max pull-back. */
export function globeRevealForDistance(dist: number): number {
  const t = (dist - 55) / (100 - 55);
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export const GLOBE_CENTER = new THREE.Vector3(0, SEAM_Y, 0);