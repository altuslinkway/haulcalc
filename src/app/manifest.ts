import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HaulCalc",
    short_name: "HaulCalc",
    description: "Price junk removal jobs from the photos customers text you.",
    start_url: "/quote",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0e4da4",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
