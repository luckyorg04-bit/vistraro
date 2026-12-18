import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Vistraro | Booking & Queue Platform",
    template: "%s | Vistraro"
  },
  description: "Vistraro helps professionals manage appointments, bookings, queues and settlements while customers book services online.",
  applicationName: "Vistraro",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/vistraro-icon.svg", shortcut: "/vistraro-icon.svg", apple: "/vistraro-icon.svg" },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Vistraro" },
  formatDetection: { telephone: false }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#071018"
};

export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) {
  return <html lang="en"><body>{children}</body></html>;
}
