"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { NAV_LINKS } from "./navLinks";

interface MobileNavProps {
  isOpen: boolean;
  onClose: () => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

export function MobileNav({ isOpen, onClose, returnFocusRef }: MobileNavProps) {
  const pathname = usePathname();
  const prevPathname = useRef(pathname);
  const dialogRef = useRef<HTMLDivElement>(null);
  const firstLinkRef = useRef<HTMLAnchorElement>(null);
  const wasOpenRef = useRef(false);

  // Close menu on ESC key, trap Tab focus, and restore focus to trigger on close
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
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
    if (isOpen) {
      wasOpenRef.current = true;
      window.addEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "hidden";
      requestAnimationFrame(() => {
        firstLinkRef.current?.focus();
      });
    } else {
      document.body.style.overflow = "";
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        returnFocusRef?.current?.focus();
      }
    }
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [isOpen, onClose, returnFocusRef]);

  // Close only when pathname actually changes after initial mount
  useEffect(() => {
    if (prevPathname.current !== pathname) {
      prevPathname.current = pathname;
      onClose();
    }
  }, [pathname, onClose]);

  if (!isOpen) return null;

  return (
    <div
      ref={dialogRef}
      id="mobile-navigation"
      role="dialog"
      aria-modal="true"
      aria-label="Mobile Navigation"
      className="fixed inset-0 top-[72px] z-50 bg-black flex flex-col justify-between border-t border-[#262626] p-6 animate-none"
    >
      <nav aria-label="Mobile Navigation Links" className="flex flex-col gap-2 pt-4">
        {NAV_LINKS.map((link, idx) => {
          const isActive = pathname === link.href || pathname.startsWith(`${link.href}/`);
          return (
            <Link
              key={link.href}
              ref={idx === 0 ? firstLinkRef : undefined}
              href={link.href}
              onClick={onClose}
              aria-current={isActive ? "page" : undefined}
              className={`flex items-center justify-between py-4 text-headline-md font-headline-md uppercase tracking-tight transition-colors border-b border-[#262626] min-h-[44px] ${
                isActive ? "text-primary" : "text-white hover:text-primary"
              }`}
            >
              <span>{link.label}</span>
              <span className="text-paper-dim text-lg" aria-hidden="true">→</span>
            </Link>
          );
        })}
      </nav>

      <div className="pt-6 pb-8 border-t border-[#262626] flex flex-col gap-4">
        <Button
          variant="accent"
          href="/contact"
          onClick={onClose}
          className="w-full text-center py-4"
        >
          START A PROJECT
        </Button>
        <div className="flex justify-between items-center text-label-mono font-label-mono text-paper-dim uppercase pt-2">
          <span>ÖTZI STUDIO</span>
          <span>© 2026</span>
        </div>
      </div>
    </div>
  );
}
