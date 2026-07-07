// Shared helper: dynamically inject a <script> tag once and resolve when it loads.
// The legacy app relied on public/index.html's <head> loading these CDN scripts up front;
// the new app has no such static head, so each runner loads its own script on first use.
const injected = new Map()

export function loadScript(src) {
  if (injected.has(src)) return injected.get(src)
  const p = new Promise((resolve, reject) => {
    const el = document.createElement('script')
    el.src = src
    el.onload = () => resolve()
    el.onerror = () => reject(new Error(`failed to load script: ${src}`))
    document.head.appendChild(el)
  })
  injected.set(src, p)
  return p
}
