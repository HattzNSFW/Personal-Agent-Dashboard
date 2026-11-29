import { useEffect, useRef, useState } from 'react'

const EMOJIS = [
  '📄', '📝', '📚', '📖', '✏️', '🧠', '✅', '☑️', '📌', '🎯', '🚀', '🧩',
  '💼', '💳', '💰', '🏦', '🌿', '💚', '🩺', '🔄', '📅', '🗓️', '📆', '⏱️',
  '🏡', '✨', '💡', '🔖', '🎧', '🗣️', '🧭', '📊', '🗺️', '📦', '🎉', '☕',
]

interface EmojiPickerProps {
  value: string
  onChange: (value: string) => void
  label?: string
}

export function EmojiPicker({ value, onChange, label = 'Escolher ícone' }: EmojiPickerProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  return (
    <div className="emoji-picker" ref={rootRef}>
      <button
        type="button"
        className="emoji-picker__trigger"
        aria-label={label}
        title={label}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {value}
      </button>
      {open && (
        <div className="emoji-picker__panel" role="dialog" aria-label={label}>
          {EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className={emoji === value ? 'is-active' : ''}
              onClick={() => {
                onChange(emoji)
                setOpen(false)
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
