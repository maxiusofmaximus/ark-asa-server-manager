import React, { useState } from 'react'

interface NumericInputProps {
  value: number
  onChange: (value: number) => void
  step?: number
  min?: number
  max?: number
  disabled?: boolean
}

export default function NumericInput({
  value,
  onChange,
  step = 0.1,
  min,
  max,
  disabled = false,
}: NumericInputProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [tempValue, setTempValue] = useState(value.toString())

  const handleBlur = () => {
    const num = parseFloat(tempValue)
    if (Number.isFinite(num)) {
      let finalValue = step === 1 ? Math.round(num) : num
      if (min !== undefined && finalValue < min) finalValue = min
      if (max !== undefined && finalValue > max) finalValue = max
      if (finalValue !== value) onChange(finalValue)
    }
    setIsEditing(false)
    setTempValue(value.toString())
  }

  if (isEditing) {
    return (
      <input
        autoFocus
        type="number"
        value={tempValue}
        onChange={(e) => setTempValue(e.target.value)}
        onBlur={handleBlur}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            e.stopPropagation()
            setIsEditing(false)
            setTempValue(value.toString())
          }
        }}
        step={step}
        min={min}
        max={max}
        disabled={disabled}
        className="bg-transparent border-b border-ark-cyan text-ark-cyan text-right w-24 focus:outline-none"
      />
    )
  }

  return (
    <button type="button" disabled={disabled}
      onClick={() => { setTempValue(String(value)); setIsEditing(true) }}
      className={`text-right text-ark-cyan cursor-pointer ${disabled ? 'opacity-50' : 'hover:text-ark-cyan/80'}`}
    >
      {Number.isInteger(value) ? value.toString() : String(value)}
    </button>
  )
}
