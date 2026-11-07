import type { MetadataRoute } from "next";

const SITE = process.env.SITE_URL ?? "http://localhost";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE}/`, changeFrequency: "monthly", priority: 1 },
    { url: `${SITE}/benchmarks`, changeFrequency: "weekly", priority: 0.8 },
  ];
}
