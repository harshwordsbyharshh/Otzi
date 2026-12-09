import type { Metadata, Viewport } from "next";
import { Space_Grotesk, Hanken_Grotesk } from "next/font/google";
import "./globals.css";
import { Header } from "@/components/navigation/Header";
import { Footer } from "@/components/navigation/Footer";
import { FloatingEnquiryLauncher } from "@/components/contact/FloatingEnquiryLauncher";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  DEFAULT_OG_IMAGE_PATH,
  getSiteUrl,
  isPreviewDeployment,
} from "@/lib/site";
import {
  buildOrganizationSchema,
  buildWebSiteSchema,
} from "@/lib/seo/structuredData";

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
  display: "swap",
});

const hankenGrotesk = Hanken_Grotesk({
  variable: "--font-hanken-grotesk",
  subsets: ["latin"],
  display: "swap",
});

const siteUrl = getSiteUrl();
const isPreview = isPreviewDeployment();

const rootGraphSchema = {
  "@context": "https://schema.org",
  "@graph": [
    (() => {
      const org = { ...buildOrganizationSchema(siteUrl) };
      delete (org as { "@context"?: string })["@context"];
      return org;
    })(),
    (() => {
      const site = { ...buildWebSiteSchema(siteUrl) };
      delete (site as { "@context"?: string })["@context"];
      return site;
    })(),
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),

  title: {
    default: "ÖTZI — Social Media Management & Creative Production",
    template: "%s | ÖTZI",
  },

  description:
    "ÖTZI is a social media management and creative production agency. We provide strategic direction, content creation, and multi-format campaign execution for brands.",

  alternates: {
    canonical: "/",
  },

  openGraph: {
    title: "ÖTZI — Social Media Management & Creative Production",
    description:
      "ÖTZI is a social media management and creative production agency. We provide strategic direction, content creation, and multi-format campaign execution for brands.",
    siteName: "ÖTZI",
    locale: "en_US",
    type: "website",
    url: siteUrl,
    images: [
      {
        url: DEFAULT_OG_IMAGE_PATH,
        alt: "ÖTZI — Social Media Management & Creative Production",
      },
    ],
  },

  twitter: {
    card: "summary_large_image",
    title: "ÖTZI — Social Media Management & Creative Production",
    description:
      "ÖTZI is a social media management and creative production agency. We provide strategic direction, content creation, and multi-format campaign execution for brands.",
    images: [DEFAULT_OG_IMAGE_PATH],
  },

  robots: isPreview
    ? {
        index: false,
        follow: false,
      }
    : {
        index: true,
        follow: true,
        googleBot: {
          index: true,
          follow: true,
          "max-video-preview": -1,
          "max-image-preview": "large",
          "max-snippet": -1,
        },
      },

  icons: {
    icon: "/favicon.ico",
  },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${hankenGrotesk.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-black text-white selection:bg-primary selection:text-white font-body-md text-body-md overflow-x-hidden max-w-full">
        {/* JSON-LD Structured Data */}
        <JsonLd data={rootGraphSchema} />

        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[60] focus:bg-black focus:text-white focus:border focus:border-white focus:px-4 focus:py-2 focus:font-label-mono focus:text-xs focus:uppercase focus:tracking-widest"
        >
          Skip to main content
        </a>

        <Header />

        <main
          id="main-content"
          tabIndex={-1}
          className="w-full max-w-full overflow-x-hidden pt-[72px] flex-1 flex flex-col focus:outline-none"
        >
          {children}
        </main>

        <Footer />

        <FloatingEnquiryLauncher />
      </body>
    </html>
  );
}
