// Google Analytics 4. Nothing loads unless an ID is configured AND the user agrees.
const ID = import.meta.env.VITE_GA_ID as string | undefined
const KEY = 'preptrack-analytics-consent'
declare global { interface Window { dataLayer?: unknown[] } }

export const gaConfigured = Boolean(ID)
export const getConsent = () => { try { return localStorage.getItem(KEY) } catch { return null } }

function gtag(..._args: unknown[]) {
  // gtag.js expects the arguments object itself, not an array.
  // eslint-disable-next-line prefer-rest-params
  window.dataLayer!.push(arguments)
}
let loaded = false
function load() {
  if (loaded || !ID) return
  loaded = true
  window.dataLayer = window.dataLayer || []
  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ID)}`
  document.head.appendChild(script)
  gtag('js', new Date())
  gtag('config', ID, { send_page_view: false })
}
export function setConsent(yes: boolean) {
  try { localStorage.setItem(KEY, yes ? 'yes' : 'no') } catch { /* storage blocked */ }
}
/** Event names only. Never send names, emails, usernames or question titles. */
export function track(event: string) {
  if (!ID || getConsent() !== 'yes') return
  load()
  gtag('event', event)
}
