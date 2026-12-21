import type { Api } from 'frames/api/api.types.ts';
import type { Monitor } from 'frames/monitor/monitor.types.ts';
import type { ServerInfo } from 'omlx/servers/servers.types.ts';
import type { Usage } from 'omlx/usage/usage.types.ts';

/**
 * Saved connections and read-only operations for the usage tab.
 */
export type UsageProps = {
  /**
   * Host-backed activity and history readers.
   */
  api: Pick<Api, 'activity' | 'usage'>;
  /**
   * Panel selection when the tab opens.
   */
  initialId: number;
  /**
   * Connections in saved order.
   */
  servers: ServerInfo[];
};

/**
 * One independently monitored row.
 */
export type Row = Monitor & {
  /**
   * Connection owning the sample.
   */
  server: ServerInfo;
};

/**
 * Calendar data for the selected server.
 */
export type ChartProps = {
  /**
   * Validated range and summaries.
   */
  data: Usage;
};
