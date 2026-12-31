/** The PrepTrack Companion's fixed extension id (set by the "key" in companion/manifest.json). */
export const COMPANION_ID = 'lapadlnecaphclapfcijggafjkgjkdml'

type Runtime = { sendMessage: (id: string, msg: object, reply: (answer: unknown) => void) => void; lastError?: unknown }
const runtime = () => (window as unknown as { chrome?: { runtime?: Runtime } }).chrome?.runtime

export type CompanionReply = { ok?: boolean; message?: string; installed?: boolean; configured?: boolean; sameApp?: boolean; pending?: boolean; version?: string; name?: string;
  lastSync?: Record<string, { at: number; ok: boolean; message: string }>; queued?: number }

/**
 * Asks the Companion something. Resolves null when it is not installed, or this browser or address cannot reach it
 * (it accepts requests from localhost and workers.dev addresses; see companion/README.md for your own domain).
 */
export function askCompanion(msg: object, timeoutMs = 60_000): Promise<CompanionReply | null> {
  const r = runtime()
  if (!r?.sendMessage) return Promise.resolve(null)
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs)
    try {
      r.sendMessage(COMPANION_ID, msg, (answer) => { clearTimeout(timer); resolve(r.lastError ? null : (answer as CompanionReply) ?? null) })
    } catch { clearTimeout(timer); resolve(null) }
  })
}
