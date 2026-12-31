/** The same problem pasted with a different query string, slash or page counts as a duplicate. */
export const urlKey = (raw: string) => {
  if (!raw) return null
  const url = new URL(raw)
  const host = url.hostname.toLowerCase().replace(/^(www|m\d|mirror)\./, '')
  let path = url.pathname.replace(/\/(description\/?)?$/, '')
  // Codeforces shows one problem at two addresses: /contest/4/problem/A and /problemset/problem/4/A.
  if (host === 'codeforces.com') path = path.replace(/^\/contest\/(\d+)\/problem\/([A-Za-z0-9]+)$/, '/problemset/problem/$1/$2')
  return host + path
}
