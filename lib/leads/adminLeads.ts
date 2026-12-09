import { verifyAdminAuth } from "../supabase/auth.ts";
import { isValidUuid } from "../security/validation.ts";
import type { AdminLeadsSummary, LeadRecord, LeadStatus } from "../../types/lead.ts";
import {
  broadcastLeadsChanged,
  type BroadcastLeadsChangedOptions,
  type BroadcastLeadsResult,
} from "./realtimeBroadcast.ts";

export const VALID_LEAD_STATUSES: LeadStatus[] = ["new", "contacted", "archived"];

export interface AdminLeadDeps {
  verifyAuth?: typeof verifyAdminAuth;
  broadcastLeads?: (
    opts: BroadcastLeadsChangedOptions
  ) => Promise<BroadcastLeadsResult>;
}

export async function getAdminLeadsSummary(
  deps: AdminLeadDeps = {}
): Promise<AdminLeadsSummary> {
  const verifyFn = deps.verifyAuth ?? verifyAdminAuth;
  const { supabase } = await verifyFn();

  const { data, error } = await supabase
    .from("leads")
    .select("*")
    .order("created_at", { ascending: false });

  if (error || !data) {
    throw new Error("Unable to retrieve leads.");
  }

  const leads = data as LeadRecord[];
  const newCount = leads.filter((l) => l.status === "new").length;
  return { leads, newCount };
}

export async function updateAdminLeadStatus(
  id: string,
  status: LeadStatus,
  deps: AdminLeadDeps = {}
): Promise<{ success: boolean; error?: string }> {
  try {
    const verifyFn = deps.verifyAuth ?? verifyAdminAuth;
    const { supabase } = await verifyFn();

    if (!isValidUuid(id) || !status || !VALID_LEAD_STATUSES.includes(status)) {
      return { success: false, error: "Invalid status or lead identifier." };
    }

    const { error } = await supabase
      .from("leads")
      .update({ status })
      .eq("id", id);

    if (error) {
      console.error("[updateLeadStatusAction] Failed to update lead:", {
        leadId: id,
        code: (error as { code?: string }).code || "unknown",
      });
      return { success: false, error: "Unable to update lead status." };
    }

    const broadcastFn = deps.broadcastLeads ?? broadcastLeadsChanged;
    await broadcastFn({ action: "updated" });

    return { success: true };
  } catch (err: unknown) {
    const message =
      err instanceof Error && err.message.startsWith("UNAUTHORIZED:")
        ? err.message
        : "Unable to update lead status.";
    return { success: false, error: message };
  }
}

export async function deleteAdminLead(
  id: string,
  deps: AdminLeadDeps = {}
): Promise<{ success: boolean; error?: string }> {
  try {
    const verifyFn = deps.verifyAuth ?? verifyAdminAuth;
    const { supabase } = await verifyFn({ requiredRole: "admin" });

    if (!isValidUuid(id)) {
      return { success: false, error: "Valid lead identifier is required." };
    }

    const { data: deletedLead, error } = await supabase
      .from("leads")
      .delete()
      .eq("id", id)
      .select("id");

    if (error) {
      console.error("[deleteLeadAction] Failed to delete lead:", {
        leadId: id,
        code: (error as { code?: string }).code || "unknown",
      });
      return { success: false, error: "Unable to delete lead record." };
    }

    if (!deletedLead || deletedLead.length === 0) {
      return {
        success: false,
        error: "Lead record could not be deleted or was not found.",
      };
    }

    const broadcastFn = deps.broadcastLeads ?? broadcastLeadsChanged;
    await broadcastFn({ action: "deleted" });

    return { success: true };
  } catch (err: unknown) {
    const message =
      err instanceof Error && err.message.startsWith("UNAUTHORIZED:")
        ? err.message
        : "Unable to delete lead record.";
    return { success: false, error: message };
  }
}
