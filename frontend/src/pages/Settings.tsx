import { Card, PageHeader, btn, input } from '../components/ui'
export default function Settings() {
  return (
    <>
      <PageHeader title="Profile & Settings" sub="Account details are loaded after login is connected (Phase 4)." />
      <Card className="max-w-lg"><div className="space-y-3"><input className={input} placeholder="Name" disabled /><input className={input} placeholder="Email" disabled /><button className={btn} disabled>Log out</button></div></Card>
    </>
  )
}
