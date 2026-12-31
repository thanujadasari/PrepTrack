import { QueryClient, keepPreviousData, queryOptions } from '@tanstack/react-query'
import { api } from './api'

// Saved answers are shown at once. After 30 seconds they are also refreshed in the background.
export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, gcTime: 10 * 60_000, retry: 1 } },
})

/** One definition per API path, so pages and prefetching share the same cache entry. */
export const apiQuery = <T>(path: string) =>
  queryOptions({ queryKey: [path], queryFn: () => api<T>(path), placeholderData: path.startsWith('/questions?') ? keepPreviousData : undefined })

// What each section needs, fetched as soon as the pointer or keyboard reaches its link.
// Dashboard and Analytics each load in a single request.
const sectionData: Record<string, string[]> = {
  '/': ['/dashboard'],
  '/roadmap': ['/roadmap'],
  '/questions': ['/questions?', '/questions/topics'],
  '/platforms': ['/platforms'],
  '/analytics': ['/analytics'],
  '/revisions': ['/revisions'],
  '/profile': ['/platforms'],
}
export const prefetchSection = (to: string, search = '') =>
  sectionData[to]?.forEach((path) => void queryClient.prefetchQuery(apiQuery(path === '/questions?' ? `/questions?${search.replace(/^\?/, '')}` : path)))

// Which saved answers a change makes out of date. Anything not listed stays cached.
const LEARNING = ['/dashboard', '/analytics', '/roadmap', '/questions', '/revisions', '/notifications']
const affects: [string, string[]][] = [
  ['/questions', LEARNING],
  ['/revisions', LEARNING],
  ['/roadmap', LEARNING],
  ['/platforms', ['/platforms', '/dashboard', '/analytics', '/roadmap', '/companion']],
  ['/companion', ['/companion']],
  ['/profile', ['/profile', '/platforms', ...LEARNING]],
]
/** Refreshes only the data a change can affect. Pages on screen reload; others reload when next opened. */
export function invalidateAfter(path: string) {
  const prefixes = affects.find(([p]) => path.startsWith(p))?.[1]
  if (!prefixes) return queryClient.invalidateQueries()
  return queryClient.invalidateQueries({ predicate: (q) => prefixes.some((p) => String(q.queryKey[0]).startsWith(p)) })
}
