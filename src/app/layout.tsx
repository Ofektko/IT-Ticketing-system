import type { Metadata } from "next";
import { Rubik } from "next/font/google";
import "./globals.css";
import { ORG } from "@/lib/org";

const rubik = Rubik({ subsets: ["hebrew", "latin"], variable: "--font-rubik", display: "swap" });

export const metadata: Metadata = {
  title: ORG.title,
  description: ORG.subtitle,
  robots: { index: false, follow: false },
};

// Runs before the page paints, so a saved dark choice never flashes white first.
const themeScript = `try{if(localStorage.getItem("theme")==="dark")document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="he" dir="rtl" className={`h-full antialiased ${rubik.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
