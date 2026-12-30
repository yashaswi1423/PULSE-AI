import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { Footer } from "@/components/Footer";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://pulseai-hub.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "PulseAI Hub — India-First AI & Startups Intelligence",
    template: "%s | PulseAI Hub",
  },
  description:
    "Automated real-time AI and Startup intelligence hub tracking frontier models, coding IDEs, AI design tools, Bengaluru startups, and live startup jobs—India first, global second.",
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: "PulseAI Hub",
    title: "PulseAI Hub — India-First AI, Startups & VTU Live Jobs Portal",
    description:
      "80 automated AI & startup feeds, 41 AI tools with pricing, Bengaluru startup events & grants, and 45 live official company ATS job boards (Tech & Non-Tech).",
  },
  twitter: {
    card: "summary_large_image",
    title: "PulseAI Hub — India-First AI & Startups Intelligence",
    description:
      "Real-time India-first AI models, tools directory, Bengaluru ecosystem hub, and startup jobs copilot.",
  },
  alternates: {
    types: {
      "application/rss+xml": `${SITE_URL}/api/feed.rss`,
      "application/feed+json": `${SITE_URL}/api/feed.json`,
    },
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body className="flex min-h-screen flex-col font-sans">
        <div className="flex flex-1 flex-col">{children}</div>
        <Footer />
      </body>
    </html>
  );
}
