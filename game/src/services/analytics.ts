/** Local event log only: no external services. In dev, inspect `window.__analytics`. */
export interface AnalyticsEvent { t: number; name: string; data?: Record<string, unknown> }

class Analytics {
  readonly events: AnalyticsEvent[] = [];
  private onceKeys = new Set<string>();

  log(name: string, data?: Record<string, unknown>) {
    this.events.push({ t: Math.round(performance.now()), name, data });
    if (this.events.length > 500) this.events.shift();
    if (import.meta.env.DEV) console.debug('[analytics]', name, data ?? '');
  }

  /** Funnel steps fire once per session. */
  once(name: string, data?: Record<string, unknown>) {
    if (this.onceKeys.has(name)) return;
    this.onceKeys.add(name);
    this.log(name, data);
  }
}

export const analytics = new Analytics();
(window as unknown as { __analytics: Analytics }).__analytics = analytics;
