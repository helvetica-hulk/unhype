# Account setup checklist (Ujjwal)

Do these in order. Each step takes minutes, apart from Meta's reviews, which can take days to weeks, so start them first. Use one shared email you control, such as founders@yourdomain, turn on 2-factor authentication everywhere, and keep passwords in a password manager. **Never paste passwords or secret keys into chat.** When a step gives you a key, you'll add it as a GitHub or Supabase secret, and I'll walk you through that.

## This week (blocking)

1. **GitHub repo:** create an empty private repo called `unhype` at https://github.com/new. Don't add a README. Tell me when it's done and I'll push the code.
2. **Meta (start now, because reviews are slow)**
   - Make a Facebook Page and an Instagram **professional (creator or business) account** for @unhype, and link them.
   - Create a developer account at https://developers.facebook.com and a new app (type "Business").
   - Start **Business Verification** in Meta Business Settings. You'll need company or GST documents. A sole proprietor's documents can work for now.
   - Add the "Instagram" product. App review will be needed for `instagram_business_basic`, `instagram_business_manage_messages` and Business Discovery. I'll draft the review text and screencast script.
3. **Google Cloud**
   - Create a project called `unhype` at https://console.cloud.google.com and add billing.
   - **Straight away, set a budget of ₹500 a month with alerts at 50%, 90% and 100%.**
   - Turn on these APIs: YouTube Data API v3, Places API (New). Create API keys and restrict each key to its one API.
   - Set up the OAuth consent screen for Google sign-in.
4. **Supabase:** create a free organisation and a project called `unhype-dev` in the **Mumbai (ap-south-1)** region.
5. **Google Play Console:** register as a developer ($25 one-time) at https://play.google.com/console. Identity checks can take a few days.

## Before beta (late January)

6. **Domain**, for example unhype.app or unhype.in, plus a simple landing page with the privacy policy and grievance contact.
7. **PostHog** (free) and **Sentry** (free developer plan) accounts.
8. **Expo account** at https://expo.dev for test builds.
9. **Lawyer:** book a short review of the terms, privacy policy and content policy drafts.
10. **Company:** register a Pvt Ltd (or LLP) before the public launch, and move accounts into it.

## Later

11. Apple Developer Program ($99 a year), once Android has traction.
12. WhatsApp Business number, only if we add a bot (it's paid per message).
