import { pages } from '~/config/pages'

export function usePageSeo(path: string) {
  const copy = pages[path]
  const config = useRuntimeConfig()
  const indexable = String(config.public.indexable) === 'true'
  const siteUrl = String(config.public.siteUrl || '').replace(/\/$/, '')
  if (!copy) return
  useSeoMeta({
    title: copy.title,
    description: copy.description,
    ogTitle: copy.title,
    ogDescription: copy.description,
    twitterCard: 'summary_large_image',
    robots: indexable ? 'index,follow' : 'noindex,nofollow',
    ogImage: siteUrl ? siteUrl + '/assets/og.png' : '/assets/og.png',
  })
  if (indexable && siteUrl) {
    useHead({
      link: [{ rel: 'canonical', href: siteUrl + path }],
    })
  }
}
