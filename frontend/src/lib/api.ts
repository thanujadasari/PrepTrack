import { useQuery } from '@tanstack/react-query'
import { apiQuery, invalidateAfter } from './query'

export async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const data = await request<T>(path, method, body)
  // After a change, wait for the affected data on screen to reload.
  if (method !== 'GET') await invalidateAfter(path)
  return data
}

async function request<T>(path: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => { throw new Error('Cannot reach the server. Check that the backend is running.') })
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || data.message || `Request failed (${res.status}).`)
  return data as T
}

/** Loads data for a page from the shared cache. */
export function useApi<T>(path: string, options: { refetchInterval?: (data: T | undefined) => number | false } = {}) {
  const poll = options.refetchInterval
  const { data, error, refetch } = useQuery({ ...apiQuery<T>(path), refetchInterval: poll ? (q) => poll(q.state.data as T | undefined) : undefined })
  return { data, error: error?.message, loading: !data && !error, reload: () => void refetch() }
}
