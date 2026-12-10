function low(value: number | null, values: Array<number | null>) {
  if (value == null) return false
  const present = values.filter((item): item is number => item != null)
  if (present.length < 2) return value <= 2.2
  const highest = Math.max(...present)
  return value <= 2.2 || highest - value >= 0.3
}

function Reading({ value, label, values }: { value: number | null; label: string; values: Array<number | null> }) {
  const warn = low(value, values)
  return (
    <div className="text-center">
      <div className={`text-lg tabular-nums ${warn ? 'text-red-500' : 'text-neutral-500'}`}>
        {value == null ? '—' : value.toFixed(1)}
      </div>
      <div className="text-[11px] text-neutral-400">{label}</div>
    </div>
  )
}

export default function TireDiagram({
  fl,
  fr,
  rl,
  rr,
}: {
  fl: number | null
  fr: number | null
  rl: number | null
  rr: number | null
}) {
  const values = [fl, fr, rl, rr]
  if (values.every((value) => value == null)) return null

  return (
    <div className="mx-auto grid w-56 grid-cols-[1fr_72px_1fr] items-center gap-y-3">
      <Reading value={fl} label="左前" values={values} />
      <svg viewBox="0 0 72 120" className="row-span-2 h-24 w-full text-neutral-400" aria-hidden>
        <rect x="22" y="8" width="28" height="104" rx="12" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M28 28h16M28 92h16" stroke="currentColor" strokeWidth="1.2" />
        <rect x="8" y="22" width="8" height="18" rx="2" fill="currentColor" />
        <rect x="56" y="22" width="8" height="18" rx="2" fill="currentColor" />
        <rect x="8" y="80" width="8" height="18" rx="2" fill="currentColor" />
        <rect x="56" y="80" width="8" height="18" rx="2" fill="currentColor" />
      </svg>
      <Reading value={fr} label="右前" values={values} />
      <Reading value={rl} label="左后" values={values} />
      <Reading value={rr} label="右后" values={values} />
    </div>
  )
}
