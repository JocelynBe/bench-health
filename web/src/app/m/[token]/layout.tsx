import type { Metadata, Viewport } from "next";
import { Figtree, Newsreader } from "next/font/google";
import { Suspense } from "react";
import { Loading } from "../_components/ui";
import "../portal.css";

// Figtree: a friendly, open sans with plain numerals and generous apertures. It reads
// clearly at large sizes for older eyes without the form-filling feel of a "legibility" face.
const figtree = Figtree({ subsets: ["latin"], display: "swap" });
// Newsreader: a warm, open text serif for headings and readings. Gives the calm, personal
// voice of the reference without the thin hairlines of a fashion display serif.
const newsreader = Newsreader({ subsets: ["latin"], display: "swap", variable: "--font-serif", weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  title: "My knee exercises",
  robots: { index: false, follow: false }, // links carry a secret token
};

export const viewport: Viewport = {
  themeColor: "#f5f3f4",
  colorScheme: "light",
};

export default function MemberLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`portal ${figtree.className} ${newsreader.variable} min-h-[100dvh] flex-1 text-(--p-ink)`}>
      <main className="mx-auto flex w-full max-w-6xl flex-col px-5 pb-20 pt-5 text-[18px] leading-[1.55] sm:px-8 lg:px-12 lg:pt-12">
        {/* Pages read the token from params at request time, which needs a Suspense boundary (cacheComponents). */}
        <Suspense fallback={<Loading />}>{children}</Suspense>
      </main>
    </div>
  );
}
