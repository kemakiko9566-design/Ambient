interface PlaybackClaim { id: string; at: number; }

export class PlaybackCoordinator {
  private latest: PlaybackClaim | null = null;
  private active = false;
  private channel: BroadcastChannel | null;
  private id = crypto.randomUUID();

  constructor(private lostPlayback: () => void) {
    this.channel = typeof window.BroadcastChannel === 'function' ? new window.BroadcastChannel('ambient-playback') : null;
    if (this.channel) this.channel.onmessage = (event) => {
      const claim = event.data as Partial<PlaybackClaim> | null;
      if (!claim || typeof claim.id !== 'string' || typeof claim.at !== 'number' || !Number.isFinite(claim.at) || claim.id === this.id) return;
      if (this.latest && (claim.at < this.latest.at || (claim.at === this.latest.at && claim.id < this.latest.id))) return;
      this.latest = { id: claim.id, at: claim.at };
      if (this.active) { this.active = false; this.lostPlayback(); }
    };
  }

  claim() {
    this.active = true;
    this.latest = { id: this.id, at: Math.max(Date.now(), (this.latest?.at ?? 0) + 1) };
    this.channel?.postMessage(this.latest);
  }

  release() { this.active = false; }
  close() { this.active = false; this.channel?.close(); this.channel = null; }
}
