import type { MountedView } from '../testing.types.ts';
import type { StatusProps } from 'frames/status/status.types.ts';
import type { Activity } from 'omlx/activity/activity.types.ts';
import type { Command, Snapshot } from 'omlx/models/models.types.ts';
import type { ServerInfo, ServerInput } from 'omlx/servers/servers.types.ts';
import type { HostClient } from '@openchamber/sdk';
import type { Mock } from 'vite-plus/test';

/**
 * SDK subscriptions and actions recorded in frame tests.
 */
type RecordedMethod = 'onDirectory' | 'onItem' | 'onStatusControl' | 'openSurface' | 'setHeight' | 'setStatusControls';

/**
 * Host methods that tests can observe or delay independently.
 */
type FrameHost = StatusProps['host'] & {
  /**
   * Recorded subscriptions and actions.
   */
  [Key in RecordedMethod]: Mock<HostClient[Key]>;
};

/**
 * Controls for an individual host connection.
 */
type FrameState = {
  /**
   * Simulate an unavailable service.
   */
  fail: boolean;
  /**
   * Gate for the first server's inventory reads.
   */
  first: Promise<void>;
  /**
   * Notify the mounted frame of a language change.
   *
   * @param tag Requested locale.
   *
   * @example view.state.locale('en')
   *
   * @returns Nothing.
   */
  locale: (tag: string) => void;
  /**
   * Number of activity reads served.
   */
  polls: number;
};

/**
 * An isolated frame with controllable service responses and a record of writes.
 */
export type FrameView = MountedView & {
  /**
   * Activity returned by the next poll.
   */
  readonly activity: Activity;
  /**
   * Submitted residency commands.
   */
  readonly commands: Command[];
  /**
   * Find an input by accessible label.
   *
   * @param label Visible label.
   * @param role Accessible role.
   *
   * @example view.field('Name')
   *
   * @returns The matching input.
   */
  readonly field: (label: string, role?: string) => HTMLInputElement;
  /**
   * Dispatch an input event with the requested value.
   *
   * @param label Visible label.
   * @param value Replacement text.
   *
   * @example view.fill('Name', 'Studio')
   *
   * @returns Nothing.
   */
  readonly fill: (label: string, value: string) => void;
  /**
   * Bridge shared by the panel and Work Status.
   */
  readonly host: FrameHost;
  /**
   * Submitted connection edits.
   */
  readonly saved: ServerInput[];
  /**
   * Connections visible to the frame.
   */
  readonly servers: ServerInfo[];
  /**
   * Inventory returned by the next inspection.
   */
  readonly snapshot: Snapshot;
  /**
   * Host controls and counters.
   */
  readonly state: FrameState;
};
