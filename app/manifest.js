export default function manifest() {
  return {
    name: "My Scale Media Admin", short_name: "MSM Admin", start_url: "/", scope: "/", display: "standalone",
    background_color: "#0c0e0f", theme_color: "#0c0e0f",
    icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  };
}
