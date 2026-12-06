import type { Metadata, Viewport } from "next";
import { Figtree, Newsreader } from "next/font/google";
import { Suspense } from "react";
import "../../m/portal.css";

// Same look as the member portal (src/app/m), which links here from "Start exercises".
const figtree = Figtree({ subsets: ["latin"], display: "swap" });
const newsreader = Newsreader({ subsets: ["latin"], display: "swap", variable: "--font-serif", weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  title: "My knee exercises",
  robots: { index: false, follow: false }, // links carry a secret token
};

export const viewport: Viewport = { themeColor: "#f5f3f4", colorScheme: "light" };

export default function SessionLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`portal ${figtree.className} ${newsreader.variable} min-h-[100dvh] flex-1 text-[18px] leading-[1.55] text-(--p-ink)`}>
      {/* The page reads the link's id and token at request time, which needs a Suspense boundary (cacheComponents). */}
      <Suspense fallback={null}>{children}</Suspense>
    </div>
  );
}
