'use client'

export interface DatePreset {
  id: string
  label: string
}

export default function DateFilters({
  presets,
  value,
  from,
  to,
  onChange,
}: {
  presets: DatePreset[]
  value: string
  from: string
  to: string
  onChange: (value: string, from: string, to: string) => void
}) {
  return (
    <div>
      <div className="flex gap-4 overflow-x-auto text-sm">
        {presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => onChange(preset.id, from, to)}
            className={value === preset.id ? 'font-medium text-[#3b6ff5]' : 'text-neutral-400'}
          >
            {preset.label}
          </button>
        ))}
      </div>
      {value === 'custom' ? (
        <div className="mt-3 flex gap-3 text-sm">
          <input
            type="date"
            value={from}
            onChange={(event) => onChange('custom', event.target.value, to)}
            className="bg-transparent text-foreground"
          />
          <input
            type="date"
            value={to}
            onChange={(event) => onChange('custom', from, event.target.value)}
            className="bg-transparent text-foreground"
          />
        </div>
      ) : null}
    </div>
  )
}
