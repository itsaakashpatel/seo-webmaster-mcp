import { ratio } from "../analytics.js";
import type { Metrics } from "./types.js";

export interface MetricSample {
  readonly clicks: number;
  readonly impressions: number;
  readonly position: number | null;
}

/** Adds samples. The position is weighted by impressions, and ignores samples without one. */
export function totalMetrics(samples: readonly MetricSample[]): Metrics {
  const clicks = samples.reduce((sum, sample) => sum + sample.clicks, 0);
  const impressions = samples.reduce((sum, sample) => sum + sample.impressions, 0);
  const placed = samples.filter((sample) => sample.position !== null);
  const weight = placed.reduce((sum, sample) => sum + sample.impressions, 0);
  const weighted = placed.reduce(
    (sum, sample) => sum + (sample.position ?? 0) * sample.impressions,
    0,
  );
  return {
    clicks,
    impressions,
    ctr: ratio(clicks, impressions),
    position: weight > 0 ? weighted / weight : null,
  };
}
