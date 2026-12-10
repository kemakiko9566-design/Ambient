// Ambient Core. Geometry is physical pixels; thresholds are logical pixels.
export type DockMode = 'floating' | 'snapped' | 'hidden';
export interface Point { x: number; y: number }
export interface Rect extends Point { width: number; height: number }
export interface DockMonitor { name?: string; scale: number; bounds: Rect; work: Rect }
export interface DockFrame {
  rect: Rect;
  offset: number;
  fullHeight: number;
  scale: number;
  mode: DockMode;
  sleeping: boolean;
  dragging: boolean;
}
export interface DockMemory {
  version: 1; mode: DockMode; x: number; y: number;
  monitor: Rect; scale: number;
}
export interface DockPort {
  apply(frame: DockFrame): void;
  save(memory: DockMemory): void;
  now(): number;
  raf(callback: FrameRequestCallback): number;
  cancelRaf(id: number): void;
  later(callback: () => void, delay: number): ReturnType<typeof setTimeout>;
  cancelLater(id: ReturnType<typeof setTimeout>): void;
}
export const DOCK = { snap: 12, detach: 28, hide: 12, strip: 5, animation: 200, enter: 180, leave: 550 } as const;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, Math.max(low, high)));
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

export class DockingController {
  private monitors: DockMonitor[];
  private monitor: DockMonitor;
  private logical = { width: 240, height: 54 };
  private position: Point = { x: 0, y: 0 };
  private mode: DockMode = 'floating';
  private offset = 0;
  private drag: { cursor: Point; position: Point; scale: number } | null = null;
  private hover = false;
  private suppressEnter = false;
  private revealed = false;
  private animation = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private reduced = false;

