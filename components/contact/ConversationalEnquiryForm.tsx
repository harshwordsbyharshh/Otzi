"use client";

import React, { useEffect, useRef, useState } from "react";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { submitLeadAction } from "@/app/contact/actions";
import {
  BUSINESS_INDUSTRIES,
  CONVERSATIONAL_SERVICES,
  PROJECT_TIMELINES,
} from "@/types/lead";
import {
  isValidEmail,
  isValidIndustry,
  isValidTimeline,
  normalizePhoneNumber,
  sanitizeConversationalServices,
  sanitizeSourcePath,
} from "@/lib/security/validation";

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

const COUNTRY_CODES = [
  { code: "+91", label: "+91 (IN)" },
  { code: "+1", label: "+1 (US/CA)" },
  { code: "+44", label: "+44 (UK)" },
  { code: "+971", label: "+971 (UAE)" },
  { code: "+65", label: "+65 (SG)" },
  { code: "+61", label: "+61 (AU)" },
  { code: "+49", label: "+49 (DE)" },
] as const;

export interface EnquiryDraftState {
  step: 1 | 2 | 3 | 4;
  services: string[];
  industry: string;
  timeline: string;
  fullName: string;
  countryCode: string;
  phone: string;
  organization: string;
  email: string;
  details: string;
  privacyAcknowledged: boolean;
  submissionId: string;
  submitted: boolean;
}

export function createInitialEnquiryDraft(): EnquiryDraftState {
  const submissionId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : "00000000-0000-4000-8000-000000000000";

  return {
    step: 1,
    services: [],
    industry: "",
    timeline: "",
    fullName: "",
    countryCode: "+91",
    phone: "",
    organization: "",
    email: "",
    details: "",
    privacyAcknowledged: false,
    submissionId,
    submitted: false,
  };
}

interface ConversationalEnquiryFormProps {
  variant?: "page" | "modal";
  sourcePath?: string;
  draft?: EnquiryDraftState;
  onDraftChange?: React.Dispatch<React.SetStateAction<EnquiryDraftState>>;
  onSuccessClose?: () => void;
}

