// Scoring system utilities

import { getLocalDateFromISO, getLocalDateFromISOWithTimezone } from './dates';

export type ScoringMode = 'binary' | 'scaled' | 'tiered';

export interface ScoreTier {
  threshold: number;
  points: number;
}

export interface MetricScoringConfig {
  points: number;
  scoring_mode?: ScoringMode;
  threshold?: number;
  tiers?: ScoreTier[];
}

export interface MetricWithScoring {
  id: string;
  name: string;
  type: string;
  required: boolean;
  config: any;
  /** 'daily' (default when absent) | 'weekly' | 'monthly' | 'onetime' */
  frequency?: string;
  points?: number;
  scoring_mode?: ScoringMode;
  threshold?: number;
  threshold_type?: 'min' | 'max';
  tiers?: ScoreTier[];
}

/**
 * Calculate points for a single metric based on its value and scoring configuration
 */
export function calculateMetricPoints(
  metric: MetricWithScoring,
  value: any
): number {
  const points = metric.points || 1;
  const scoringMode = metric.scoring_mode || 'binary';

  // If no value provided and metric is not required, return 0
  if (value === null || value === undefined || value === '') {
    return metric.required ? 0 : 0;
  }

  switch (metric.type) {
    case 'boolean':
      return value === true ? points : 0;

    case 'number':
    case 'duration':
      return calculateNumericPoints(
        Number(value),
        points,
        scoringMode,
        metric.threshold,
        metric.threshold_type,
        metric.tiers
      );

    case 'choice':
      // If value is selected, award points
      return value && value !== '' ? points : 0;

    case 'text':
      // If text is provided and meets minimum length, award points
      const text = String(value);
      return text.length > 0 ? points : 0;

    case 'file':
      // If file is uploaded, award points
      return value && (Array.isArray(value) ? value.length > 0 : true) ? points : 0;

    default:
      return 0;
  }
}

/**
 * Calculate points for numeric/duration metrics based on scoring mode
 */
function calculateNumericPoints(
  value: number,
  maxPoints: number,
  scoringMode: ScoringMode,
  threshold?: number,
  thresholdType: 'min' | 'max' = 'min',
  tiers?: ScoreTier[]
): number {
  if (scoringMode === 'binary') {
    if (thresholdType === 'max') {
      // For max threshold: award points if value is AT MOST the threshold
      const targetValue = threshold ?? 0;
      return value <= targetValue ? maxPoints : 0;
    } else {
      // For min threshold: award points if value is AT LEAST the threshold.
      // With no threshold configured, a logged 0 is "did nothing", not a win.
      if (threshold === undefined || threshold === null) {
        return value > 0 ? maxPoints : 0;
      }
      return value >= threshold ? maxPoints : 0;
    }
  }

  if (scoringMode === 'scaled') {
    const target = threshold ?? 100;

    if (thresholdType === 'max') {
      // For max threshold: less is better, full points at 0, zero points at threshold
      if (value >= target) return 0;
      const percentage = 1 - (value / target);
      return Math.round(maxPoints * Math.max(0, Math.min(1, percentage)));
    } else {
      // For min threshold: more is better, full points at threshold or above
      const percentage = Math.min(value / target, 1);
      return Math.round(maxPoints * percentage);
    }
  }

  if (scoringMode === 'tiered' && tiers && tiers.length > 0) {
    if (thresholdType === 'max') {
      // Sort tiers by threshold ascending for max type
      const sortedTiers = [...tiers].sort((a, b) => a.threshold - b.threshold);

      // Find the highest tier the value meets (value <= threshold)
      for (const tier of sortedTiers) {
        if (value <= tier.threshold) {
          return tier.points;
        }
      }
    } else {
      // Sort tiers by threshold descending for min type
      const sortedTiers = [...tiers].sort((a, b) => b.threshold - a.threshold);

      // Find the highest tier the value meets (value >= threshold)
      for (const tier of sortedTiers) {
        if (value >= tier.threshold) {
          return tier.points;
        }
      }
    }

    return 0;
  }

  return 0;
}

/**
 * Calculate total points for a daily entry
 */
export function calculateDailyPoints(
  metrics: MetricWithScoring[],
  metricData: Record<string, any>
): {
  basePoints: number;
  breakdown: Record<string, number>;
  allRequiredComplete: boolean;
} {
  let basePoints = 0;
  const breakdown: Record<string, number> = {};
  let allRequiredComplete = true;

  for (const metric of metrics) {
    const value = metricData[metric.id];
    const points = calculateMetricPoints(metric, value);

    breakdown[metric.id] = points;
    basePoints += points;

    // Check if required metrics are complete
    if (metric.required && points === 0) {
      allRequiredComplete = false;
    }
  }

  return {
    basePoints,
    breakdown,
    allRequiredComplete,
  };
}

// ---------------------------------------------------------------------------
// Daily entry scoring (the single definition of "completed" and of bonuses)
// ---------------------------------------------------------------------------

/**
 * Daily-frequency metrics are the only ones scored inside a daily entry.
 * Weekly/monthly/one-time tasks have their own completion tables and actions.
 * Metrics created before the frequency field existed have none: treat as daily.
 */
