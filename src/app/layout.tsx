import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Vistraro | Global Booking & Queue Platform",
  description: "Global booking, token queue and business management platform",
  manifest: "/manifest.webmanifest"
};
export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) {
  return <html lang="en"><body>{children}</body></html>;
}