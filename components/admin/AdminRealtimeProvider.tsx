"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { fetchAdminLeadsAction } from "@/app/admin/(protected)/leads/actions";
import type { LeadRecord } from "@/types/lead";

interface AdminRealtimeContextValue {
  leads: LeadRecord[] | null;
  newCount: number;
  highlightedIds: string[];
  setLocalLeads: (updater: (prev: LeadRecord[]) => LeadRecord[]) => void;
  reconcileNow: () => Promise<void>;
}

const AdminRealtimeContext = createContext<AdminRealtimeContextValue | null>(null);

export function useAdminRealtime() {
  return useContext(AdminRealtimeContext);
}

interface AdminRealtimeProviderProps {
  initialNewCount: number;
  children: React.ReactNode;
}

const MAX_SEEN_EVENTS = 100;
const MIN_FOCUS_SYNC_GAP_MS = 5_000;
const VISIBLE_POLL_INTERVAL_MS = 30_000;

export function AdminRealtimeProvider({
  initialNewCount,
  children,
}: AdminRealtimeProviderProps) {
  const router = useRouter();
  const [leads, setLeads] = useState<LeadRecord[] | null>(null);
  const [newCount, setNewCount] = useState<number>(initialNewCount);
  const [highlightedIds, setHighlightedIds] = useState<string[]>([]);
  const [toastVisible, setToastVisible] = useState(false);

  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const seenLeadIdsRef = useRef<Set<string>>(new Set());
  const inFlightRef = useRef(false);
  const queuedSyncRef = useRef(false);
  const lastSyncAtRef = useRef<number>(0);
  const hasSubscribedOnceRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(
    null
  );

  const showNewEnquiryToast = useCallback(() => {
    setToastVisible(true);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastVisible(false);
    }, 8000);
  }, []);

  const handleUnauthorized = useCallback(
    async (reason: "unauthorized" | "signed_out" = "unauthorized") => {
      try {
        const supabase = createClient();
        if (channelRef.current) {
          void supabase.removeChannel(channelRef.current);
          channelRef.current = null;
        }
        if (reason === "unauthorized") {
          await supabase.auth.signOut({ scope: "local" });
        }
      } catch {
        // ignore cleanup error
      }
      router.replace(reason === "signed_out" ? "/admin/login" : "/admin/login?error=unauthorized");
    },
    [router]
  );

  const reconcileLeads = useCallback(
    async (opts?: { fromInsertSignal?: boolean }) => {
      if (inFlightRef.current) {
        queuedSyncRef.current = true;
        return;
      }

      inFlightRef.current = true;
      try {
        do {
          queuedSyncRef.current = false;
          lastSyncAtRef.current = Date.now();
          const res = await fetchAdminLeadsAction();
          if (!res.success) {
            if (res.error?.startsWith("UNAUTHORIZED:")) {
              await handleUnauthorized();
            }
            break;
          }

          if (res.data) {
            const nextLeads = res.data.leads;
            const nextNewCount = res.data.newCount;

            if (seenLeadIdsRef.current.size > 0) {
              const newlyArrived = nextLeads
                .filter((l) => l.status === "new" && !seenLeadIdsRef.current.has(l.id))
                .map((l) => l.id);

              if (newlyArrived.length > 0) {
                setHighlightedIds((prev) => [...new Set([...newlyArrived, ...prev])].slice(0, 20));
                if (!opts?.fromInsertSignal) {
                  showNewEnquiryToast();
                }
              }
            }

            seenLeadIdsRef.current = new Set(nextLeads.map((l) => l.id));
            setLeads(nextLeads);
            setNewCount(nextNewCount);
          }
        } while (queuedSyncRef.current);
      } catch {
        // Check if failure was due to middleware redirecting an expired session
        try {
          const { data } = await createClient().auth.getUser();
          if (!data?.user) {
            handleUnauthorized();
          }
        } catch {
          // Graceful fallback: keep last known state without crashing UI
        }
      } finally {
        inFlightRef.current = false;
      }
    },
    [handleUnauthorized, showNewEnquiryToast]
  );

  const setLocalLeads = useCallback((updater: (prev: LeadRecord[]) => LeadRecord[]) => {
    setLeads((prev) => {
      const base = prev ?? [];
      const next = updater(base);
      seenLeadIdsRef.current = new Set(next.map((l) => l.id));
      setNewCount(next.filter((l) => l.status === "new").length);
      return next;
    });
  }, []);

  useEffect(() => {
    const supabase = createClient();

    // Initial authoritative load
    void reconcileLeads();

    const channel = supabase.channel("admin-leads", {
      config: { private: true },
    });
    channelRef.current = channel;

    channel
      .on("broadcast", { event: "leads_changed" }, (msg) => {
        const payload = (msg?.payload || {}) as {
          action?: string;
          eventId?: string;
        };
        const eventId = typeof payload.eventId === "string" ? payload.eventId : null;
        if (eventId) {
          if (seenEventIdsRef.current.has(eventId)) return;
          if (seenEventIdsRef.current.size >= MAX_SEEN_EVENTS) {
            const first = seenEventIdsRef.current.values().next().value;
            if (first) seenEventIdsRef.current.delete(first);
          }
          seenEventIdsRef.current.add(eventId);
        }

        if (payload.action === "inserted") {
          showNewEnquiryToast();
          void reconcileLeads({ fromInsertSignal: true });
        } else {
          void reconcileLeads();
        }
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          if (hasSubscribedOnceRef.current) {
            // Reconnect reconciliation for missed broadcasts during disconnect
            void reconcileLeads();
          }
          hasSubscribedOnceRef.current = true;
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          // Graceful fallback: reconcile via server action
          void reconcileLeads();
        }
      });

    const { data: authSub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        void handleUnauthorized("signed_out");
      }
    });

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastSyncAtRef.current < MIN_FOCUS_SYNC_GAP_MS) return;
      void reconcileLeads();
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void reconcileLeads();
      }
    }, VISIBLE_POLL_INTERVAL_MS);

    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      window.clearInterval(pollTimer);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      authSub.subscription.unsubscribe();
      void supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [handleUnauthorized, reconcileLeads, showNewEnquiryToast]);

  return (
    <AdminRealtimeContext.Provider
      value={{
        leads,
        newCount,
        highlightedIds,
        setLocalLeads,
        reconcileNow: () => reconcileLeads(),
      }}
    >
      {children}

      {toastVisible && (
        <div
          role="status"
          aria-live="polite"
          data-testid="admin-new-enquiry-toast"
          className="fixed bottom-5 right-5 z-50 max-w-sm w-[calc(100vw-2.5rem)] border border-primary bg-black p-4 shadow-xl flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-2.5 h-2.5 bg-primary shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-label-mono text-xs uppercase tracking-widest text-white font-bold m-0">
                New enquiry received
              </p>
              <Link
                href="/admin/leads"
                onClick={() => setToastVisible(false)}
                className="font-label-mono text-[11px] uppercase tracking-wider text-primary-text hover:text-white underline underline-offset-4 inline-block mt-1"
              >
                View Leads →
              </Link>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setToastVisible(false)}
            aria-label="Dismiss notification"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center border border-[#262626] text-paper-dim hover:text-white hover:border-white transition-colors cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      )}
    </AdminRealtimeContext.Provider>
  );
}
