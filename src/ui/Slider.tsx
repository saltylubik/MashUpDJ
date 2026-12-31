import type { CSSProperties } from 'react'

interface Props {
  label: string
  min: number
  max: number
  step?: number
  value: number
  onChange: (value: number) => void
}

export function Slider({ label, min, max, step, value, onChange }: Props) {
  // Lets the style sheet color the part of the line before the handle.
  const style = { '--fill': (value - min) / (max - min) } as CSSProperties
  return (
    <input
      type="range"
      aria-label={label}
      style={style}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
    />
  )
}
