/**
 * Numeric override shared by the local and server model editors.
 */
export type NumberFieldProps = {
  /**
   * Prevent changes while another operation owns the editor.
   */
  disabled: boolean;
  /**
   * Unique input identifier within the model dialog.
   */
  id: string;
  /**
   * Known effective value when no override is present.
   */
  inherited?: number | undefined;
  /**
   * Localized field name.
   */
  label: string;
  /**
   * Inclusive upper bound.
   */
  max: number;
  /**
   * Inclusive lower bound.
   */
  min: number;
  /**
   * Update the draft without applying the change.
   *
   * @param value Numeric input or undefined to inherit.
   *
   * @example
   * onChange={setTemperature}
   *
   * @returns Nothing.
   */
  onChange: (value: number | undefined) => void;
  /**
   * Offer a slider when the range is meaningful.
   */
  slider: boolean;
  /**
   * Slider increment. A unit step also requires whole numbers.
   */
  step: number;
  /**
   * Explicit override, absent for an inherited field.
   */
  value: number | undefined;
};
