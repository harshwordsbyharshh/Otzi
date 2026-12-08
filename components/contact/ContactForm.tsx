"use client";

import React, { useState, useEffect, useRef } from "react";
import Script from "next/script";
import { Button } from "@/components/ui/Button";
import { submitLeadAction } from "@/app/contact/actions";
import { ALLOWED_DISCIPLINES } from "@/types/lead";

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: "dark" | "light" | "auto";
          action?: string;
          callback?: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

const TURNSTILE_SITE_KEY =
  process.env.NEXT_PUBLIC_ENABLE_TURNSTILE === "true"
    ? process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || ""
    : "";

const disciplines = [...ALLOWED_DISCIPLINES];

export function ContactForm() {
  const [submitted, setSubmitted] = useState(false);
  const [selectedDisciplines, setSelectedDisciplines] = useState<string[]>([]);
  const [fullName, setFullName] = useState("");
  const [organization, setOrganization] = useState("");
  const [email, setEmail] = useState("");
  const [details, setDetails] = useState("");
  const [website, setWebsite] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReady, setTurnstileReady] = useState(false);
  const turnstileContainerRef = useRef<HTMLDivElement>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    full_name?: string;
    email?: string;
    details?: string;
  }>({});

  const handleDisciplineToggle = (item: string) => {
    setSelectedDisciplines((prev) =>
      prev.includes(item) ? prev.filter((d) => d !== item) : [...prev, item]
    );
  };

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || submitted || !turnstileReady) return;
    const container = turnstileContainerRef.current;
    if (!container || !window.turnstile || turnstileWidgetIdRef.current) return;

    turnstileWidgetIdRef.current = window.turnstile.render(container, {
      sitekey: TURNSTILE_SITE_KEY,
      theme: "dark",
      action: "contact_submit",
      callback: (token) => setTurnstileToken(token),
      "expired-callback": () => {
        setTurnstileToken("");
        if (turnstileWidgetIdRef.current && window.turnstile) {
          window.turnstile.reset(turnstileWidgetIdRef.current);
        }
      },
      "error-callback": () => setTurnstileToken(""),
    });

    return () => {
      if (turnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.remove(turnstileWidgetIdRef.current);
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [turnstileReady, submitted]);

  const resetTurnstileWidget = () => {
    setTurnstileToken("");
    if (turnstileWidgetIdRef.current && window.turnstile) {
      window.turnstile.reset(turnstileWidgetIdRef.current);
    }
  };

  const handleReset = () => {
    setSubmitted(false);
    setSelectedDisciplines([]);
    setFullName("");
    setOrganization("");
    setEmail("");
    setDetails("");
    setWebsite("");
    resetTurnstileWidget();
    setErrorMessage(null);
    setFieldErrors({});
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;

    const nextFieldErrors: { full_name?: string; email?: string; details?: string } = {};
    if (!fullName.trim()) {
      nextFieldErrors.full_name = "Full name is required.";
    }
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextFieldErrors.email = "Please enter a valid email address.";
    }
    if (!details.trim()) {
      nextFieldErrors.details = "Please share brief project details.";
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setErrorMessage("Please complete the highlighted required fields.");
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const result = await submitLeadAction({
        full_name: fullName,
        organization: organization || null,
        email,
        disciplines: selectedDisciplines,
        details,
        website,
        turnstileToken,
      });

      if (!result.success) {
        resetTurnstileWidget();
        setErrorMessage(
          result.error || "Unable to submit your enquiry at this time. Please try again."
        );
        setIsSubmitting(false);
        return;
      }

      setSubmitted(true);
      setIsSubmitting(false);
    } catch {
      resetTurnstileWidget();
      setErrorMessage(
        "An unexpected transmission failure occurred. Please try again or email us directly."
      );
      setIsSubmitting(false);
    }
  };

  return (
    <div className="border border-[#262626] p-6 md:p-10 bg-surface-container-low">
      {submitted ? (
        <div role="alert" className="py-12 flex flex-col items-start gap-4">
          <span className="font-label-mono text-label-mono uppercase tracking-widest text-primary-text font-bold">
            INQUIRY RECEIVED
          </span>
          <h2 className="font-headline-md text-headline-md uppercase text-white tracking-tight m-0 font-bold">
            THANK YOU FOR YOUR INQUIRY.
          </h2>
          <p className="font-body-md text-body-md text-paper-dim leading-relaxed max-w-xl m-0">
            We&apos;ll review your inquiry and get back to you directly. For direct inquiries, you can also reach us by email at{" "}
            <a
              href="mailto:otzimagency@gmail.com"
              className="text-white underline hover:text-primary"
            >
              otzimagency@gmail.com
            </a>
            .
          </p>
          <div className="pt-6">
            <Button type="button" variant="primary" onClick={handleReset}>
              START ANOTHER INQUIRY
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          <div className="border-b border-[#262626] pb-4">
            <h2 className="font-title-sm text-title-sm uppercase text-white tracking-tight m-0 font-bold">
              PROJECT DETAILS
            </h2>
          </div>

          {/* Honeypot field: hidden from human visitors and assistive tech */}
          <div className="hidden" aria-hidden="true">
            <label htmlFor="website">Website</label>
            <input
              id="website"
              name="website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="border border-primary bg-[#1f0d14] p-4 flex items-center gap-3 text-white text-sm font-label-mono"
            >
              <span className="text-primary-text font-bold" aria-hidden="true">!</span>
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label
                htmlFor="name"
                className="font-label-mono text-label-mono uppercase tracking-wider text-paper-dim block"
              >
                FULL NAME <span className="text-primary-text">*</span>
              </label>
              <input
                id="name"
                name="name"
                type="text"
                required
                aria-invalid={Boolean(fieldErrors.full_name)}
                aria-describedby={fieldErrors.full_name ? "name-error" : undefined}
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (fieldErrors.full_name) {
                    setFieldErrors((prev) => ({ ...prev, full_name: undefined }));
                  }
                }}
                placeholder="YOUR NAME"
                className="w-full bg-black border border-[#6b6b6b] text-white px-4 py-3 font-body-md text-body-md placeholder:text-[#555] focus:outline-none focus-visible:border-white transition-colors min-h-[44px]"
              />
              {fieldErrors.full_name && (
                <p id="name-error" role="alert" className="font-label-mono text-xs text-primary-text m-0">
                  {fieldErrors.full_name}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <label
                htmlFor="organization"
                className="font-label-mono text-label-mono uppercase tracking-wider text-paper-dim block"
              >
                BRAND / ORGANIZATION
              </label>
              <input
                id="organization"
                name="organization"
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="BRAND NAME"
                className="w-full bg-black border border-[#6b6b6b] text-white px-4 py-3 font-body-md text-body-md placeholder:text-[#555] focus:outline-none focus:border-white transition-colors min-h-[44px]"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="email"
              className="font-label-mono text-label-mono uppercase tracking-wider text-paper-dim block"
            >
              EMAIL ADDRESS <span className="text-primary-text">*</span>
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? "email-error" : undefined}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) {
                  setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }
              }}
              placeholder="NAME@ORGANIZATION.COM"
              className="w-full bg-black border border-[#6b6b6b] text-white px-4 py-3 font-body-md text-body-md placeholder:text-[#555] focus:outline-none focus-visible:border-white transition-colors min-h-[44px]"
            />
            {fieldErrors.email && (
              <p id="email-error" role="alert" className="font-label-mono text-xs text-primary-text m-0">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div className="space-y-3 pt-2">
            <span className="font-label-mono text-label-mono uppercase tracking-wider text-paper-dim block">
              SERVICE OF INTEREST
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {disciplines.map((d) => {
                const isSelected = selectedDisciplines.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleDisciplineToggle(d)}
                    aria-pressed={isSelected}
                    className={`flex items-center gap-3 p-3 border transition-colors text-left select-none cursor-pointer min-h-[44px] ${isSelected
                        ? "border-primary bg-surface-container-high text-white"
                        : "border-[#262626] bg-black text-paper-dim hover:border-paper-dim hover:text-white"
                      }`}
                  >
                    <span
                      className={`w-3.5 h-3.5 border flex items-center justify-center transition-colors ${isSelected
                          ? "border-primary bg-primary text-white"
                          : "border-[#6b6b6b] bg-transparent"
                        }`}
                      aria-hidden="true"
                    >
                      {isSelected && "✓"}
                    </span>
                    <span className="font-label-mono text-xs uppercase tracking-wider">
                      {d}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <label
              htmlFor="details"
              className="font-label-mono text-label-mono uppercase tracking-wider text-paper-dim block"
            >
              PROJECT DETAILS <span className="text-primary-text">*</span>
            </label>
            <p id="details-hint" className="font-body-sm text-xs text-paper-dim m-0">
              Tell us a little about your project, what you need, and any relevant timeline.
            </p>
            <textarea
              id="details"
              name="details"
              rows={5}
              required
              aria-invalid={Boolean(fieldErrors.details)}
              aria-describedby={fieldErrors.details ? "details-error details-hint" : "details-hint"}
              value={details}
              onChange={(e) => {
                setDetails(e.target.value);
                if (fieldErrors.details) {
                  setFieldErrors((prev) => ({ ...prev, details: undefined }));
                }
              }}
              placeholder="Tell us a little about your project, what you need, and any relevant timeline..."
              className="w-full bg-black border border-[#6b6b6b] text-white p-4 font-body-md text-body-md placeholder:text-[#555] focus:outline-none focus-visible:border-white transition-colors resize-y"
            />
            {fieldErrors.details && (
              <p id="details-error" role="alert" className="font-label-mono text-xs text-primary-text m-0">
                {fieldErrors.details}
              </p>
            )}
          </div>

          {TURNSTILE_SITE_KEY && (
            <div className="space-y-2">
              <Script
                src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
                strategy="afterInteractive"
                onLoad={() => setTurnstileReady(true)}
                onReady={() => setTurnstileReady(true)}
              />
              <div
                ref={turnstileContainerRef}
                aria-label="Human verification challenge"
                className="min-h-[65px]"
              />
            </div>
          )}

          <div className="pt-4 border-t border-[#262626] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <Button
              type="submit"
              variant="primary"
              disabled={isSubmitting}
              className="w-full sm:w-auto px-8 py-4 text-sm font-bold disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isSubmitting ? "SENDING..." : "SEND INQUIRY"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
