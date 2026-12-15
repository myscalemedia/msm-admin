import { cookies } from "next/headers";
import "./globals.css";

export const metadata = {
  title: { default: "My Scale Media · Admin", template: "%s · My Scale Media Admin" },
  description: "Private admin for My Scale Media.",
  robots: { index: false, follow: false, nocache: true },
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
};
export const viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#ebe9e4" }, { media: "(prefers-color-scheme: dark)", color: "#0b0c0c" }] };

// Theme: "light", "dark" or "system" (cookie). For "system" a tiny script picks before the first paint.
export default async function RootLayout({ children }) {
  const theme = (await cookies()).get("msm_theme")?.value || "system";
  const attr = theme === "light" || theme === "dark" ? theme : "system";
  return (
    <html lang="en" data-theme={attr} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `(function(){var d=document.documentElement;if(d.dataset.theme==="system"){d.dataset.theme=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";d.dataset.auto="1"}})()` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
