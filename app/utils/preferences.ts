export function readPref(key: string) {
  try { return localStorage.getItem('pix-' + key) } catch { return null }
}
export function writePref(key: 'view' | 'theme' | 'analytics-disabled', value: string) {
  try { localStorage.setItem('pix-' + key, value) } catch { /* The current tab still works. */ }
}
