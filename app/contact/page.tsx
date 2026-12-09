import React from "react";
import type { Metadata } from "next";
import { ConversationalEnquiryForm } from "@/components/contact/ConversationalEnquiryForm";
import { JsonLd } from "@/components/seo/JsonLd";
import { DEFAULT_OG_IMAGE_PATH, getSiteUrl } from "@/lib/site";
import { buildBreadcrumbSchema } from "@/lib/seo/structuredData";

export const metadata: Metadata = {
  title: "START A PROJECT — Let's Work Together",
  description:
    "Tell us what you're looking to build, improve, or manage. We'll review your inquiry and get back to you directly.",
  alternates: {
    canonical: "/contact",
  },
  openGraph: {
    title: "START A PROJECT — Let's Work Together | ÖTZI",
    description:
      "Tell us what you're looking to build, improve, or manage. We'll review your inquiry and get back to you directly.",
    url: "/contact",
    images: [{ url: DEFAULT_OG_IMAGE_PATH, alt: "Contact ÖTZI" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "START A PROJECT — Let's Work Together | ÖTZI",
    description:
      "Tell us what you're looking to build, improve, or manage. We'll review your inquiry and get back to you directly.",
    images: [DEFAULT_OG_IMAGE_PATH],
  },
};

export default function ContactPage() {
  return (
    <div className="flex flex-col w-full bg-black min-h-screen">
      <JsonLd
        data={buildBreadcrumbSchema(getSiteUrl(), [
          { name: "Home", path: "/" },
          { name: "Contact", path: "/contact" },
        ])}
      />
      {/* ====================================================================
          1. CONTACT HERO
          ==================================================================== */}
      <section
        className="w-full bg-black border-b border-[#262626] pt-16 md:pt-24 lg:pt-28 pb-14 md:pb-20"
        aria-labelledby="contact-heading"
      >
        <div className="max-w-[1680px] mx-auto px-4 md:px-6 lg:px-10">
          <div className="flex flex-col gap-6 md:gap-8">
            <div className="flex items-center gap-2 font-label-mono text-label-mono uppercase tracking-widest text-primary-text font-bold">
              <span className="w-2 h-2 bg-primary inline-block" aria-hidden="true" />
              <span>START A PROJECT</span>
            </div>

            <h1
              id="contact-heading"
              className="font-display-xl text-display-xl uppercase tracking-tighter text-white m-0 max-w-6xl leading-none select-none"
            >
              LET&apos;S WORK TOGETHER.
            </h1>

            <p className="font-body-lg text-body-lg text-paper-dim leading-relaxed max-w-2xl m-0 border-t border-[#262626] pt-6">
              Tell us what you&apos;re looking to build, improve, or manage. We&apos;ll review your inquiry and get back to you directly.
            </p>
          </div>
        </div>
      </section>

      {/* ====================================================================
          2. SPLIT INQUIRY SECTION: STUDIO INFO & ACCESSIBLE FORM
          ==================================================================== */}
      <section className="w-full bg-black border-b border-[#262626] py-16 md:py-24" aria-label="Contact Interface">
        <div className="max-w-[1680px] mx-auto px-4 md:px-6 lg:px-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
            {/* Left Column: Direct Inquiries & Channels */}
            <div className="lg:col-span-5 space-y-10">
              <div className="space-y-3">
                <span className="font-label-mono text-label-mono uppercase tracking-widest text-paper-dim font-bold block">
                  EMAIL
                </span>
                <a
                  href="mailto:otzimagency@gmail.com"
                  className="font-headline-md text-headline-md uppercase text-white hover:text-primary transition-colors font-bold tracking-tight inline-block"
                >
                  OTZIMAGENCY@GMAIL.COM
                </a>
                <p className="font-body-sm text-body-sm text-paper-dim leading-relaxed m-0 pt-2">
                  For direct inquiries, you can also reach us by email.
                </p>
              </div>

              {/* Direct Channels */}
              <div className="border border-[#262626] p-6 bg-surface-container-low space-y-4">
                <span className="font-label-mono text-label-mono uppercase tracking-widest text-primary-text font-bold block">
                  FOLLOW ÖTZI
                </span>
                <div className="space-y-3 font-label-action text-label-action uppercase text-sm">
                  <a
                    href="https://www.instagram.com/otzi.marketing/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between text-white hover:text-primary transition-colors border-b border-[#262626] pb-2 min-h-[44px]"
                  >
                    <span>INSTAGRAM</span>
                    <span aria-hidden="true">→</span>
                  </a>
                  <a
                    href="https://x.com/otzimagency"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between text-white hover:text-primary transition-colors min-h-[44px]"
                  >
                    <span>X</span>
                    <span aria-hidden="true">→</span>
                  </a>
                </div>
              </div>
            </div>

            {/* Right Column: Accessible Inquiry Form */}
            <div className="lg:col-span-7">
              <ConversationalEnquiryForm variant="page" sourcePath="/contact" />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