export function ConversationalEnquiryForm({
  variant = "page",
  sourcePath,
  draft: controlledDraft,
  onDraftChange,
  onSuccessClose,
}: ConversationalEnquiryFormProps) {
  const pathname = usePathname();
  const [internalDraft, setInternalDraft] = useState<EnquiryDraftState>(() =>
    createInitialEnquiryDraft()
  );
  const draft = controlledDraft ?? internalDraft;
  const updateDraft = onDraftChange ?? setInternalDraft;

  const resolvedSubmissionId =
    draft.submissionId && draft.submissionId !== "00000000-0000-4000-8000-000000000000"
      ? draft.submissionId
      : typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : "00000000-0000-4000-8000-000000000000";

  const [website, setWebsite] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReady, setTurnstileReady] = useState(false);
  const turnstileContainerRef = useRef<HTMLDivElement>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    services?: string;
    fullName?: string;
    phone?: string;
    email?: string;
    details?: string;
    privacy?: string;
  }>({});

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
      }
    };
  }, []);

  // Move focus cleanly to the step heading when advancing/going back
  const prevStepRef = useRef<number>(draft.step);
  useEffect(() => {
    if (prevStepRef.current !== draft.step) {
      prevStepRef.current = draft.step;
      requestAnimationFrame(() => {
        stepHeadingRef.current?.focus();
      });
    }
  }, [draft.step]);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || draft.submitted || draft.step !== 4 || !turnstileReady) {
      return;
    }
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
  }, [turnstileReady, draft.submitted, draft.step]);

  const resetTurnstileWidget = () => {
    setTurnstileToken("");
    if (turnstileWidgetIdRef.current && window.turnstile) {
      window.turnstile.reset(turnstileWidgetIdRef.current);
    }
  };

  const scheduleStepAdvance = (nextStep: 2 | 3 | 4, updateFn: (prev: EnquiryDraftState) => EnquiryDraftState) => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
    }
    setErrorMessage(null);
    setFieldErrors({});
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) {
      updateDraft((prev) => ({ ...updateFn(prev), step: nextStep }));
      return;
    }
    updateDraft(updateFn);
    advanceTimerRef.current = window.setTimeout(() => {
      updateDraft((prev) => ({ ...prev, step: nextStep }));
    }, 140);
  };

  const handleToggleService = (service: string) => {
    setErrorMessage(null);
    setFieldErrors((prev) => ({ ...prev, services: undefined }));
    updateDraft((prev) => {
      if (service === "Not sure yet") {
        const already = prev.services.includes("Not sure yet");
        return { ...prev, services: already ? [] : ["Not sure yet"] };
      }
      const withoutUnsure = prev.services.filter((s) => s !== "Not sure yet");
      const exists = withoutUnsure.includes(service);
      return {
        ...prev,
        services: exists
          ? withoutUnsure.filter((s) => s !== service)
          : [...withoutUnsure, service],
      };
    });
  };

  const handleStep1Continue = () => {
    const check = sanitizeConversationalServices(draft.services);
    if (!check.valid) {
      setFieldErrors({ services: check.error || "Please select at least one service." });
      setErrorMessage(check.error || "Please select at least one service.");
      return;
    }
    setFieldErrors({});
    setErrorMessage(null);
    updateDraft((prev) => ({ ...prev, step: 2 }));
  };

  const handleSelectIndustry = (industry: string) => {
    if (!isValidIndustry(industry)) return;
    scheduleStepAdvance(3, (prev) => ({ ...prev, industry }));
  };

  const handleSelectTimeline = (timeline: string) => {
    if (!isValidTimeline(timeline)) return;
    scheduleStepAdvance(4, (prev) => ({ ...prev, timeline }));
  };

  const handleBack = () => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
    }
    setErrorMessage(null);
    setFieldErrors({});
    updateDraft((prev) => ({
      ...prev,
      step: (Math.max(1, prev.step - 1) as 1 | 2 | 3 | 4),
    }));
  };

  const handleReset = () => {
    setWebsite("");
    resetTurnstileWidget();
    setErrorMessage(null);
    setFieldErrors({});
    updateDraft(() => createInitialEnquiryDraft());
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;

    const nextErrors: typeof fieldErrors = {};
    const trimmedName = draft.fullName.trim();
    if (!trimmedName) {
      nextErrors.fullName = "Full name is required.";
    } else if (trimmedName.length > 150) {
      nextErrors.fullName = "Full name must be 150 characters or less.";
    }

    const phoneCheck = normalizePhoneNumber(draft.phone, draft.countryCode);
    if (!phoneCheck.valid) {
      nextErrors.phone = phoneCheck.error || "Please enter a valid phone number.";
    }

    const trimmedEmail = draft.email.trim();
    if (trimmedEmail && !isValidEmail(trimmedEmail)) {
      nextErrors.email = "Please enter a valid email address.";
    }

    if (draft.details.trim().length > 5000) {
      nextErrors.details = "Project details must be 5000 characters or less.";
    }

    if (!draft.privacyAcknowledged) {
      nextErrors.privacy = "Please acknowledge the privacy notice to submit.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setErrorMessage("Please review the highlighted fields below.");
      return;
    }

    const rawPath = sourcePath || pathname || "/";
    const sanitizedPath = sanitizeSourcePath(rawPath);
    const resolvedSourcePath =
      sanitizedPath.valid && sanitizedPath.sourcePath ? sanitizedPath.sourcePath : "/";

    setFieldErrors({});
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const result = await submitLeadAction({
        full_name: trimmedName,
        organization: draft.organization.trim() || null,
        email: trimmedEmail || null,
        phone: draft.phone.trim(),
        country_code: draft.countryCode,
        disciplines: draft.services,
        industry: draft.industry,
        timeline: draft.timeline,
        details: draft.details.trim() || null,
        source_path: resolvedSourcePath,
        submission_id: resolvedSubmissionId,
        privacy_acknowledged: draft.privacyAcknowledged,
        website,
        turnstileToken,
      });

      if (!result.success) {
        resetTurnstileWidget();
        setErrorMessage(
          result.error || "Unable to submit your enquiry right now. Please try again."
        );
        setIsSubmitting(false);
        return;
      }

      updateDraft((prev) => ({ ...prev, submitted: true }));
      setIsSubmitting(false);
    } catch {
      resetTurnstileWidget();
      setErrorMessage("Network error while sending your enquiry. Your answers are preserved — please retry.");
      setIsSubmitting(false);
    }
  };

  const containerPadding = variant === "modal" ? "p-5 sm:p-8" : "p-6 md:p-10";

  if (draft.submitted) {
    return (
      <div
        className={`border border-primary bg-surface-container-low ${containerPadding} flex flex-col gap-6`}
        role="status"
        aria-live="polite"
      >
        <div className="flex items-center gap-2 font-label-mono text-label-mono uppercase tracking-widest text-primary-text font-bold">
          <span className="w-2 h-2 bg-primary inline-block" aria-hidden="true" />
          <span>ENQUIRY RECEIVED</span>
        </div>
        <h2 className="font-headline-md text-headline-md uppercase text-white tracking-tight m-0 font-bold">
          WE&apos;VE GOT YOUR DETAILS.
        </h2>
        <p className="font-body-md text-body-md text-paper-dim leading-relaxed m-0 max-w-xl">
          Thank you for reaching out. Our team will review your enquiry and get in touch with you shortly.
        </p>
        <div className="pt-2 flex flex-wrap gap-3">
          <Button type="button" variant="secondary" onClick={handleReset}>
            START ANOTHER ENQUIRY
          </Button>
          {onSuccessClose && (
            <Button type="button" variant="primary" onClick={onSuccessClose}>
              CLOSE
            </Button>
          )}
        </div>
      </div>
    );
  }

  const progressPercent = (draft.step / 4) * 100;

  return (
    <div className={`border border-[#262626] bg-surface-container-low ${containerPadding}`}>
      {TURNSTILE_SITE_KEY && draft.step === 4 && (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
          onLoad={() => setTurnstileReady(true)}
        />
      )}

      {/* Progress Indicator & Screen-Reader Announcement */}
      <div className="mb-8 space-y-3 border-b border-[#262626] pb-6">
        <div className="flex items-center justify-between gap-4">
          <span className="font-label-mono text-label-mono uppercase tracking-widest text-primary-text font-bold">
            STEP 0{draft.step} / 04
          </span>
          {draft.step > 1 && (
            <button
              type="button"
              onClick={handleBack}
              className="min-h-[44px] px-3 font-label-mono text-xs uppercase tracking-widest text-paper-dim hover:text-white border border-transparent hover:border-[#262626] transition-colors cursor-pointer"
            >
              ← BACK
            </button>
          )}
        </div>
        <div
          role="progressbar"
          aria-label="Enquiry form progress"
          aria-valuemin={1}
          aria-valuemax={4}
          aria-valuenow={draft.step}
          className="w-full h-1 bg-[#1e1e1e] overflow-hidden"
        >
          <div
            className="h-full bg-primary transition-[width] duration-200 motion-reduce:transition-none"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        <span className="sr-only" aria-live="polite">
          Step {draft.step} of 4
        </span>
      </div>

      {/* Global Step Error Banner */}
      {errorMessage && (
        <div
          role="alert"
          className="mb-6 border border-primary bg-[#1f0d14] p-4 text-white text-sm font-label-mono"
        >
          {errorMessage}
        </div>
      )}

      {/* STEP 1: Service Selection */}
      {draft.step === 1 && (
        <div className="space-y-6">
          <div className="space-y-2">
            <h2
              ref={stepHeadingRef}
              tabIndex={-1}
              className="font-headline-md text-headline-md uppercase text-white tracking-tight m-0 font-bold focus:outline-none"
            >
              What can we help you with?
            </h2>
            <p className="font-body-sm text-body-sm text-paper-dim m-0">
              Select all services that apply, or choose &ldquo;Not sure yet&rdquo;.
            </p>
          </div>

          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
            role="group"
            aria-label="Service selection"
          >
            {CONVERSATIONAL_SERVICES.map((service) => {
              const selected = draft.services.includes(service);
              return (
                <button
                  key={service}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleToggleService(service)}
                  className={`min-h-[52px] px-4 py-3 text-left font-label-mono text-xs uppercase tracking-wider border transition-colors motion-reduce:transition-none cursor-pointer flex items-center justify-between gap-3 ${
                    selected
                      ? "border-primary bg-primary text-white font-bold"
                      : "border-[#262626] bg-black text-paper-dim hover:border-[#6b6b6b] hover:text-white"
                  }`}
                >
                  <span>{service}</span>
                  <span aria-hidden="true" className="text-xs shrink-0">
                    {selected ? "✓" : "+"}
                  </span>
                </button>
              );
            })}
          </div>

          {fieldErrors.services && (
            <p className="font-label-mono text-xs text-primary-text m-0" role="alert">
              {fieldErrors.services}
            </p>
          )}

          <div className="pt-2">
            <Button
              type="button"
              variant="primary"
              onClick={handleStep1Continue}
              className="w-full sm:w-auto min-h-[48px] px-8 py-3 font-bold"
            >
              CONTINUE
            </Button>
          </div>
        </div>
      )}

      {/* STEP 2: Business Industry */}
      {draft.step === 2 && (
        <div className="space-y-6">
          <div className="space-y-2">
            <h2
              ref={stepHeadingRef}
              tabIndex={-1}
              className="font-headline-md text-headline-md uppercase text-white tracking-tight m-0 font-bold focus:outline-none"
            >
              What type of business do you run?
            </h2>
            <p className="font-body-sm text-body-sm text-paper-dim m-0">
              Choose the category that best fits your business.
            </p>
          </div>

          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
            role="radiogroup"
            aria-label="Business industry"
          >
            {BUSINESS_INDUSTRIES.map((industry) => {
              const selected = draft.industry === industry;
              return (
                <button
                  key={industry}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => handleSelectIndustry(industry)}
                  className={`min-h-[52px] px-4 py-3 text-left font-label-mono text-xs uppercase tracking-wider border transition-colors motion-reduce:transition-none cursor-pointer flex items-center justify-between gap-3 ${
                    selected
                      ? "border-primary bg-primary text-white font-bold"
                      : "border-[#262626] bg-black text-paper-dim hover:border-[#6b6b6b] hover:text-white"
                  }`}
                >
                  <span>{industry}</span>
                  <span aria-hidden="true">→</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* STEP 3: Project Timeline */}
      {draft.step === 3 && (
        <div className="space-y-6">
          <div className="space-y-2">
            <h2
              ref={stepHeadingRef}
              tabIndex={-1}
              className="font-headline-md text-headline-md uppercase text-white tracking-tight m-0 font-bold focus:outline-none"
            >
              When are you planning to get started?
            </h2>
            <p className="font-body-sm text-body-sm text-paper-dim m-0">
              Select your target timeline to continue.
            </p>
          </div>

          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
            role="radiogroup"
            aria-label="Project timeline"
          >
            {PROJECT_TIMELINES.map((timeline) => {
              const selected = draft.timeline === timeline;
              return (
                <button
                  key={timeline}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => handleSelectTimeline(timeline)}
                  className={`min-h-[52px] px-4 py-3 text-left font-label-mono text-xs uppercase tracking-wider border transition-colors motion-reduce:transition-none cursor-pointer flex items-center justify-between gap-3 ${
                    selected
                      ? "border-primary bg-primary text-white font-bold"
                      : "border-[#262626] bg-black text-paper-dim hover:border-[#6b6b6b] hover:text-white"
                  }`}
                >
                  <span>{timeline}</span>
                  <span aria-hidden="true">→</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* STEP 4: Contact Information */}
      {draft.step === 4 && (
        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          <div className="space-y-2">
            <h2
              ref={stepHeadingRef}
              tabIndex={-1}
              className="font-headline-md text-headline-md uppercase text-white tracking-tight m-0 font-bold focus:outline-none"
            >
              How can we reach you?
            </h2>
            <p className="font-body-sm text-body-sm text-paper-dim m-0">
              Share your contact details so our team can follow up.
            </p>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label
                htmlFor="enquiry-full-name"
                className="font-label-mono text-label-mono uppercase tracking-widest text-paper-dim font-bold block"
              >
                FULL NAME *
              </label>
              <input
                id="enquiry-full-name"
                type="text"
                required
                autoComplete="name"
                value={draft.fullName}
                onChange={(e) => {
                  const val = e.target.value;
                  setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                  updateDraft((prev) => ({ ...prev, fullName: val }));
                }}
                placeholder="Priya Sharma"
                aria-invalid={Boolean(fieldErrors.fullName)}
                aria-describedby={fieldErrors.fullName ? "enquiry-name-error" : undefined}
                className="w-full min-h-[48px] bg-black border border-[#6b6b6b] px-4 py-3 text-white font-body-md text-sm placeholder:text-[#6b6b6b] focus:outline-none focus-visible:border-white"
              />
              {fieldErrors.fullName && (
                <p id="enquiry-name-error" className="font-label-mono text-xs text-primary-text m-0">
                  {fieldErrors.fullName}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <label
                htmlFor="enquiry-phone"
                className="font-label-mono text-label-mono uppercase tracking-widest text-paper-dim font-bold block"
              >
                PHONE NUMBER *
              </label>
              <div className="flex gap-2">
                <label htmlFor="enquiry-country-code" className="sr-only">
                  Country code
                </label>
                <select
                  id="enquiry-country-code"
                  value={draft.countryCode}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateDraft((prev) => ({ ...prev, countryCode: val }));
                  }}
                  className="min-h-[48px] bg-black border border-[#6b6b6b] px-2.5 py-3 text-white font-label-mono text-xs focus:outline-none focus-visible:border-white shrink-0"
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  id="enquiry-phone"
                  type="tel"
                  inputMode="tel"
                  required
                  autoComplete="tel-national"
                  value={draft.phone}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                    updateDraft((prev) => ({ ...prev, phone: val }));
                  }}
                  placeholder="98765 43210"
                  aria-invalid={Boolean(fieldErrors.phone)}
                  aria-describedby={fieldErrors.phone ? "enquiry-phone-error" : undefined}
                  className="w-full min-h-[48px] bg-black border border-[#6b6b6b] px-4 py-3 text-white font-body-md text-sm placeholder:text-[#6b6b6b] focus:outline-none focus-visible:border-white"
                />
              </div>
              {fieldErrors.phone && (
                <p id="enquiry-phone-error" className="font-label-mono text-xs text-primary-text m-0">
                  {fieldErrors.phone}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label
                htmlFor="enquiry-organization"
                className="font-label-mono text-label-mono uppercase tracking-widest text-paper-dim font-bold block"
              >
                BUSINESS NAME (OPTIONAL)
              </label>
              <input
                id="enquiry-organization"
                type="text"
                autoComplete="organization"
                value={draft.organization}
                onChange={(e) => {
                  const val = e.target.value;
                  updateDraft((prev) => ({ ...prev, organization: val }));
                }}
                placeholder="Studio / Brand Name"
                className="w-full min-h-[48px] bg-black border border-[#6b6b6b] px-4 py-3 text-white font-body-md text-sm placeholder:text-[#6b6b6b] focus:outline-none focus-visible:border-white"
              />
            </div>

            <div className="space-y-2">
              <label
                htmlFor="enquiry-email"
                className="font-label-mono text-label-mono uppercase tracking-widest text-paper-dim font-bold block"
              >
                EMAIL ADDRESS (OPTIONAL)
              </label>
              <input
                id="enquiry-email"
                type="email"
                autoComplete="email"
                value={draft.email}
                onChange={(e) => {
                  const val = e.target.value;
                  setFieldErrors((prev) => ({ ...prev, email: undefined }));
                  updateDraft((prev) => ({ ...prev, email: val }));
                }}
                placeholder="name@company.com"
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? "enquiry-email-error" : undefined}
                className="w-full min-h-[48px] bg-black border border-[#6b6b6b] px-4 py-3 text-white font-body-md text-sm placeholder:text-[#6b6b6b] focus:outline-none focus-visible:border-white"
              />
              {fieldErrors.email && (
                <p id="enquiry-email-error" className="font-label-mono text-xs text-primary-text m-0">
                  {fieldErrors.email}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="enquiry-details"
              className="font-label-mono text-label-mono uppercase tracking-widest text-paper-dim font-bold block"
            >
              BRIEF PROJECT REQUIREMENTS (OPTIONAL)
            </label>
            <textarea
              id="enquiry-details"
              rows={3}
              value={draft.details}
              onChange={(e) => {
                const val = e.target.value;
                setFieldErrors((prev) => ({ ...prev, details: undefined }));
                updateDraft((prev) => ({ ...prev, details: val }));
              }}
              placeholder="Goals, deliverables, or links you'd like to share..."
              aria-invalid={Boolean(fieldErrors.details)}
              className="w-full bg-black border border-[#6b6b6b] p-4 text-white font-body-md text-sm placeholder:text-[#6b6b6b] focus:outline-none focus-visible:border-white resize-y"
            />
          </div>

          {/* Privacy Notice & Explicit Acknowledgement */}
          <div className="border border-[#262626] bg-black p-4 space-y-3">
            <p className="font-body-sm text-xs text-paper-dim leading-relaxed m-0">
              ÖTZI collects your contact information and project requirements to review and respond to your enquiry. For questions about your personal information or to request its deletion, contact{" "}
              <a
                href="mailto:otzimagency@gmail.com"
                className="text-white underline hover:text-primary-text"
              >
                otzimagency@gmail.com
              </a>
              .
            </p>
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                id="enquiry-privacy"
                type="checkbox"
                checked={draft.privacyAcknowledged}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setFieldErrors((prev) => ({ ...prev, privacy: undefined }));
                  updateDraft((prev) => ({ ...prev, privacyAcknowledged: checked }));
                }}
                className="mt-1 h-5 w-5 accent-primary shrink-0 cursor-pointer"
              />
              <span className="font-body-sm text-xs text-paper-dim leading-relaxed">
                I acknowledge that ÖTZI will use the contact information and project details submitted above solely to review and respond to this enquiry.
              </span>
            </label>
            {fieldErrors.privacy && (
              <p className="font-label-mono text-xs text-primary-text m-0" role="alert">
                {fieldErrors.privacy}
              </p>
            )}
          </div>

          {TURNSTILE_SITE_KEY && (
            <div>
              <div ref={turnstileContainerRef} className="min-h-[65px]" />
            </div>
          )}

          <div className="pt-1">
            <Button
              type="submit"
              variant="primary"
              disabled={isSubmitting}
              className="w-full sm:w-auto min-h-[48px] px-8 py-4 text-sm font-bold disabled:opacity-50"
            >
              {isSubmitting ? "SENDING ENQUIRY..." : "SEND ENQUIRY"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