  constructor(private port: DockPort, monitors: DockMonitor[], memory?: DockMemory | null) {
    if (!monitors.length) throw new Error('No available display');
    this.monitors = monitors;
    this.monitor = monitors[0];
    const match = memory && monitors.find(({ bounds: b }) => b.x === memory.monitor.x && b.y === memory.monitor.y && b.width === memory.monitor.width && b.height === memory.monitor.height);
    if (match && memory) {
      this.monitor = match; this.mode = memory.mode;
      const ratio = match.scale / memory.scale;
      this.position = { x: match.work.x + (memory.x - match.work.x) * ratio, y: match.work.y + (memory.y - match.work.y) * ratio };
    } else this.position = { x: this.monitor.work.x + (this.monitor.work.width - this.width) / 2, y: this.monitor.work.y + 16 * this.monitor.scale };
    this.recover(); this.emit();
  }
  private get width() { return Math.min(Math.round(this.logical.width * this.monitor.scale), this.monitor.work.width); }
  private get height() { return Math.min(Math.round(this.logical.height * this.monitor.scale), this.monitor.work.height); }
  private get strip() { return Math.max(1, Math.round(DOCK.strip * this.monitor.scale)); }
  private recover() {
    const a = this.monitor.work;
    this.position.x = clamp(this.position.x, a.x, a.x + a.width - this.width);
    this.position.y = this.mode === 'floating' ? clamp(this.position.y, a.y, a.y + a.height - this.height) : a.y;
    this.offset = this.mode === 'hidden' && !this.revealed ? this.height - this.strip : 0;
  }
  private emit() {
    if (this.disposed) return;
    this.port.apply({ rect: { x: Math.round(this.position.x), y: Math.round(this.position.y), width: this.width, height: Math.max(this.strip, this.height - Math.round(this.offset)) },
      offset: Math.round(this.offset), fullHeight: this.height, scale: this.monitor.scale, mode: this.mode,
      sleeping: !this.drag && this.offset >= this.height - this.strip - .5, dragging: !!this.drag });
  }
  private remember() { this.port.save({ version: 1, mode: this.mode, x: this.position.x, y: this.position.y, monitor: this.monitor.bounds, scale: this.monitor.scale }); }
  private clearTimer() { if (this.timer !== null) this.port.cancelLater(this.timer); this.timer = null; }
  private interrupt() { if (this.animation) this.port.cancelRaf(this.animation); this.animation = 0; this.clearTimer(); }
  private animate(position: Point, offset: number, done?: () => void) {
    this.interrupt();
    const from = { ...this.position, offset: this.offset }, start = this.port.now();
    const draw = (now: number) => {
      if (this.disposed) return;
      const progress = this.reduced ? 1 : Math.min(1, (now - start) / DOCK.animation);
      const ease = 1 - Math.pow(1 - progress, 3);
      this.position = { x: from.x + (position.x - from.x) * ease, y: from.y + (position.y - from.y) * ease };
      this.offset = from.offset + (offset - from.offset) * ease;
      this.emit();
      this.animation = progress < 1 ? this.port.raf(draw) : 0;
      if (progress === 1) done?.();
    };
    if (this.reduced) draw(start + DOCK.animation); else this.animation = this.port.raf(draw);
  }
  setReduced(value: boolean) { this.reduced = value; }
  resize(width: number, height: number) {
    this.interrupt(); const previousWidth = this.width; this.logical = { width, height };
    this.position.x -= (this.width - previousWidth) / 2; this.recover(); this.emit();
  }
  refresh(monitors: DockMonitor[]) {
    if (!monitors.length) return;
    if (JSON.stringify(monitors) === JSON.stringify(this.monitors)) return;
    this.interrupt(); this.monitors = monitors;
    const old = this.monitor;
    this.monitor = monitors.find((m) => m.bounds.x === old.bounds.x && m.bounds.y === old.bounds.y) ?? monitors[0];
    if (this.monitor.bounds.x !== old.bounds.x || this.monitor.bounds.y !== old.bounds.y) {
      this.mode = 'floating'; this.revealed = false;
      this.position = { x: this.monitor.work.x + (this.monitor.work.width - this.width) / 2, y: this.monitor.work.y + 16 * this.monitor.scale };
    }
    this.recover(); this.emit(); this.remember();
  }
  begin(cursor: Point) {
    this.interrupt(); this.suppressEnter = false;
    // A revealed edge window is dragged from its visible position, not its hidden offset.
    this.drag = { cursor, position: { ...this.position }, scale: this.monitor.scale };
    this.emit();
  }
  move(cursor: Point) {
    if (!this.drag || this.disposed) return;
    this.monitor = monitorAt(cursor, this.monitors);
    const a = this.monitor.work, scale = this.monitor.scale;
    const raw = { x: cursor.x - (this.drag.cursor.x - this.drag.position.x) * scale / this.drag.scale,
      y: cursor.y - (this.drag.cursor.y - this.drag.position.y) * scale / this.drag.scale };
    const edge = raw.y - a.y;
    if (edge > (this.mode === 'floating' ? DOCK.snap : DOCK.detach) * scale) { this.mode = 'floating'; this.revealed = false; }
    else if (edge <= -DOCK.hide * scale) { this.mode = 'hidden'; this.revealed = false; }
    else if (this.mode === 'floating') this.mode = 'snapped';
    this.position.x = clamp(raw.x, a.x, a.x + a.width - this.width);
    // Gentle magnetic convergence while holding; release finishes the remaining distance.
    const y = this.mode === 'floating' ? clamp(raw.y, a.y, a.y + a.height - this.height) : a.y;
    this.position.y += (y - this.position.y) * (this.mode === 'floating' ? 1 : .45);
    const progress = this.mode === 'floating' ? 0 : clamp(-edge / (DOCK.hide * scale), 0, 1);
    this.offset += (progress * (this.height - this.strip) - this.offset) * .45;
    this.emit();
  }
  end(cancelled = false) {
    if (!this.drag) return;
    this.drag = null;
    if (cancelled && this.mode === 'hidden') { this.mode = 'snapped'; this.revealed = false; }
    this.suppressEnter = this.mode === 'hidden' && !this.revealed;
    const y = this.mode === 'floating' ? this.position.y : this.monitor.work.y;
    this.animate({ x: this.position.x, y }, this.mode === 'hidden' && !this.revealed ? this.height - this.strip : 0, () => this.remember());
  }
  enter() {
    this.hover = true; this.clearTimer();
    if (this.drag || this.suppressEnter || this.mode !== 'hidden') return;
    if (this.offset < this.height - this.strip - .5) {
      this.revealed = true; this.animate({ ...this.position, y: this.monitor.work.y }, 0); return;
    }
    this.timer = this.port.later(() => {
      this.timer = null;
      if (!this.hover || this.drag || this.disposed) return;
      this.revealed = true; this.animate({ ...this.position, y: this.monitor.work.y }, 0);
    }, DOCK.enter);
  }
  leave() {
    this.hover = false; this.suppressEnter = false; this.clearTimer();
    if (this.drag || this.mode !== 'hidden') return;
    this.timer = this.port.later(() => {
      this.timer = null;
      if (this.hover || this.drag || this.disposed) return;
      this.revealed = false; this.animate({ ...this.position, y: this.monitor.work.y }, this.height - this.strip);
    }, DOCK.leave);
  }
  dispose() { this.interrupt(); this.drag = null; this.disposed = true; }
}
