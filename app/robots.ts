import type { MetadataRoute } from "next";

const siteUrl = "https://kyrqenpro.vercel.app";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Keep operational and API surfaces out of search crawls.
      // /login and /signup remain crawlable so their noindex metadata can be read.
      disallow: ["/api", "/auth", "/dashboard", "/portal", "/workspace"]
    },
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl
  };
}
