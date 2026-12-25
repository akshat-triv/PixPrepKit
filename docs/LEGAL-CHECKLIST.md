# Phase 2 content review

Treat app/pages/privacy-policy.vue and app/pages/terms-of-use.vue as editable starting drafts. Keep them readable without JavaScript. Revisit the policies after Phase 4 and before enabling analytics or advertising.

| Evidence to gather | What the text must explain |
|---|---|
| Editor network and storage tests | Client-side editing, temporary file references, reset behavior, original metadata and downloads. Distinguish an unchanged original from a newly encoded file. |
| Hosting settings supplied by the owner | Operator, public contact, access logs, service providers, retention, security limitations and requests or rights actually available. Leave unknown facts as owner actions. |
| Storage inventory | pix-view and pix-theme, any new analytics preference, how to reset it, no user media or signature persisted. |
| Actual Umami configuration and mock events | State clearly when off. When enabled describe purposes, provider, coarse data, opt-out, consent where applicable, provider notice and verified retention. Follow analytics-spec.md. |
| Visual overlays and signing | User authority, rights to logo and signature, no impersonation, image overlay only, no verification of identity or consent. Include the note specified in TOOL-SPECS section 7B near the editor controls. |
| File transformations | Quality and color changes, transparency loss, failed target sizes, memory ceilings, manual background removal limitations and independent review of exports. |

Keep ad scripts off and avoid promising there will never be ads. Add an owner-approved effective date, working public email, contact path, cross-links and accurate provider details before launch. Never guess jurisdiction or make blanket compliance claims. Owner review remains open. If a real value is missing, keep the preview usable and fail the release guard.
