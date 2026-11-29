import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/quote", "/privacy", "/terms"].map((path) => ({ url: `${SITE_URL}${path}` }));
}
