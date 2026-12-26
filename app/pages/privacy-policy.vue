<script setup lang="ts">
import { publicPath } from '~/config/pages'
import { owner } from '~/config/owner'
import { readOptOut, readPrivacySignals, writeOptOut } from '~/lib/analytics'

usePageSeo('/privacy-policy')

const contents = [
  { id: 'introduction', label: 'Introduction' },
  { id: 'operator', label: 'Who operates PixPrepKit' },
  { id: 'processing', label: 'How images and documents are processed' },
  { id: 'information', label: 'Information we process' },
  { id: 'use', label: 'How information is used' },
  { id: 'storage', label: 'Cookies and local storage' },
  { id: 'analytics', label: 'Analytics and your choices' },
  { id: 'providers', label: 'Service providers' },
  { id: 'retention', label: 'How long information is kept' },
  { id: 'email', label: 'Email communication' },
  { id: 'security', label: 'Security' },
  { id: 'international', label: 'International processing' },
  { id: 'rights', label: 'Your privacy rights' },
  { id: 'children', label: 'Children’s privacy' },
  { id: 'advertising', label: 'Advertising' },
  { id: 'changes', label: 'Changes and contact' },
]

const optedOut = ref(false)
const dnt = ref(false)
const gpc = ref(false)
const ready = ref(false)

const signalBlocks = computed(() => dnt.value || gpc.value)
const preferenceLabel = computed(() => (optedOut.value ? 'Analytics is off on this browser' : 'Analytics is allowed on this browser'))
const statusDetail = computed(() => {
  if (signalBlocks.value) {
    const signals = [dnt.value ? 'Do Not Track' : '', gpc.value ? 'Global Privacy Control' : ''].filter(Boolean)
    return 'Analytics collection is blocked because this browser is sending ' + signals.join(' and ') + '. Turning the preference on cannot override that signal.'
  }
  if (optedOut.value) return 'The analytics script is not loaded, and no further analytics events are sent from this browser.'
  return 'If analytics is available for this visit, limited usage information may be collected as described in this section.'
})

onMounted(() => {
  optedOut.value = readOptOut()
  const signals = readPrivacySignals()
  dnt.value = signals.dnt
  gpc.value = signals.gpc
  ready.value = true
})

