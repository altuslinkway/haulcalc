import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    // The app's own screens hold nothing worth indexing; the API costs money per call.
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/jobs", "/settings", "/status"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
