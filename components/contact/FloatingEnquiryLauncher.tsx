"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  ConversationalEnquiryForm,
  createInitialEnquiryDraft,
  type EnquiryDraftState,
} from "./ConversationalEnquiryForm";

export function FloatingEnquiryLauncher() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState<EnquiryDraftState>(() =>
    createInitialEnquiryDraft()
  );
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  const isHiddenRoute =
    pathname === "/contact" ||
    pathname.startsWith("/contact/") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/auth");

  const effectiveOpen = isOpen && !isHiddenRoute;

  const handleClose = useCallback(() => {
    setIsOpen(false);
  }, []);

  // Focus trapping, Escape close, body scroll lock, and trigger focus restoration
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        handleClose();
        return;
      }
      if (event.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    if (effectiveOpen) {
      wasOpenRef.current = true;
      window.addEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "hidden";
      requestAnimationFrame(() => {
        closeBtnRef.current?.focus();
      });
    } else {
      document.body.style.overflow = "";
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        triggerRef.current?.focus();
      }
    }

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [effectiveOpen, handleClose]);

  if (isHiddenRoute) {
    return null;
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={effectiveOpen}
        aria-controls="floating-enquiry-dialog"
        className="fixed bottom-5 right-5 z-40 min-h-[44px] px-5 py-3 bg-primary hover:bg-[#a10e26] text-white border border-primary font-label-action text-xs uppercase tracking-widest font-bold shadow-lg transition-colors motion-reduce:transition-none cursor-pointer flex items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        <span>START A PROJECT</span>
        <span aria-hidden="true">→</span>
      </button>

      {effectiveOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-end md:items-center justify-center p-0 md:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleClose();
          }}
        >
          <div
            ref={dialogRef}
            id="floating-enquiry-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="floating-enquiry-title"
            className="w-full md:max-w-2xl max-h-[90dvh] overflow-y-auto bg-black border-t md:border border-[#262626] pb-[env(safe-area-inset-bottom)]"
          >
            <div className="flex items-center justify-between gap-4 border-b border-[#262626] px-5 sm:px-8 py-4 bg-surface-container-low sticky top-0 z-10">
              <div className="flex items-center gap-2 font-label-mono text-xs uppercase tracking-widest text-primary-text font-bold">
                <span className="w-2 h-2 bg-primary inline-block" aria-hidden="true" />
                <span id="floating-enquiry-title">START A PROJECT</span>
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={handleClose}
                aria-label="Close project enquiry dialog"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center border border-[#262626] text-paper-dim hover:text-white hover:border-white transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 sm:p-6">
              <ConversationalEnquiryForm
                variant="modal"
                sourcePath={pathname}
                draft={draft}
                onDraftChange={setDraft}
                onSuccessClose={handleClose}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
