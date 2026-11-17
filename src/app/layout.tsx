import type { Metadata } from "next";
import { getEnv } from "@/lib/env";
import "./globals.css";
export const dynamic = "force-dynamic";
export function generateMetadata(): Metadata {
  return { title: getEnv().APP_NAME, robots: { index: false, follow: false } };
}
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
