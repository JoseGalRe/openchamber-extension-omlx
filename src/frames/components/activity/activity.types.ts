import type { Sample } from 'frames/monitor/monitor.types.ts';
import type { Activity, ModelActivity } from 'omlx/activity/activity.types.ts';

/**
 * Server speed history, including the period before the first reading.
 */
export type SpeedTraceProps = {
  /**
   * Use a single-row trace without the area fill or vertical scale in Work Status.
   */
  compact?: boolean;
  /**
   * Latest live sample for the selected server.
   */
  sample: Sample | undefined;
};

/**
 * Activity used to label the current phase.
 */
export type PhaseProps = {
  /**
   * Model represented by this control.
   */
  item: ModelActivity;
};

/**
 * Reason administrative data is unavailable.
 */
export type DetailNoticeProps = {
  /**
   * Public failure code, when available.
   */
  error: Activity['detailError'];
};

/**
 * Live activity shown in the panel or Work Status.
 */
export type SummaryProps = {
  /**
   * Whether to use the compact presentation.
   */
  compact?: boolean;
  /**
   * Latest live sample for the selected server.
   */
  sample: Sample;
};