export function isDailyMetric(metric: { frequency?: string }): boolean {
  return !metric.frequency || metric.frequency === 'daily';
}

export function getDailyMetrics<T extends { frequency?: string }>(metrics: T[]): T[] {
  return metrics.filter(isDailyMetric);
}

/**
 * Whether a task exists on a given day (YYYY-MM-DD). Tasks added partway
 * through a challenge must not make the days before them look unfinished.
 *
 * `starts_at` is the moment a task was added, so it depends on the timezone.
 * `ends_at` is a calendar day that happens to be stored as midnight UTC, so
 * only its date part counts.
 */
export function isMetricActiveOn(
  metric: { starts_at?: string | null; ends_at?: string | null },
  date: string,
  timezone?: string
): boolean {
  if (metric.starts_at) {
    const start = timezone
      ? getLocalDateFromISOWithTimezone(metric.starts_at, timezone)
      : getLocalDateFromISO(metric.starts_at);
    if (date < start) return false;
  }
  return !metric.ends_at || date <= metric.ends_at.split('T')[0];
}

/**
 * Whether a logged value counts as "the user entered something" for this
 * metric. `false` on a boolean metric means "not done", so it is not a value.
 */
export function hasMetricValue(value: any): boolean {
  if (value === null || value === undefined || value === '' || value === false) {
    return false;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  return true;
}

/** A streak bonus stops growing after this many days in a row. */
export const STREAK_BONUS_DAYS = 5;
/** Extra points for a full streak, as a percentage of that day's points. */
export const DEFAULT_STREAK_BONUS_PERCENT = 20;

/**
 * The streak rule a challenge was created with, or null for older challenges.
 *
 * Older challenges pay `streak_bonus_points` times the length of the streak,
 * without a limit, so by day 30 the bonus outweighs the habits and one missed
 * day costs about a month of points. Newer ones store a percentage in
 * `creator_settings`. Each challenge keeps its rule, so nobody's score changes
 * partway through.
 */
export function getStreakBonusPercent(challenge: { creator_settings?: unknown }): number | null {
  const percent = (challenge.creator_settings as { streak_bonus_percent?: unknown } | null | undefined)
    ?.streak_bonus_percent;
  return typeof percent === 'number' && percent >= 0 ? percent : null;
}

export interface DailyEntryScore {
  /** True when at least one daily metric has a value AND every required daily metric scored. */
  isCompleted: boolean;
  hasAnyValue: boolean;
  allRequiredComplete: boolean;
  basePoints: number;
  streakBonus: number;
  perfectDayBonus: number;
  bonusPoints: number;
  totalPoints: number;
  breakdown: Record<string, number>;
}

/**
 * Score a daily entry deterministically from its data and the streak the
 * participant carried into that date.
 *
 * - Completion is DERIVED here, never trusted from the client: an empty or
 *   partial submission is stored, but as is_completed = false, so streaks,
 *   the calendar and completion stats stay honest.
 * - Only daily-frequency metrics participate. Required weekly/one-time tasks
 *   no longer make the perfect-day bonus unreachable.
 * - Bonuses apply only to completed days, and the streak bonus is a pure
 *   function of `streakBefore` (consecutive completed days ending yesterday),
 *   so re-saving an entry can never change its score.
 */
export function scoreDailyEntry(
  metrics: MetricWithScoring[],
  metricData: Record<string, any> | null | undefined,
  challenge: {
    enable_streak_bonus?: boolean | null;
    streak_bonus_points?: number | null;
    enable_perfect_day_bonus?: boolean | null;
    perfect_day_bonus_points?: number | null;
    creator_settings?: unknown;
  },
  streakBefore: number
): DailyEntryScore {
  const dailyMetrics = getDailyMetrics(metrics || []);
  const data = metricData || {};

  const { basePoints, breakdown, allRequiredComplete } = calculateDailyPoints(dailyMetrics, data);
  const hasAnyValue = dailyMetrics.some((m) => hasMetricValue(data[m.id]));
  const isCompleted = hasAnyValue && allRequiredComplete;

  let streakBonus = 0;
  let perfectDayBonus = 0;

  if (isCompleted && challenge.enable_perfect_day_bonus) {
    perfectDayBonus = challenge.perfect_day_bonus_points || 10;
  }

  if (isCompleted && challenge.enable_streak_bonus && streakBefore > 0) {
    const percent = getStreakBonusPercent(challenge);
    if (percent === null) {
      streakBonus = (challenge.streak_bonus_points || 5) * streakBefore;
    } else {
      const share = Math.min(streakBefore, STREAK_BONUS_DAYS) / STREAK_BONUS_DAYS;
      streakBonus = Math.round((basePoints + perfectDayBonus) * (percent / 100) * share);
    }
  }

  const bonusPoints = streakBonus + perfectDayBonus;

  return {
    isCompleted,
    hasAnyValue,
    allRequiredComplete,
    basePoints,
    streakBonus,
    perfectDayBonus,
    bonusPoints,
    totalPoints: basePoints + bonusPoints,
    breakdown,
  };
}
