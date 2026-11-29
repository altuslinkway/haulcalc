// Facts about the public site that pages share. Set through environment
// variables so the owner can change them in the host's settings, no code edit.

/** Where people can reach the owner. Shown on the privacy and terms pages and as "Send feedback". */
export const CONTACT_EMAIL = (process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "").trim();

/** The site's public address, for share links and the sitemap. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")
).replace(/\/$/, "");

export const SITE_NAME = "HaulCalc";
export const SITE_TAGLINE = "Price junk removal jobs from the photos customers text you.";
