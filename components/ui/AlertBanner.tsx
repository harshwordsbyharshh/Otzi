import React from "react";

interface AlertBannerProps {
  variant: "error" | "status";
  message: string;
  onDismiss?: () => void;
  className?: string;
  tone?: "dark" | "tinted";
  dismissStyle?: "cross" | "text";
}

export function AlertBanner({
  variant,
  message,
  onDismiss,
  className = "",
  tone = "dark",
  dismissStyle = "cross",
}: AlertBannerProps) {
  const role = variant === "error" ? "alert" : "status";
  const baseStyle =
    variant === "error"
      ? tone === "tinted"
        ? "border border-primary bg-[#1f0d14] p-4 text-white text-sm font-label-mono"
        : "border border-primary bg-black p-4 text-primary-text font-label-mono text-xs uppercase tracking-wider leading-relaxed"
      : tone === "tinted"
        ? "border border-[#262626] bg-[#141414] p-4 text-white text-sm font-label-mono"
        : "border border-white/40 bg-black p-4 text-white font-label-mono text-xs uppercase tracking-wider leading-relaxed";

  return (
    <div
      role={role}
      className={`${baseStyle} ${onDismiss ? "flex items-center justify-between gap-4" : ""} ${className}`.trim()}
    >
      <span
        className={
          variant === "status" && tone === "tinted" ? "text-primary-text font-bold" : undefined
        }
      >
        {message}
      </span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className={
            dismissStyle === "text"
              ? "text-paper-dim hover:text-white uppercase text-xs cursor-pointer"
              : variant === "error"
                ? "text-primary-text hover:text-white transition-colors cursor-pointer text-sm font-bold px-2 py-0.5 select-none"
                : "text-white/60 hover:text-white transition-colors cursor-pointer text-sm font-bold px-2 py-0.5 select-none"
          }
          title="Dismiss"
          aria-label={variant === "error" ? "Dismiss error" : "Dismiss notification"}
        >
          {dismissStyle === "text" ? "[DISMISS]" : "✕"}
        </button>
      )}
    </div>
  );
}
