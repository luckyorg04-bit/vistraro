import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Vistraro | Healthcare Platform",
  description: "Vistraro doctor workspace, patient booking and platform administration",\n  manifest: "/manifest.webmanifest"
};
export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) {
  return <html lang="en"><body>{children}</body></html>;
}