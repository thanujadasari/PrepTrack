import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

const LEVEL_COLOURS = ['#34d399', '#fbbf24', '#fb7185']
const tip = { contentStyle: { background: 'var(--color-raised)', border: '1px solid var(--color-border)', borderRadius: 8 }, itemStyle: { color: 'var(--color-ink)' }, labelStyle: { color: 'var(--color-muted)' }, cursor: { fill: 'var(--color-raised)' } }
const axis = { stroke: 'var(--color-muted)', fontSize: 12, tickLine: false, axisLine: false }
const grid = <CartesianGrid stroke="var(--color-border)" vertical={false} />

export const Bars = ({ data, x, bars, height = 220 }: { data: object[]; x: string; bars: { key: string; name: string; colour: string }[]; height?: number }) => (
  <ResponsiveContainer width="100%" height={height}>
    <BarChart data={data}>{grid}<XAxis dataKey={x} {...axis} /><YAxis allowDecimals={false} width={28} {...axis} /><Tooltip {...tip} />
      {bars.map((b) => <Bar key={b.key} dataKey={b.key} name={b.name} fill={b.colour} radius={[4, 4, 0, 0]} maxBarSize={32} />)}
    </BarChart>
  </ResponsiveContainer>
)
export const Trend = ({ data }: { data: { date: string; total: number }[] }) => (
  <ResponsiveContainer width="100%" height={220}>
    <AreaChart data={data}>{grid}<XAxis dataKey="date" minTickGap={30} {...axis} /><YAxis allowDecimals={false} width={28} {...axis} /><Tooltip {...tip} />
      <Area dataKey="total" name="Total solved" stroke="#7c5cff" fill="#7c5cff" fillOpacity={0.2} strokeWidth={2} />
    </AreaChart>
  </ResponsiveContainer>
)
export function Donut({ data }: { data: { name: string; value: number }[] }) {
  return (
    <>
      <ResponsiveContainer width="100%" height={170}>
        <PieChart><Pie data={data} dataKey="value" innerRadius={52} outerRadius={78} stroke="none">{data.map((d, i) => <Cell key={d.name} fill={LEVEL_COLOURS[i]} />)}</Pie><Tooltip {...tip} /></PieChart>
      </ResponsiveContainer>
      <ul className="flex justify-center gap-5 text-xs">{data.map((d, i) => <li key={d.name} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: LEVEL_COLOURS[i] }} />{d.name} {d.value}</li>)}</ul>
    </>
  )
}
