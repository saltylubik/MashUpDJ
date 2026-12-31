import { useRef, useState } from 'react'

interface Props {
  label: string
  value: number
  decimals: number
  min: number
  max?: number
  step: number
  /** Report every change while typing. Otherwise only once Enter is pressed or the field is left. */
  live?: boolean
  disabled?: boolean
  placeholder?: string
  onChange: (value: number) => void
}

export function NumberField(props: Props) {
  const { label, value, decimals, min, max, step, live, disabled, placeholder, onChange } = props
  // What is being typed, which may not be a number yet. Null when not typing.
  const [draft, setDraft] = useState<string | null>(null)
  const latest = useRef<number | null>(null)
  const shown = Number.isFinite(value) ? String(Number(value.toFixed(decimals))) : ''

  const finish = () => {
    if (!live && latest.current !== null) onChange(latest.current)
    latest.current = null
    setDraft(null)
  }

  return (
    <input
      type="number"
      className="number"
      aria-label={label}
      title={label}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      placeholder={placeholder}
      value={draft ?? shown}
      onChange={(event) => {
        const { value: text, valueAsNumber } = event.target
        setDraft(text)
        latest.current = Number.isFinite(valueAsNumber) && text !== shown ? valueAsNumber : null
        if (live && latest.current !== null) onChange(latest.current)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') latest.current = null
        if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur()
      }}
      onBlur={finish}
    />
  )
}
