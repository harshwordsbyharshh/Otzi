"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { SignOutButton } from "@/app/admin/(protected)/dashboard/SignOutButton";
import { useAdminRealtime } from "./AdminRealtimeProvider";

interface AdminHeaderBarProps {
  userEmail: string;
  role: string;
}

export function AdminHeaderBar({ userEmail, role }: AdminHeaderBarProps) {
  const pathname = usePathname();
  const realtime = useAdminRealtime();
  const [mobileOpen, setMobileOpen] = useState(false);

  const newCount = realtime?.newCount ?? 0;

  const navItems = [
    { href: "/admin/dashboard", label: "Dashboard" },
    { href: "/admin/projects", label: "Projects" },
    {
      href: "/admin/leads",
      label: `Leads (${newCount})`,
      testId: "admin-nav-leads",
    },
  ];

  return (
    <header className="fixed top-0 left-0 w-full z-50 bg-black border-b border-[#262626]">
      <div className="h-[72px] max-w-[1680px] mx-auto px-4 md:px-6 lg:px-10 flex items-center justify-between gap-4">
        {/* Branding */}
        <div className="flex items-center gap-3 shrink-0">
          <Link
            href="/admin/dashboard"
            className="flex items-center gap-2.5 focus:outline-none focus-visible:ring-1 focus-visible:ring-white select-none"
            aria-label="ÖTZI Admin Console"
          >
            <Image
              src="/logo.png"
              alt="ötzi"
              width={1024}
              height={409}
              sizes="90px"
              priority
              className="h-6 sm:h-7 w-auto object-contain"
            />
            <span className="font-label-mono text-[10px] uppercase tracking-widest border border-primary bg-[#1f0d14] text-primary-text px-2 py-0.5 font-bold">
              ADMIN
            </span>
          </Link>
        </div>

        {/* Desktop Nav */}
        <nav
          className="hidden md:flex items-center gap-6 lg:gap-8"
          aria-label="Admin Navigation"
        >
          {navItems.map((item) => {
            const isActive =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                data-testid={item.testId}
                aria-current={isActive ? "page" : undefined}
                className={`font-label-action text-xs uppercase tracking-widest transition-colors py-1.5 min-h-[44px] inline-flex items-center ${
                  isActive
                    ? "text-white border-b-2 border-primary font-bold"
                    : "text-paper-dim hover:text-white"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Account Info & Sign Out (Desktop) */}
        <div className="hidden md:flex items-center gap-4">
          <div className="text-right min-w-0">
            <div className="font-label-mono text-xs text-white truncate max-w-[200px]">
              {userEmail}
            </div>
            <div className="font-label-mono text-[10px] text-primary-text uppercase tracking-widest font-bold">
              {role.toUpperCase()}
            </div>
          </div>
          <SignOutButton />
        </div>

        {/* Mobile Nav Toggle */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-controls="admin-mobile-nav"
          aria-label={mobileOpen ? "Close admin menu" : "Open admin menu"}
          className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center border border-[#262626] text-white hover:border-white transition-colors cursor-pointer"
        >
          {mobileOpen ? "✕" : "☰"}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          id="admin-mobile-nav"
          className="md:hidden border-t border-[#262626] bg-black px-4 py-4 space-y-3"
        >
          <nav className="flex flex-col gap-2" aria-label="Admin Mobile Navigation">
            {navItems.map((item) => {
              const isActive =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  aria-current={isActive ? "page" : undefined}
                  className={`min-h-[44px] px-3 flex items-center font-label-action text-xs uppercase tracking-widest border ${
                    isActive
                      ? "border-primary bg-[#1f0d14] text-white font-bold"
                      : "border-[#262626] text-paper-dim hover:text-white"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="border-t border-[#262626] pt-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-label-mono text-xs text-white truncate">
                {userEmail}
              </div>
              <div className="font-label-mono text-[10px] text-primary-text uppercase tracking-widest font-bold">
                {role.toUpperCase()}
              </div>
            </div>
            <SignOutButton />
          </div>
        </div>
      )}
    </header>
  );
}
