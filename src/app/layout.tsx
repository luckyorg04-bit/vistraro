import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Vistraro | Super Admin",
  description: "Vistraro appointment platform administration"
};
export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) {
  return <html lang="en"><body>{children}</body></html>;
}