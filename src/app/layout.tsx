import type { Metadata } from "next";
import { Rubik } from "next/font/google";
import "./globals.css";
import { headers } from "next/headers";
import { ORG } from "@/lib/org";

const rubik = Rubik({ subsets: ["hebrew", "latin"], variable: "--font-rubik", display: "swap" });

export const metadata: Metadata = {
  title: ORG.title,
  description: ORG.subtitle,
  robots: { index: false, follow: false },
};

// Runs before the page paints, so a saved dark choice never flashes white first.
const themeScript = `try{if(localStorage.getItem("theme")==="dark")document.documentElement.classList.add("dark")}catch(e){}`;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Set by the proxy together with the Content-Security-Policy header.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="he" dir="rtl" className={`h-full antialiased ${rubik.variable}`} suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
