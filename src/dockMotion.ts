export interface DockMotion {
  width: number; height: number; y: number;
  content: number; detail: number; silhouette: number;
  ripple: number; handle: number; progress: number;
}
export const CAPSULE = { width: 152, height: 36 } as const;
export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, Math.max(low, high)));
export const smooth = (low: number, high: number, value: number) => {
  const t = clamp((value - low) / (high - low), 0, 1); return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
// The reviewed Elsewhere motion, adapted to actual layout dimensions and physical DPI.
export function dockMotion(width: number, height: number, progress: number, scale = 1): DockMotion {
  const p = clamp(progress, 0, 1);
  const expansion = 1 - smooth(.02, .38, p);
  const compactWidth = Math.min(width, CAPSULE.width * scale), compactHeight = Math.min(height, CAPSULE.height * scale);
  const drop = smooth(.4, .78, p), slide = smooth(.66, .94, p);
  const w = mix(mix(compactWidth, width, expansion), Math.min(compactWidth, 36 * scale), drop);
  const h = mix(mix(compactHeight, height, expansion), Math.min(compactHeight, 32 * scale), drop);
  return { width: w, height: h, y: mix(0, -h - 2 * scale, slide), progress: p,
    content: 1 - smooth(.2, .4, p), detail: 1 - smooth(0, .24, p),
    silhouette: 1 - smooth(.9, .98, p), ripple: smooth(.84, 1, p), handle: smooth(.93, 1, p) };
}
export function stepSpring(value: number, velocity: number, target: number, seconds: number, omega = 20.75) {
  const offset = value - target, decay = Math.exp(-omega * seconds), b = velocity + omega * offset;
  const next = target + (offset + b * seconds) * decay;
  const speed = (velocity - omega * b * seconds) * decay;
  return Math.abs(next - target) < .0001 && Math.abs(speed) < .001 ? [target, 0] as const : [next, speed] as const;
}