function setAnalytics(off: boolean) {
  optedOut.value = off
  writeOptOut(off)
  location.reload()
}
</script>
<template>
  <LegalDoc title="Privacy Policy" :updated="owner.policyUpdated" :contents="contents">
    <template #lead>
      <aside class="privacy-summary" aria-labelledby="privacy-summary-title">
        <SiteIcon name="shield" />
        <div>
          <h2 id="privacy-summary-title">Your images stay on your device</h2>
          <p>PixPrepKit processes your images directly in your browser. We do not upload, store or have access to the images, signatures, logos or documents you process using our tools.</p>
          <p>You can use PixPrepKit without creating an account or providing personal information. We collect limited website usage information to understand how our tools are used and improve your experience.</p>
        </div>
      </aside>
    </template>

    <h2 id="introduction">1. Introduction</h2>
    <p>This Privacy Policy explains how PixPrepKit handles information when you visit <a :href="owner.siteUrl + '/'">pixprepkit.com</a> or use the image tools. It covers the public website, browser-based processing, local preferences, analytics, and messages you choose to send us.</p>
    <p>Please also read the <NuxtLink :to="publicPath('/terms-of-use')">Terms of Use</NuxtLink>.</p>

    <h2 id="operator">2. Who operates PixPrepKit</h2>
    <p>PixPrepKit is independently operated by {{ owner.name }} in {{ owner.location }}.</p>
    <p>If you have a privacy question or request, contact <a :href="'mailto:' + owner.email">{{ owner.email }}</a>.</p>

    <h2 id="processing">3. How images and documents are processed</h2>
    <p>When you open a tool, your browser reads the files you choose and carries out the edit on your device. PixPrepKit does not upload those files to its own servers, and it does not keep a server-side library of your images or documents.</p>
    <p>This local processing includes:</p>
    <ul>
      <li>images you select, drag onto the page or paste from the clipboard</li>
      <li>signatures you draw, upload or type</li>
      <li>logos, watermark text and other editing choices</li>
      <li>background-removal masks and brush corrections</li>
      <li>PDF files created from your images</li>
    </ul>
    <p>Your original files on your device are not modified. Processed copies are downloaded only when you choose to save them. Temporary editing data, such as previews and in-memory copies, is used while a tool is open. If you leave the page, start over or refresh, unsaved work may be lost. PixPrepKit cannot recover files it never receives.</p>
    <p>Automatic background removal uses an AI model that runs in your browser. When you first use it, your browser downloads the model and the runtime files it needs from this website. Your image is not uploaded to PixPrepKit or to an external AI service.</p>
    <p>Image processing does not require an account. PixPrepKit does not use the images you process to train artificial-intelligence models.</p>
    <p>Opening the website still involves ordinary network requests so that pages, fonts, icons, sample images and tool files can be delivered. Those requests are separate from the contents of the files you edit.</p>
    <p>When a tool re-encodes an image, camera details and other metadata such as EXIF information may be altered or removed. In some cases, such as keeping an original file that already meets a chosen setting, metadata may remain. Keep your originals if that information matters to you. We do not promise that every export is free of metadata.</p>

    <h2 id="information">4. Information we process</h2>
    <p>The information involved in using PixPrepKit falls into a few distinct groups.</p>
    <h3>Content processed on your device</h3>
    <p>Images, PDF output, filenames, signatures, logos, watermark text, clipboard files, mask data and similar editing content stay in your browser while you use a tool. PixPrepKit does not receive this content through the tools.</p>
    <h3>Technical information processed by infrastructure providers</h3>
    <p>Like most websites, PixPrepKit is delivered through hosting and security providers. When you load a page, those providers may process technical request information such as your IP address, browser type, requested page, date and time, and similar network details needed to deliver the site and protect it from abuse.</p>
    <h3>Website analytics</h3>
    <p>If analytics is allowed for your visit, Umami Cloud may process limited usage information described in section 7. Analytics records are separate from the files you edit.</p>
    <h3>Information you send by email</h3>
    <p>If you contact us, we receive the information you choose to include in that message. See section 10.</p>
    <h3>Preferences stored in your browser</h3>
    <p>Your browser may store a small number of display and analytics preferences. These preferences do not contain image contents. See section 6.</p>

    <h2 id="use">5. How information is used</h2>
    <p>Where the information described above is processed, it is used to:</p>
    <ul>
      <li>deliver the website and its tools</li>
      <li>maintain security and help prevent abuse</li>
      <li>remember display preferences you choose</li>
      <li>understand how the website and tools are used</li>
      <li>improve the tools and the experience of using them</li>
      <li>respond to enquiries</li>
      <li>meet applicable legal obligations</li>
    </ul>
    <p>PixPrepKit does not sell personal information. Technical request data may be processed by the infrastructure and analytics providers named in this policy because those services are used to operate the website.</p>

    <h2 id="storage">6. Cookies and local storage</h2>
    <p>PixPrepKit stores a few preferences in your browser’s local storage. Local storage is a small amount of information kept by your browser for this website. It is not used to store your images.</p>
    <div class="legal-table-wrap">
      <table class="legal-table">
        <caption>Preferences stored in this browser</caption>
        <thead>
          <tr>
            <th scope="col">Storage key</th>
            <th scope="col">Purpose</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><code>pix-theme</code></td>
            <td>Selected appearance, such as light or dark mode</td>
          </tr>
          <tr>
            <td><code>pix-view</code></td>
            <td>Preferred homepage layout</td>
          </tr>
          <tr>
            <td><code>pix-analytics</code></td>
            <td>Analytics preference for this browser</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p>These values generally remain until you clear site data for pixprepkit.com, or until you allow analytics again, which removes the stored opt-out. Clearing site data may reset your appearance, layout and analytics choices. The tools still work if storage is unavailable, although preferences may not be remembered.</p>
    <p>Umami’s standard analytics tracker does not rely on traditional tracking cookies. PixPrepKit itself does not set advertising cookies. Cloudflare may set cookies needed for security or abuse prevention, depending on the request.</p>
    <p>Your browser may also cache website files, including the AI model and runtime used for automatic background removal, so they do not have to be downloaded each time. These files do not contain your images. You can remove them by clearing cached files in your browser settings.</p>
    <p>You can clear cookies and local storage in your browser settings. PixPrepKit has no accounts, so this mainly resets the preferences listed above.</p>

    <h2 id="analytics">7. Analytics and your choices</h2>
    <p>PixPrepKit uses Umami Cloud to understand how the website is used, which tools are helpful, and where the experience can be improved. Analytics is used for aggregated website statistics. It is not used to inspect the images you edit.</p>
    <p>When analytics is collected, the information may include:</p>
    <ul>
      <li>page visits</li>
      <li>referring websites, reduced to the referring site rather than a full search or page address</li>
      <li>browser type, operating system, language and screen size</li>
      <li>device type</li>
      <li>approximate location derived from network information</li>
      <li>whether a tool operation started, how it finished, and whether a download was requested</li>
    </ul>
    <p>Analytics events from the tools are limited to the tool used and a simple outcome or download format. They do not include image contents, filenames, EXIF or other metadata, exact dimensions, file sizes, signature drawings, watermark text, clipboard contents, mask data or the values you type into a tool.</p>
    <p>Umami may temporarily process IP addresses to deliver analytics requests, calculate a visitor identifier and derive approximate location. Standard analytics records are not the same as operational or security logs, which may also contain network information.</p>
    <p>Under the current Umami Hobby subscription, analytics records are retained for six months. That period applies to Umami analytics records. It does not describe how long Cloudflare, GitHub or other providers keep their own operational logs.</p>
    <p>You can read the <a href="https://umami.is/privacy" rel="noopener noreferrer">Umami privacy notice</a> for more information about that service.</p>

    <div class="analytics-pref" aria-labelledby="analytics-pref-title">
      <h3 id="analytics-pref-title">Your analytics preference</h3>
      <p v-if="ready" class="analytics-status" role="status">{{ preferenceLabel }}. {{ statusDetail }}</p>
      <p v-else class="analytics-status" role="status">Checking the analytics preference stored in this browser.</p>
      <div class="analytics-actions" role="group" aria-label="Analytics preference">
        <button type="button" class="secondary" :aria-pressed="!optedOut && !signalBlocks" :disabled="!ready" @click="setAnalytics(false)">Allow analytics</button>
        <button type="button" class="secondary" :aria-pressed="optedOut" :disabled="!ready" @click="setAnalytics(true)">Turn analytics off</button>
      </div>
      <p>This choice applies to the current browser only. Turning analytics off does not delete events that were already collected. Image tools continue to work if analytics is disabled or blocked. Do Not Track or Global Privacy Control also keep the tracker from loading.</p>
    </div>

    <h2 id="providers">8. Service providers</h2>
    <p>PixPrepKit uses the following providers to host, deliver and measure the website. Using these providers does not mean your images are sent to them for editing. Image processing remains in your browser.</p>
    <div class="legal-table-wrap">
      <table class="legal-table">
        <caption>Providers used to operate PixPrepKit</caption>
        <thead>
          <tr>
            <th scope="col">Provider</th>
            <th scope="col">Purpose</th>
            <th scope="col">Privacy notice</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>GitHub Pages</td>
            <td>Static website hosting</td>
            <td><a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement" rel="noopener noreferrer">GitHub privacy statement</a></td>
          </tr>
          <tr>
            <td>Cloudflare</td>
            <td>Content delivery, reverse proxy, performance and security</td>
            <td><a href="https://www.cloudflare.com/privacypolicy/" rel="noopener noreferrer">Cloudflare privacy policy</a></td>
          </tr>
          <tr>
            <td>Umami Cloud</td>
            <td>Website usage analytics</td>
            <td><a href="https://umami.is/privacy" rel="noopener noreferrer">Umami privacy notice</a></td>
          </tr>
        </tbody>
      </table>
    </div>
    <p>Because Cloudflare sits in front of the website, it is typically the first service to receive page requests from visitors. GitHub Pages hosts the static files. Depending on the configuration, GitHub may see technical request information associated with delivery from Cloudflare rather than a direct visit from your device. Umami receives analytics requests from your browser when collection is allowed.</p>
    <p>Each provider processes information under its own terms and privacy notice.</p>

    <h2 id="retention">9. How long information is kept</h2>
    <div class="legal-table-wrap">
      <table class="legal-table">
        <caption>Retention of information connected with PixPrepKit</caption>
        <thead>
          <tr>
            <th scope="col">Information</th>
            <th scope="col">How long it is kept</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Images and documents processed in a tool</td>
            <td>Not received or stored by PixPrepKit. Copies exist only in your browser while you use the tool, unless you download them.</td>
          </tr>
          <tr>
            <td>Temporary editing information</td>
            <td>Kept in the current browser session and cleared when you leave, reset or refresh the tool.</td>
          </tr>
          <tr>
            <td>Downloaded files</td>
            <td>Remain on your device until you delete them.</td>
          </tr>
          <tr>
            <td>Browser preferences</td>
            <td>Remain until you change them or clear site data for this website.</td>
          </tr>
          <tr>
            <td>Umami analytics records</td>
            <td>Six months under the current Hobby subscription.</td>
          </tr>
          <tr>
            <td>Infrastructure and security logs</td>
            <td>Kept by Cloudflare, GitHub and similar providers according to their own practices. PixPrepKit does not set those periods.</td>
          </tr>
          <tr>
            <td>Email correspondence</td>
            <td>Kept for as long as needed to respond to your enquiry and manage related follow-up, unless a longer period is required by law.</td>
          </tr>
        </tbody>
      </table>
    </div>

    <h2 id="email">10. Email communication</h2>
    <p>If you email PixPrepKit, you may provide your name, email address, the contents of your message and any attachments you choose to send. We use that information to reply and, where relevant, to understand a problem you have reported.</p>
    <p>Please do not send sensitive images, identity documents, signatures, passwords or confidential files when asking for support. Describe the issue instead, and use sample or non-sensitive files if an example is essential.</p>
    <p>Files you attach to an email are different from files you process with the browser tools. Email attachments are received because you chose to send them.</p>

    <h2 id="security">11. Security</h2>
    <p>PixPrepKit is designed so that image editing happens on your device rather than on an image-processing server. The public website is served over HTTPS.</p>
    <p>No internet-based service or storage method can guarantee absolute security. You should keep your own copies of important files and take care when using a shared or public device.</p>

    <h2 id="international">12. International processing</h2>
    <p>The infrastructure and analytics providers named in this policy may process technical information in countries other than your own. PixPrepKit does not promise that this information will remain in a particular country or region.</p>

    <h2 id="rights">13. Your privacy rights</h2>
    <p>Depending on applicable law, you may have rights in relation to personal information, including the right to:</p>
    <ul>
      <li>ask for access to personal information</li>
      <li>ask for correction</li>
      <li>ask for deletion</li>
      <li>ask for restriction of processing, or object to processing</li>
      <li>withdraw consent where processing is based on consent</li>
      <li>raise a privacy complaint</li>
      <li>contact a supervisory authority where that right applies</li>
    </ul>
    <p>To make a request, email <a :href="'mailto:' + owner.email">{{ owner.email }}</a>. Please describe the request clearly. We may need to confirm that the request relates to you before acting on it.</p>
    <p>There are practical limits. PixPrepKit cannot recover images processed only on your device, because those files are not received. Analytics records are aggregated usage statistics and may not identify a particular person. Infrastructure providers keep their own logs under their own processes.</p>

    <h2 id="children">14. Children’s privacy</h2>
    <p>PixPrepKit is a general-purpose image utility. It is not specifically directed at children. If you are a parent or guardian and have a concern about a child’s use of the website or a message sent to us, contact <a :href="'mailto:' + owner.email">{{ owner.email }}</a>.</p>

    <h2 id="advertising">15. Advertising</h2>
    <p>PixPrepKit does not currently display advertisements or use advertising trackers.</p>

    <h2 id="changes">16. Changes and contact</h2>
    <p>This policy may be updated when the website, providers or data practices change. The date at the top of this page shows the latest revision.</p>
    <p>{{ owner.name }}<br>{{ owner.location }}<br><a :href="'mailto:' + owner.email">{{ owner.email }}</a></p>
    <p><NuxtLink :to="publicPath('/terms-of-use')">Terms of Use</NuxtLink></p>
  </LegalDoc>
</template>
