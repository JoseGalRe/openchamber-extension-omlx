/**
Remote catalog selected on one oMLX server.
 */
export type Hub = 'hf' | 'ms';

/**
Filters accepted by the selected catalog.
 */
export type Search = {
  /**
  Weight format.
   */
  format: 'all' | 'gguf' | 'mlx';
  /**
  Catalog to consult.
   */
  hub: Hub;
  /**
  Upper parameter count.
   */
  maxParams?: number | undefined;
  /**
  Maximum repository bytes.
   */
  maxSize?: number | undefined;
  /**
  Lower parameter count.
   */
  minParams?: number | undefined;
  /**
  Minimum repository bytes.
   */
  minSize?: number | undefined;
  /**
  Empty queries show recommendations for the server's memory.
   */
  query: string;
  /**
  Result ordering.
   */
  sort: 'created' | 'downloads' | 'trending';
};

/**
A hub repository.
 */
export type Repository = {
  /**
  Origin of the download.
   */
  hub: Hub;
  /**
  Organization and repository name.
   */
  repo: string;
};

/**
Suggested or matching checkpoint.
 */
export type Match = Repository & {
  /**
  Present in the server's local inventory.
   */
  installed: boolean;
  /**
  Parameter count, if available.
   */
  params?: null | number | undefined;
  /**
  Reported weight bytes; zero means unknown.
   */
  size: number;
};

/**
Reviewed group of files, identified without accepting file paths from the frame.
 */
export type Variant = {
  /**
  Display label for this download.
   */
  label: string;
  /**
  Fingerprint of the reviewed files.
   */
  revision: string;
  /**
  Total transfer bytes, zero if unknown.
   */
  size: number;
};

/**
Details and permissible downloads for one repository.
 */
export type Detail = Repository & {
  /**
  Available disk bytes, when known.
   */
  free: null | number;
  /**
  Weight bytes.
   */
  size: number;
  /**
  Files replaced by an update.
   */
  updates: string[];
  /**
  Choices validated by the service.
   */
  variants: Variant[];
};

/**
Server-owned transfer; paths, credentials and raw error text stay upstream.
 */
export type Transfer = Repository & {
  /**
  Task identifier on this hub.
   */
  id: string;
  /**
  Reported percentage.
   */
  progress: number;
  /**
  Bytes already received.
   */
  received: number;
  /**
  Bytes per second.
   */
  speed: number;
  /**
  Current stage.
   */
  status: 'cancelled' | 'completed' | 'downloading' | 'failed' | 'pending';
  /**
  Expected bytes, zero until known.
   */
  total: number;
};

/**
Model or auxiliary files on disk.
 */
export type Installed = {
  /**
  Local model identifier.
   */
  id: string;
  /**
  Display name, including the owner where known.
   */
  name: string;
  /**
  Repository, if known.
   */
  repo: null | string;
  /**
  Fingerprint of the local target, without exposing its path.
   */
  revision: string;
  /**
  Storage in bytes.
   */
  size: number;
  /**
  Reason to withhold destructive operations.
   */
  state: 'auxiliary' | 'available' | 'protected' | 'resident';
};

/**
Library operations on a stored server revision.
 */
export type LibraryRequest =
  | { /** A specific server task. */ task: TransferAction }
  | { /** Confirmed local model. */ remove: Pick<Installed, 'id' | 'revision'> }
  | { /** Explicitly request server rediscovery. */ rediscover: true }
  | { /** Read installed models, optionally checking for changes. */ disk: 'list' | 'updates' }
  | { /** Refresh the server task list. */ tasks: true }
  | { /** Repository to inspect. */ detail: Repository }
  | { /** Reviewed variant to download. */ download: Repository & { /** File fingerprint. */ revision: string } }
  | { /** Search criteria. */ search: Search };

/**
Task actions are restricted to the originating hub and task.
 */
export type TransferAction = Repository & {
  /**
  Requested state transition.
   */
  action: 'cancel' | 'forget' | 'retry';
  /**
  Server task ID.
   */
  id: string;
};

/**
Inventory and optional update check.
 */
export type Disk = {
  /**
  Repositories checked, including failures.
   */
  checked: null | number;
  /**
  Unsuccessful lookups.
   */
  failed: number;
  /**
  Available bytes when reported.
   */
  free: null | number;
  /**
  Models known to the downloader.
   */
  models: Installed[];
  /**
  Repository names with updated files.
   */
  updates: string[];
};

/**
Sanitized result for one Library view.
 */
export type LibraryPage =
  | { /** Catalog entries. */ matches: Match[] }
  | { /** Reviewable files. */ detail: Detail }
  | { /** Tasks from the available downloaders. */ tasks: Transfer[] }
  | { /** Verified storage inventory. */ disk: Disk };
