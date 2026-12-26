<script setup lang="ts">
import { publicPath } from '~/config/pages'
import { owner } from '~/config/owner'

usePageSeo('/terms-of-use')

const contents = [
  { id: 'acceptance', label: 'Acceptance of these terms' },
  { id: 'about', label: 'About PixPrepKit' },
  { id: 'permitted', label: 'Permitted use' },
  { id: 'content', label: 'Your content and ownership' },
  { id: 'ip', label: 'PixPrepKit intellectual property' },
  { id: 'prohibited', label: 'Prohibited activities' },
  { id: 'signatures', label: 'Signatures and watermarks' },
  { id: 'limitations', label: 'File processing and output limitations' },
  { id: 'official', label: 'Official documents and submissions' },
  { id: 'third-party', label: 'Third-party software and services' },
  { id: 'availability', label: 'Availability and changes to the service' },
  { id: 'disclaimer', label: 'Disclaimer of warranties' },
  { id: 'liability', label: 'Limitation of liability' },
  { id: 'privacy', label: 'Privacy' },
  { id: 'law', label: 'Governing law' },
  { id: 'changes', label: 'Changes and contact' },
]
</script>
<template>
  <LegalDoc title="Terms of Use" :updated="owner.policyUpdated" :contents="contents">
    <template #lead>
      <p>These terms apply to your use of <a :href="owner.siteUrl + '/'">pixprepkit.com</a>. Please read them before using the website. If you do not agree, please do not use PixPrepKit.</p>
    </template>

    <h2 id="acceptance">1. Acceptance of these terms</h2>
    <p>PixPrepKit is independently operated by {{ owner.name }} in {{ owner.location }}. By using the website, you agree to these Terms of Use. If you do not agree with them, you should stop using the site.</p>
    <p>These terms are intended to set out a clear, practical basis for using the tools. They do not limit any rights that cannot be limited under applicable law.</p>

    <h2 id="about">2. About PixPrepKit</h2>
    <p>PixPrepKit is a collection of browser-based image editing, optimisation and document-preparation utilities. The tools currently available are free to use and do not require an account.</p>
    <p>Processing takes place in your browser. You choose the files, review the result and decide whether to download it. The <NuxtLink :to="publicPath('/privacy-policy')">Privacy Policy</NuxtLink> explains how the website handles information.</p>

    <h2 id="permitted">3. Permitted use</h2>
    <p>You may use PixPrepKit for personal or commercial purposes, provided you have the rights and permissions needed for the original content. Examples include personal projects, websites, social media, marketing materials, business documents, professional design work, freelance projects and educational projects.</p>
    <p>PixPrepKit does not require attribution when you use files that you have processed from your own content, subject to any independently applicable third-party rights or licences.</p>
    <p>Permission to use your processed files is not permission to copy the PixPrepKit name, logo, website design, sample artwork or software, except as allowed by applicable law or a relevant third-party licence.</p>

    <h2 id="content">4. Your content and ownership</h2>
    <p>You keep whatever rights you already have in your original images, logos, signatures and other content. Using a tool does not transfer ownership of that content, or of the files you export, to PixPrepKit.</p>
    <p>You are responsible for ensuring that you may use, edit and share the content you process. Processing a file does not give you rights that you did not already have.</p>
    <p>Please keep backups of important original files. Unsaved work in a tool may be lost if you leave the page, start over or refresh.</p>

    <h2 id="ip">5. PixPrepKit intellectual property</h2>
    <p>The PixPrepKit name, logo, original website design, written content, original illustrations and original software are owned by the operator or used with permission. All rights in those materials are reserved, except where applicable law allows otherwise.</p>
    <p>This website also uses third-party software and fonts. Those materials remain subject to their own licences. PixPrepKit does not claim ownership of Nuxt, Vue, pdf-lib, ONNX Runtime, the U²-NetP model, the DM Sans typeface, or other third-party components.</p>
    <p>The DM Sans fonts are used under the SIL Open Font License. A copy of that licence is published with the site files at <a href="/assets/OFL.txt">/assets/OFL.txt</a>.</p>

    <h2 id="prohibited">6. Prohibited activities</h2>
    <p>You must not use PixPrepKit to:</p>
    <ul>
      <li>carry out unlawful activity</li>
      <li>infringe copyright, trade marks or privacy rights</li>
      <li>forge a signature, impersonate another person or fabricate authorisation</li>
      <li>create fraudulent or deceptive documents</li>
      <li>remove a watermark or other ownership information without authorisation</li>
      <li>attempt unauthorised access to the website or related systems</li>
      <li>interfere with the availability of the website, abuse its infrastructure or intentionally disrupt the service</li>
    </ul>
    <p>You remain responsible for the files you choose and for the copies you share.</p>

    <h2 id="signatures">7. Signatures and watermarks</h2>
    <p>The signing and watermarking tool places a visual overlay on an image. PixPrepKit does not authenticate identities, verify consent, issue digital certificates, provide cryptographic digital signatures or certify documents. It does not guarantee that a visual signature will meet a particular legal, professional or institutional requirement.</p>
    <p>Use a signature or watermark only on content you are authorised to mark. You are responsible for deciding whether the result is suitable for your intended use. Whether a visual signature is legally effective depends on the circumstances and the applicable rules, which PixPrepKit cannot determine for you.</p>

    <h2 id="limitations">8. File processing and output limitations</h2>
    <p>Image tools can change a file in ways that matter for later use. Please review every export before you rely on it, and keep your original files.</p>
    <ul>
      <li>Compression can reduce quality. A target file size is a maximum to aim for and may not be met.</li>
      <li>Conversion, resizing, cropping and combining can change colour, sharpness, dimensions or transparency. JPEG export does not keep transparency unless a background fill is applied.</li>
      <li>Re-encoding may alter or remove metadata. In some cases an original file may be kept and metadata may remain.</li>
      <li>Background removal uses AI-powered image segmentation in Auto mode and colour matching in Manual mode. Colour matching works best on a reasonably even background.</li>
      <li>AI-generated masks may occasionally remove parts of the intended foreground or keep unwanted parts of the background. Results depend on image quality, how complex the subject is, and your browser and device.</li>
      <li>Automatic background removal needs a compatible browser and enough device memory and processing power. AI model and runtime files may need to be downloaded before processing can start.</li>
      <li>PDF export places images onto pages. It is not a full document editor and does not preserve the original image files as separate attachments.</li>
      <li>Results depend on your browser, device memory and available processing power. Large files or batches may fail or be rejected.</li>
      <li>Processing can fail unexpectedly. Unsaved editing work may be lost if you leave or refresh a tool.</li>
    </ul>
    <p>Supported input is limited to still JPG, PNG and WebP images within the size limits shown in the tools. Animated images and other formats are not supported.</p>

    <h2 id="official">9. Official documents and submissions</h2>
    <p>PixPrepKit cannot guarantee that a processed file will be accepted by a third party. This includes passport or visa applications, government portals, examination forms, educational institutions, employment applications, banking or financial documentation, and other official submissions.</p>
    <p>You are responsible for checking the applicable requirements, including dimensions, file format, file size, image quality and document authenticity, before you submit a file.</p>
    <p>PixPrepKit is not affiliated with, or endorsed by, any government authority, examination body, educational institution, bank or other organisation unless that relationship is expressly stated.</p>

    <h2 id="third-party">10. Third-party software and services</h2>
    <p>The website relies on third-party infrastructure, software libraries and fonts. Those components remain subject to their own licence terms. Hosting, delivery and analytics providers are described in the <NuxtLink :to="publicPath('/privacy-policy')">Privacy Policy</NuxtLink>.</p>

    <h2 id="availability">11. Availability and changes to the service</h2>
    <p>PixPrepKit may add, change or remove tools, supported formats or processing limits. Features may be suspended or discontinued. Additional services or pricing may be introduced in the future. Uninterrupted access is not promised.</p>

    <h2 id="disclaimer">12. Disclaimer of warranties</h2>
    <p>The website and tools are provided on an “as is” and “as available” basis, to the extent permitted by applicable law. PixPrepKit does not promise that the service will be accurate, reliable, uninterrupted or error-free, that it will meet a particular purpose, or that every export will have a particular quality, size or appearance.</p>
    <p>Nothing in these terms excludes or limits any consumer or statutory right that cannot be excluded or limited by law.</p>

    <h2 id="liability">13. Limitation of liability</h2>
    <p>To the extent permitted by applicable law, PixPrepKit and its operator are not liable for loss arising from use of the tools, including loss of unsaved work, file corruption, unexpected image changes, reduced quality, incorrect file sizes or dimensions, rejected document submissions, browser crashes, service interruptions, or reliance on a generated result.</p>
    <p>To the extent permitted by applicable law, PixPrepKit and its operator are not liable for indirect or consequential loss.</p>
    <p>Nothing in these terms excludes or limits liability that cannot be excluded or limited under applicable law, including liability for fraud or for death or personal injury caused by negligence where such a limitation is not allowed.</p>

    <h2 id="privacy">14. Privacy</h2>
    <p>The <NuxtLink :to="publicPath('/privacy-policy')">Privacy Policy</NuxtLink> explains how PixPrepKit handles information, including local image processing, analytics and your choices.</p>

    <h2 id="law">15. Governing law</h2>
    <p>These terms are governed by the laws of India. This does not deprive you of any mandatory legal protections that apply to you under the laws of your place of residence.</p>

    <h2 id="changes">16. Changes and contact</h2>
    <p>These terms may be updated from time to time. The date at the top of this page shows the latest revision. Continued use of the website after an update means you should review the revised terms.</p>
    <p>{{ owner.name }}<br>{{ owner.location }}<br><a :href="'mailto:' + owner.email">{{ owner.email }}</a></p>
    <p><NuxtLink :to="publicPath('/privacy-policy')">Privacy Policy</NuxtLink></p>
  </LegalDoc>
</template>
