import { CAPSULE, clamp, dockMotion, smooth, stepSpring } from './dockMotion';
import type { DockMotion } from './dockMotion';
export type DockMode = 'floating' | 'snapped' | 'hidden';
export interface Point { x: number; y: number }
export interface Rect extends Point { width: number; height: number }
export interface DockMonitor { name?: string; scale: number; bounds: Rect; work: Rect }
export interface DockFrame {
  rect: Rect; offset: number; fullHeight: number; fullWidth?: number; scale: number;
  mode: DockMode; sleeping: boolean; dragging: boolean; motion?: DockMotion; layoutOpacity?: number;
}
export interface DockMemory { version: 1; mode: DockMode; x: number; y: number; monitor: Rect; scale: number }
export interface DockPort {
  apply(frame: DockFrame): void; save(memory: DockMemory): void; now(): number;
  raf(callback: FrameRequestCallback): number; cancelRaf(id: number): void;
  later(callback: () => void, delay: number): ReturnType<typeof setTimeout>;
  cancelLater(id: ReturnType<typeof setTimeout>): void;
}
export const DOCK = { snap: 10, detach: 18, hide: 7, strip: 5, animation: 320, enter: 180, leave: 550 } as const;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
export function readDockMemory(value: unknown): DockMemory | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as DockMemory;
  if (v.version !== 1 || !['floating', 'snapped', 'hidden'].includes(v.mode) || !finite(v.x) || !finite(v.y) || !finite(v.scale) || v.scale <= 0 || !v.monitor) return null;
  if (![v.monitor.x, v.monitor.y, v.monitor.width, v.monitor.height].every(finite) || v.monitor.width <= 0 || v.monitor.height <= 0) return null;
  return v;
}
export function monitorAt(point: Point, monitors: DockMonitor[]) {
  return monitors.find(({ bounds: b }) => point.x >= b.x && point.x < b.x + b.width && point.y >= b.y && point.y < b.y + b.height)
    ?? monitors.reduce((best, monitor) => {
      const distance = ({ bounds: b }: DockMonitor) => Math.hypot(point.x - clamp(point.x, b.x, b.x + b.width), point.y - clamp(point.y, b.y, b.y + b.height));
      return distance(monitor) < distance(best) ? monitor : best;
    });
}
type SpringState = { x: number; y: number; w: number; h: number; p: number };
export class DockingController {
  private monitor: DockMonitor;
  private state: SpringState;
  private target: SpringState;
  private velocity: SpringState = { x: 0, y: 0, w: 0, h: 0, p: 0 };
  private mode: DockMode = 'snapped';
  private drag: { cursor: Point; center: Point; scale: number } | null = null;
  private revealed = false;
  private hover = false;
  private suppressEnter = false;
  private animation = 0;
  private lastTime = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private completion: (() => void) | undefined;
  private disposed = false;
  private reduced = false;
  constructor(private port: DockPort, private monitors: DockMonitor[], memory?: DockMemory | null) {
    if (!monitors.length) throw new Error('No available display');
    this.monitor = monitors[0];
    const matched = memory && monitors.find(({ bounds: b }) => b.x === memory.monitor.x && b.y === memory.monitor.y && b.width === memory.monitor.width && b.height === memory.monitor.height);
    if (matched && memory) { this.monitor = matched; this.mode = memory.mode; }
    else if (memory) this.mode = 'floating';
    const a = this.monitor.work, scale = this.monitor.scale;
    this.state = { x: a.x + a.width / 2, y: a.y + (this.mode === 'floating' ? 16 * scale : 0), w: CAPSULE.width, h: CAPSULE.height, p: this.mode === 'hidden' ? 1 : 0 };
    if (matched && memory) {
      this.state.x = a.x + (memory.x - a.x) * scale / memory.scale + CAPSULE.width * scale / 2;
      if (this.mode === 'floating') this.state.y = a.y + (memory.y - a.y) * scale / memory.scale;
    }
    this.target = { ...this.state }; this.bound(); this.emit();
  }
  private get width() { return Math.min(this.state.w * this.monitor.scale, this.monitor.work.width); }
  private get height() { return Math.min(this.state.h * this.monitor.scale, this.monitor.work.height); }
  private bound() {
    const a = this.monitor.work;
    this.state.x = clamp(this.state.x, a.x + this.width / 2, a.x + a.width - this.width / 2);
    this.state.y = this.mode === 'floating' ? clamp(this.state.y, a.y, a.y + a.height - this.height) : a.y;
    this.target.x = this.state.x; this.target.y = this.state.y;
  }
  private emit() {
    if (this.disposed) return;
    const scale = this.monitor.scale, a = this.monitor.work;
    const motion = dockMotion(this.width, this.height, this.state.p, scale);
    const ripplePulse = Math.sin(Math.PI * motion.ripple);
    const rippleWidth = (28 + 102 * motion.ripple) * scale * smooth(0, .08, ripplePulse);
    const viewportWidth = Math.min(a.width, Math.max(40 * scale, rippleWidth, this.width * (1 - smooth(.84, .99, this.state.p)) + 40 * scale * smooth(.84, .99, this.state.p)));
    const viewportHeight = Math.min(a.height, Math.max(DOCK.strip * scale, Math.ceil(motion.y + motion.height), 7 * scale * Math.sin(Math.PI * motion.ripple)));
    this.port.apply({ rect: { x: Math.round(clamp(this.state.x - viewportWidth / 2, a.x, a.x + a.width - viewportWidth)), y: Math.round(this.state.y), width: Math.round(viewportWidth), height: Math.round(viewportHeight) },
      fullWidth: Math.min(this.target.w * scale, a.width), fullHeight: Math.min(this.target.h * scale, a.height), offset: -motion.y, scale,
      motion, layoutOpacity: this.target.w > CAPSULE.width ? smooth(.08, .8, (this.state.w - CAPSULE.width) / (this.target.w - CAPSULE.width)) : 1,
      mode: this.mode, sleeping: !this.drag && this.state.p >= .9999, dragging: !!this.drag });
  }
  private remember() {
    this.port.save({ version: 1, mode: this.mode, x: this.state.x - this.target.w * this.monitor.scale / 2, y: this.state.y, monitor: this.monitor.bounds, scale: this.monitor.scale });
  }
  private clearTimer() { if (this.timer !== null) this.port.cancelLater(this.timer); this.timer = null; }
  private stop() { if (this.animation) this.port.cancelRaf(this.animation); this.animation = 0; this.clearTimer(); }
  private start(done?: () => void) {
    if (done) this.completion = done;
    if (this.reduced) {
      this.state = { ...this.target }; this.velocity = { x: 0, y: 0, w: 0, h: 0, p: 0 }; this.emit(); this.completion?.(); this.completion = undefined; return;
    }
    if (this.animation) return;
    this.lastTime = this.port.now();
    const draw = (now: number) => {
      this.animation = 0;
      if (this.disposed) return;
      const seconds = clamp((now - this.lastTime) / 1000, 0, .1); this.lastTime = now;
      let active = false;
      for (const key of ['x', 'y', 'w', 'h', 'p'] as const) {
        if (this.drag && (key === 'x' || key === 'y')) continue;
        [this.state[key], this.velocity[key]] = stepSpring(this.state[key], this.velocity[key], this.target[key], seconds);
        if (Math.abs(this.state[key] - this.target[key]) > .0001 || Math.abs(this.velocity[key]) > .001) active = true;
      }
      this.emit();
      if (active) this.animation = this.port.raf(draw);
      else { this.completion?.(); this.completion = undefined; }
    };
    this.animation = this.port.raf(draw);
  }
  setReduced(value: boolean) { this.reduced = value; if (value && this.animation) { this.stop(); this.start(); } }
  resize(width: number, height: number) {
    this.target.w = width; this.target.h = height;
    const a = this.monitor.work, physicalWidth = Math.min(width * this.monitor.scale, a.width);
    this.target.x = width <= CAPSULE.width && this.mode !== 'floating' ? a.x + a.width / 2 : clamp(this.target.x, a.x + physicalWidth / 2, a.x + a.width - physicalWidth / 2);
    this.target.y = this.mode === 'floating' ? clamp(this.target.y, a.y, a.y + a.height - Math.min(height * this.monitor.scale, a.height)) : a.y;
    this.emit(); this.start();
  }
  refresh(monitors: DockMonitor[]) {
    if (!monitors.length || JSON.stringify(monitors) === JSON.stringify(this.monitors)) return;
    this.monitors = monitors;
    const old = this.monitor;
    this.monitor = monitors.find(m => m.bounds.x === old.bounds.x && m.bounds.y === old.bounds.y) ?? monitors[0];
    if (old.bounds.x !== this.monitor.bounds.x || old.bounds.y !== this.monitor.bounds.y) {
      this.stop(); this.completion = undefined; this.velocity.p = this.velocity.x = this.velocity.y = 0;
      this.mode = 'floating'; this.revealed = false; this.state.p = this.target.p = 0;
      this.state.x = this.monitor.work.x + this.monitor.work.width / 2;
      this.state.y = this.monitor.work.y + 16 * this.monitor.scale;
    }
    this.bound(); this.emit(); this.remember();
  }
  begin(cursor: Point) {
    this.clearTimer(); this.completion = undefined; this.suppressEnter = false;
    this.drag = { cursor, center: { x: this.state.x, y: this.state.y }, scale: this.monitor.scale };
    if (this.mode === 'hidden') { this.revealed = true; this.target.p = 0; this.start(); }
    this.emit();
  }
  move(cursor: Point) {
    if (!this.drag || this.disposed) return;
    this.monitor = monitorAt(cursor, this.monitors);
    const a = this.monitor.work, scale = this.monitor.scale;
    const raw = { x: cursor.x - (this.drag.cursor.x - this.drag.center.x) * scale / this.drag.scale,
      y: cursor.y - (this.drag.cursor.y - this.drag.center.y) * scale / this.drag.scale };
    const edge = raw.y - a.y;
    if (edge > (this.mode === 'floating' ? DOCK.snap : DOCK.detach) * scale) { this.mode = 'floating'; this.revealed = false; }
    else if (edge <= -DOCK.hide * scale) { this.mode = 'hidden'; this.revealed = false; }
    else { this.mode = 'snapped'; this.revealed = false; }
    this.state.x = this.target.x = clamp(raw.x, a.x + this.width / 2, a.x + a.width - this.width / 2);
    const attraction = this.mode === 'floating' ? 0 : (1 - smooth(0, DOCK.detach * scale, edge)) * .4;
    this.state.y = this.target.y = clamp(raw.y - Math.max(0, edge) * attraction, a.y, a.y + a.height - this.height);
    this.velocity.x = this.velocity.y = 0;
    this.target.p = this.mode === 'floating' ? 0 : smooth(0, DOCK.hide * scale, -edge);
    this.emit(); this.start();
  }
  end(cancelled = false) {
    if (!this.drag) return;
    this.drag = null;
    if (cancelled && this.mode === 'hidden') this.mode = 'snapped';
    this.suppressEnter = this.mode === 'hidden'; this.revealed = false;
    this.target.y = this.mode === 'floating' ? this.state.y : this.monitor.work.y;
    this.target.p = this.mode === 'hidden' ? 1 : 0;
    if (this.mode === 'hidden' || (this.mode === 'snapped' && this.target.w <= CAPSULE.width)) this.target.x = this.monitor.work.x + this.monitor.work.width / 2;
    this.start(() => this.remember());
  }
  reveal() { this.clearTimer(); this.mode = 'snapped'; this.revealed = false; this.suppressEnter = false; this.target.p = 0; this.start(() => this.remember()); }
  enter() {
    this.hover = true; this.clearTimer();
    if (this.drag || this.suppressEnter || this.mode !== 'hidden') return;
    const reveal = () => { this.timer = null; if (!this.hover || this.drag || this.disposed) return; this.revealed = true; this.target.p = 0; this.start(); };
    if (this.state.p < .9999) reveal(); else this.timer = this.port.later(reveal, DOCK.enter);
  }
  leave() {
    this.hover = false; this.suppressEnter = false; this.clearTimer();
    if (this.drag || this.mode !== 'hidden') return;
    this.timer = this.port.later(() => { this.timer = null; if (this.hover || this.drag || this.disposed) return; this.revealed = false; this.target.p = 1; this.start(); }, DOCK.leave);
  }
  dispose() { this.stop(); this.drag = null; this.disposed = true; }
}
