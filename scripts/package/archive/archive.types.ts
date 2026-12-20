/**
 * The size of a ZIP, as OpenChamber measures it on install.
 */
export type ZipSize = {
  /**
   * The archive's size, in bytes.
   */
  readonly compressedBytes: number;
  /**
   * How many files it holds.
   */
  readonly files: number;
  /**
   * The size of every file once extracted, in bytes.
   */
  readonly uncompressedBytes: number;
};

/**
 * A built ZIP.
 */
export type BuiltZip = {
  /**
   * The archive.
   */
  readonly bytes: Uint8Array;
  /**
   * Its size.
   */
  readonly size: ZipSize;
};

/**
 * Package metadata used to name the extension archive.
 */
export type PackageInfo = {
  /**
   * The package name, including its scope.
   */
  readonly name: string;
  /**
   * The published version.
   */
  readonly version: string;
};
