"use client";

import React from "react";

export function BackToTopButton() {
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <button
      type="button"
      onClick={scrollToTop}
      className="inline-flex items-center gap-2 font-label-action text-label-action uppercase text-white hover:text-primary border border-[#262626] hover:border-white px-4 py-2 transition-colors cursor-pointer select-none min-h-[44px]"
    >
      <span>BACK TO TOP</span>
      <span aria-hidden="true">↑</span>
    </button>
  );
}
