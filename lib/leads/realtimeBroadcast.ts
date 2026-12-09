import { randomUUID } from "node:crypto";
import { formatSupabaseUrl } from "../supabase/config.ts";

export type LeadsBroadcastAction = "inserted" | "updated" | "deleted";

export interface BroadcastLeadsChangedOptions {
  action: LeadsBroadcastAction;
  fetchFn?: typeof fetch;
  supabaseUrl?: string;
  serviceRoleKey?: string;
}

export interface BroadcastLeadsResult {
  sent: boolean;
  status?: number;
}

/**
 * Publishes a zero-PII change signal to the private 'admin-leads' Realtime
 * broadcast channel using the server-only service_role key.
 * Failures are logged safely and never invalidate a committed DB mutation.
 */
export async function broadcastLeadsChanged(
  options: BroadcastLeadsChangedOptions
): Promise<BroadcastLeadsResult> {
  try {
    const supabaseUrl = formatSupabaseUrl(
      options.supabaseUrl ?? process.env.NEXT_PUBLIC_SUPABASE_URL
    );
    const serviceRoleKey =
      options.serviceRoleKey ?? process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

    if (!supabaseUrl || !serviceRoleKey) {
      return { sent: false };
    }

    const fetchImpl = options.fetchFn ?? fetch;
    const response = await fetchImpl(`${supabaseUrl}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messages: [
          {
            topic: "admin-leads",
            event: "leads_changed",
            private: true,
            payload: {
              action: options.action,
              eventId: randomUUID(),
              timestamp: new Date().toISOString(),
            },
          },
        ],
      }),
    });

    if (!response.ok) {
      console.error("[broadcastLeadsChanged] Realtime broadcast rejected:", {
        action: options.action,
        status: response.status,
      });
      return { sent: false, status: response.status };
    }

    return { sent: true, status: response.status };
  } catch (err) {
    console.error("[broadcastLeadsChanged] Broadcast failed:", {
      action: options.action,
      name: err instanceof Error ? err.name : "BroadcastError",
    });
    return { sent: false };
  }
}
