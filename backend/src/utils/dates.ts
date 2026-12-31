/** Today as YYYY-MM-DD in the user's time zone. */
export const todayIn = (timeZone: string, at = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(at)

export const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)

export const isTimeZone = (timeZone: string) => {
  try { todayIn(timeZone); return true } catch { return false }
}

/** Streaks from a list of active dates (any order, duplicates allowed). */
export function streaks(dates: string[], today: string) {
  const days = new Set(dates)
  let longest = 0
  for (const day of days) {
    if (days.has(addDays(day, -1))) continue
    let length = 1
    while (days.has(addDays(day, length))) length++
    longest = Math.max(longest, length)
  }
  // Today may still be in progress, so a streak that ended yesterday is still alive.
  let cursor = days.has(today) ? today : addDays(today, -1)
  let current = 0
  while (days.has(cursor)) { current++; cursor = addDays(cursor, -1) }
  return { current, longest }
}
