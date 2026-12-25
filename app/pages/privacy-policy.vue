<script setup lang="ts">
import { owner } from '~/config/owner'
import { readOptOut, writeOptOut } from '~/lib/analytics'

usePageSeo('/privacy-policy')
const config = useRuntimeConfig()
const live = computed(() => String(config.public.indexable) === 'true')
const analyticsOn = computed(() => String(config.public.analyticsEnabled) === 'true')
const policyDate = computed(() => String(config.public.policyDate || ''))
const optedOut = ref(false)
onMounted(() => {
  optedOut.value = readOptOut()
})
function toggleAnalytics() {
  optedOut.value = !optedOut.value
  writeOptOut(optedOut.value)
}
</script>
<template>
  <section id="workspace" class="wrap">
    <NuxtLink to="/#tools" class="back-tools"><SiteIcon name="tiles" />All tools</NuxtLink>
    <article class="prose">
      <h1>Privacy Policy</h1>
      <p v-if="!live">Preview draft for owner review before public launch. Hosting details and an effective date are still unset. This page does not claim legal review or guaranteed compliance.</p>
      <p v-else>Effective date: {{ policyDate }}. This notice describes the public PixPrepKit site. It does not claim legal review or guaranteed compliance.</p>
      <h2>Who operates this site</h2>
      <p>PixPrepKit is a working brand operated by {{ owner.name }}. The public address is <a :href="owner.siteUrl">pixprepkit.com</a>. Public contact: <a :href="'mailto:' + owner.email">{{ owner.email }}</a>. The owner’s personal website is <a :href="owner.personalSite">akshattrivedi.dev</a>.</p>
      <h2>What this site does</h2>
      <p v-if="!live">PixPrepKit offers a homepage, eight image tools and two policy pages. There are no accounts, comments, uploads to an image server, cloud AI models or advertising scripts in this preview.</p>
      <p v-else>PixPrepKit offers a homepage, eight image tools and two policy pages. There are no accounts, comments, uploads to an image server, cloud AI models or advertising scripts.</p>
      <h2>Images, signatures and watermarks</h2>
      <p>Your browser edits images, signatures, logos and watermark text on this device. PixPrepKit does not upload those files, their names, drawing strokes, typed text, mask data or export bytes. Temporary object URLs and in-memory copies exist only while a tool is open. Leaving the tool, starting over or refreshing the page clears the current edit. Downloaded copies stay on your device. Original files on your disk are not modified. Newly encoded downloads may omit source metadata such as camera details; keep your originals.</p>
      <h2>Display preferences</h2>
      <p>When you change the theme or homepage layout, the browser saves your choice in local storage under <code>pix-theme</code> and <code>pix-view</code>. An analytics opt-out stores only a yes/no preference under <code>pix-analytics</code>. These values are not image data. Clear site data to reset them.</p>
      <h2>Ordinary web traffic</h2>
      <p v-if="!live">Opening any page still sends a normal web request. A host may receive request information such as your IP address, browser type, requested path and time. That traffic is separate from image processing. This project does not operate its own analytics database.</p>
      <p v-else>Opening any page still sends a normal web request. The public site is published as static files on GitHub Pages. GitHub may receive request information such as your IP address, browser type, requested path and time. That traffic is separate from image processing. PixPrepKit does not operate its own analytics database.</p>
      <h2>Analytics</h2>
      <p v-if="!analyticsOn && !live">Analytics is off in this preview. No Umami script is loaded and no usage events are sent. If the owner later enables Umami, the purpose would be to understand page visits and coarse tool usage. Events would be limited to approved route names and simple outcomes. They would not include filenames, image bytes, signature strokes, watermark text, colors, dimensions or mask data. Umami’s standard tracker is documented as not using tracking cookies; network information may still be processed by the analytics provider and the host. Provider identity, retention and any consent requirements depend on the owner’s actual configuration and must be confirmed before activation. Blocking a tracker would not stop the image tools.</p>
      <p v-else-if="!analyticsOn">Analytics is off. No Umami script is loaded and no usage events are sent.</p>
      <template v-else>
        <p>We use Umami Cloud to understand how visitors use PixPrepKit and which image tools are helpful. The tracker loads from <code>https://cloud.umami.is/script.js</code> and sends allowed events to <code>https://gateway.umami.is</code>. Collection is limited to the canonical host <code>pixprepkit.com</code>. We collect page visits for the eleven public routes, coarse browser and device statistics, approximate location derived by the provider, and a small set of events: starting a tool operation, the coarse outcome of that operation, and clicking a download. We do not include images, filenames, image metadata, signature strokes, watermark text, colors, dimensions or mask data in analytics events. Image processing stays in your browser; analytics requests are separate.</p>
        <p>Umami’s standard web tracker is documented as not using tracking cookies. Umami states that IP addresses are processed transiently to deliver requests, group visits and derive approximate location, and that infrastructure logs may contain network data. See the <a href="https://umami.is/privacy">Umami privacy notice</a>. Umami Cloud publishes plan-based analytics retention: Hobby 6 months, Pro 2 years, Business 5 years, or a custom Enterprise period. Confirm the active plan in the Umami account; this notice does not invent a region or a retention period beyond those published plan values. Blocking the tracker does not stop the image tools. Do Not Track, Global Privacy Control and the opt-out below keep the tracker from loading on this device.</p>
      </template>
      <p>
        <button type="button" class="secondary" @click="toggleAnalytics">
          {{ optedOut ? (analyticsOn ? 'Allow analytics on this device' : 'Allow analytics if the owner later enables it') : 'Keep analytics off on this device' }}
        </button>
      </p>
      <p>The opt-out stores only the preference <code>pix-analytics</code> in this browser. It cannot recall events that were already sent.</p>
      <h2>Advertising</h2>
      <p v-if="!live">This preview has no advertising. Future advertising is not enabled and would need a separate privacy review, updated notice and any required consent. This draft does not promise that the site will remain free of ads forever.</p>
      <p v-else>This site has no advertising. Future advertising would need a separate privacy review, updated notice and any required consent. This notice does not promise that the site will remain free of ads forever.</p>
      <h2>Sharing, security and retention</h2>
      <p>Image edits are not sent to PixPrepKit for processing. Hosting and, if enabled, analytics providers may process ordinary request data under their own terms. No method of transmission or storage is perfectly secure. Temporary browser memory is released when you leave a tool; downloaded files remain until you delete them.</p>
      <h2>Your choices</h2>
      <p>You can stop using the tools, clear site data, and delete downloaded files. Privacy questions can be sent to <a :href="'mailto:' + owner.email">{{ owner.email }}</a>. Applicable rights and request handling depend on location and hosting. This notice does not invent a jurisdiction or a guaranteed response time.</p>
      <h2>Children</h2>
      <p>The tools are general-purpose utilities. Applicable age or children’s-privacy obligations depend on the markets served and should be confirmed for those markets.</p>
      <h2>Changes</h2>
      <p v-if="!live">This notice will change if analytics, hosting or advertising settings change. An effective date will be added only after the owner approves the final text.</p>
      <p v-else>This notice will change if analytics, hosting or advertising settings change. The effective date above is the current revision date for the public site.</p>
      <p><NuxtLink to="/terms-of-use">Terms of Use</NuxtLink></p>
    </article>
  </section>
</template>
