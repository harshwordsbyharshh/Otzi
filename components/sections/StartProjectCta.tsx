import React from "react";
import { Button } from "@/components/ui/Button";
import { HairlineDivider } from "@/components/ui/HairlineDivider";

interface StartProjectCtaProps {
  ariaLabel: string;
  heading: string;
  description: string;
  buttonLabel: string;
  buttonVariant?: "primary" | "accent";
  buttonClassName?: string;
  sectionClassName?: string;
  variant?: "split" | "card";
}

export function StartProjectCta({
  ariaLabel,
  heading,
  description,
  buttonLabel,
  buttonVariant = "primary",
  buttonClassName = "w-full sm:w-auto text-sm px-8 py-4 font-bold",
  sectionClassName = "w-full bg-black py-20 md:py-28",
  variant = "split",
}: StartProjectCtaProps) {
  if (variant === "card") {
    return (
      <section className={sectionClassName} aria-label={ariaLabel}>
        <div className="max-w-[1680px] mx-auto px-4 md:px-6 lg:px-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-8 border border-[#262626] p-8 md:p-12 bg-surface-container-low">
          <div className="space-y-2 max-w-2xl">
            <span className="font-label-mono text-label-mono uppercase tracking-widest text-primary-text font-bold block">
              START A PROJECT
            </span>
            <h2 className="font-headline-md text-headline-md uppercase text-white tracking-tight m-0 font-bold">
              {heading}
            </h2>
            <p className="font-body-md text-body-md text-paper-dim m-0">
              {description}
            </p>
          </div>
          <Button variant={buttonVariant} href="/contact" className={buttonClassName}>
            {buttonLabel}
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className={sectionClassName} aria-label={ariaLabel}>
      <div className="max-w-[1680px] mx-auto px-4 md:px-6 lg:px-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
          <div className="lg:col-span-8 flex flex-col gap-4">
            <div className="font-label-mono text-label-mono uppercase tracking-widest text-primary-text font-bold flex items-center gap-2">
              <span className="w-2 h-2 bg-primary inline-block" aria-hidden="true" />
              <span>START A PROJECT</span>
            </div>
            <h2 className="font-headline-lg text-headline-lg text-white uppercase tracking-tight m-0 font-extrabold leading-none">
              {heading}
            </h2>
            <HairlineDivider withRunwayArrow />
            <p className="font-body-lg text-body-lg text-paper-dim max-w-2xl m-0 leading-relaxed">
              {description}
            </p>
          </div>
          <div className="lg:col-span-4 flex flex-col items-start lg:items-end justify-end mt-6 lg:mt-0">
            <Button variant={buttonVariant} href="/contact" className={buttonClassName}>
              {buttonLabel}
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
