/**
 * Local file header fields checked before the host extracts an extension.
 */
export type LocalEntry = {
  /**
   * General purpose bit flags, including the data descriptor flag.
   */
  flags: number;
  /**
   * ZIP compression method identifier.
   */
  method: number;
  /**
   * Package-relative path in the archive.
   */
  name: string;
};
