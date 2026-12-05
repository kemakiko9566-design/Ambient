// Original Canvas treatment inspired by Elsewhere's soft overlapping spheres.
// The caller supplies measured audio energy; there is no independent animation.
export function soundEnergy(data: Uint8Array, domain: 'time' | 'frequency') {
  let sum = 0;
  for (const sample of data) {
    const value = domain === 'time' ? (sample - 128) / 128 : sample / 255;
    sum += value * value;
  }
  const rms = Math.sqrt(sum / Math.max(1, data.length));
  return Math.min(1, rms * (domain === 'time' ? 3.5 : 1.5));
}
export function drawSoundField(ctx: CanvasRenderingContext2D, width: number, height: number, energy: number) {
  const radius = Math.min(width * .30, height * .64);
  const expansion = energy * radius * .28;
  ctx.save();
  const spheres = [
    { x: width * .37, y: height * .49, radius: radius + expansion, color: '151,80,231' },
    { x: width * .65, y: height * .51, radius: radius * .84 + expansion, color: '196,155,247' },
  ];
  for (const sphere of spheres) {
    const gradient = ctx.createRadialGradient(sphere.x, sphere.y, 0, sphere.x, sphere.y, sphere.radius);
    gradient.addColorStop(0, `rgba(${sphere.color},${.39 + energy * .13})`);
    gradient.addColorStop(.42, `rgba(${sphere.color},${.25 + energy * .10})`);
    gradient.addColorStop(.76, `rgba(${sphere.color},.065)`);
    gradient.addColorStop(1, `rgba(${sphere.color},0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(sphere.x - sphere.radius, sphere.y - sphere.radius, sphere.radius * 2, sphere.radius * 2);
  }
  ctx.restore();
}
