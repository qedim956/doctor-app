// No analytics provider exists yet: a no-op sink that a real one can replace via setAnalytics.
// Never send health values (conditions, age, weight, height) — only that a step was answered.
export type AnalyticsProps = Record<string, string | number | boolean | readonly string[]>;

export interface Analytics {
  track(event: string, props?: AnalyticsProps): void;
}

let sink: Analytics = { track: () => {} };

export function setAnalytics(analytics: Analytics): void {
  sink = analytics;
}

export function track(event: string, props?: AnalyticsProps): void {
  try {
    sink.track(event, props);
  } catch {
    // analytics must never break the flow
  }
}
