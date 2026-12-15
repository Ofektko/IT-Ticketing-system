import type { Metadata } from "next";
import "./globals.css";
import { ORG } from "@/lib/org";

export const metadata: Metadata = {
  title: ORG.title,
  description: ORG.subtitle,
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="he" dir="rtl" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
