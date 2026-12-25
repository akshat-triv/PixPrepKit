// Deliberately absent from SSR state, query strings and browser storage.
let transfer: { slug: string; files: File[] } | undefined
export function stage(slug: string, files: File[]) {
  if (import.meta.client) transfer = { slug, files }
}
export function take(slug: string) {
  const files = transfer?.slug === slug ? transfer.files : []
  transfer = undefined
  return files
}
export function forget() {
  transfer = undefined
}
