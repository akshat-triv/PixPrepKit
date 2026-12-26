import { OG_IMAGE, pageKey, pages, publicPath } from '~/config/pages'
import { tools } from '~/config/tools'

function jsonLd(path: string, title: string, description: string, siteUrl: string) {
  const key = pageKey(path)
  const url = siteUrl + publicPath(key)
  const image = siteUrl + OG_IMAGE.path
  const organization = {
    '@type': 'Organization',
    '@id': siteUrl + '/#organization',
    name: 'PixPrepKit',
    url: siteUrl + '/',
    logo: siteUrl + '/assets/icon-192.png',
  }
  if (key === '/') {
    return {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          '@id': siteUrl + '/#website',
          name: 'PixPrepKit',
          url: siteUrl + '/',
          description,
          inLanguage: 'en',
          publisher: { '@id': siteUrl + '/#organization' },
        },
        organization,
        {
          '@type': 'ItemList',
          name: 'PixPrepKit image tools',
          itemListElement: tools.map((tool, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: tool.name,
            url: siteUrl + publicPath(tool.path),
          })),
        },
      ],
    }
  }
  const tool = tools.find(item => pageKey(item.path) === key)
  if (tool) {
    return {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: pages[key]?.appName || tool.name + ' — PixPrepKit',
      url,
      description,
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'Web browser',
      browserRequirements: pages[key]?.browserRequirements || 'Requires a modern browser with JavaScript and Canvas.',
      image,
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      publisher: { '@type': 'Organization', name: 'PixPrepKit', url: siteUrl + '/' },
    }
  }
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: title,
    url,
    description,
    isPartOf: { '@type': 'WebSite', name: 'PixPrepKit', url: siteUrl + '/' },
  }
}

export function usePageSeo(path: string) {
  const key = pageKey(path)
  const copy = pages[key]
  const config = useRuntimeConfig()
  const indexable = String(config.public.indexable) === 'true'
  const siteUrl = String(config.public.siteUrl || '').replace(/\/$/, '')
  if (!copy) return
  const imageUrl = siteUrl ? siteUrl + OG_IMAGE.path : OG_IMAGE.path
  const pageUrl = siteUrl ? siteUrl + publicPath(key) : publicPath(key)
  useSeoMeta({
    title: copy.title,
    description: copy.description,
    ogTitle: copy.title,
    ogDescription: copy.description,
    ogType: 'website',
    ogSiteName: 'PixPrepKit',
    ogLocale: 'en_US',
    ogUrl: siteUrl ? pageUrl : undefined,
    ogImage: imageUrl,
    ogImageAlt: OG_IMAGE.alt,
    ogImageWidth: OG_IMAGE.width,
    ogImageHeight: OG_IMAGE.height,
    ogImageType: OG_IMAGE.type,
    twitterCard: 'summary_large_image',
    twitterTitle: copy.title,
    twitterDescription: copy.description,
    twitterImage: imageUrl,
    twitterImageAlt: OG_IMAGE.alt,
    robots: indexable ? 'index,follow' : 'noindex,nofollow',
  })
  if (indexable && siteUrl) {
    useHead({
      link: [{ rel: 'canonical', href: pageUrl }],
      script: [{ type: 'application/ld+json', innerHTML: JSON.stringify(jsonLd(key, copy.title, copy.description, siteUrl)) }],
    })
  }
}
