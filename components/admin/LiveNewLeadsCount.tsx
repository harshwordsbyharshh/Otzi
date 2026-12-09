"use client";

import React from "react";
import { useAdminRealtime } from "./AdminRealtimeProvider";

export function LiveNewLeadsCount({ fallback }: { fallback: number }) {
  const realtime = useAdminRealtime();
  const count = realtime ? realtime.newCount : fallback;

  return (
    <span
      data-testid="dashboard-new-leads-count"
      className="font-display-lg text-display-lg text-primary-text font-bold block leading-none"
    >
      {count}
    </span>
  );
}
