import { PInput } from './ui.jsx'

/**
 * Amount field. A plain number input, identical to every other numeric field
 * in the app (People, Investments, Budget) so behaviour is uniform everywhere.
 *
 * Was a custom Figma numpad; that pad is gone. Kept as a named wrapper rather
 * than inlining PInput at the call sites so `onNumpadToggle` callers and the
 * `{ target: { value } }` contract keep working untouched.
 */
export function AmountInput({ value, onChange, placeholder = '0', autoFocus, onNumpadToggle }) {
  return (
    <PInput
      type="number"
      value={value ?? ''}
      onChange={onChange}
      placeholder={placeholder}
      autoFocus={autoFocus}
    />
  )
}
