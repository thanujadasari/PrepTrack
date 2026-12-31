import { useState } from 'react'
import { addDays, formatDate, type Day } from '../lib/types'

const shade = ['bg-raised', 'bg-accent/35', 'bg-accent/55', 'bg-accent/75', 'bg-accent']
/** One year of activity, a column per week (Sunday to Saturday). */
export default function Heatmap({ days, today }: { days: Day[]; today: string }) {
  const counts = new Map(days.map((d) => [d.date, d.solved]))
  const start = addDays(today, -364 - new Date(`${addDays(today, -364)}T00:00:00Z`).getUTCDay())
  const all: string[] = []
  for (let d = start; d <= today; d = addDays(d, 1)) all.push(d)
  const label = (d: string) => `${formatDate(d)}: ${counts.get(d) ?? 0} solved`
  const [picked, setPicked] = useState(today)
  return (
    <>
      <div className="overflow-x-auto pb-2" ref={(el) => { if (el) el.scrollLeft = el.scrollWidth }}>
        <div aria-hidden className="mb-1 flex h-4 gap-1 text-[10px] text-muted">
          {all.filter((_, i) => i % 7 === 0).map((d, i, weeks) => <span key={d} className="w-3 whitespace-nowrap">{i > 0 && d.slice(5, 7) !== weeks[i - 1].slice(5, 7) ? formatDate(d, { month: 'short' }) : ''}</span>)}
        </div>
        <div className="grid w-max grid-flow-col grid-rows-7 gap-1">
          {all.map((d) => <div key={d} title={label(d)} onMouseEnter={() => setPicked(d)} onClick={() => setPicked(d)} className={`h-3 w-3 rounded-[3px] ${shade[Math.min(counts.get(d) ?? 0, 4)]}`} />)}
        </div>
      </div>
      <p className="mt-1 text-xs text-muted">{label(picked)}</p>
    </>
  )
}
