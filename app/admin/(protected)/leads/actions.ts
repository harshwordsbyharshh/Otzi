"use server";

import { revalidatePath } from "next/cache";
import { verifyAdminAuth } from "@/lib/supabase/auth";
import { isValidUuid } from "@/lib/security/validation";
import { LeadStatus } from "@/types/lead";

const VALID_STATUSES: LeadStatus[] = ["new", "contacted", "archived"];

export async function updateLeadStatusAction(
  id: string,
  status: LeadStatus
): Promise<{ success: boolean; error?: string }> {
  try {
    const { supabase } = await verifyAdminAuth();

    if (!isValidUuid(id) || !status || !VALID_STATUSES.includes(status)) {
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

    revalidatePath("/admin/leads");
    revalidatePath("/admin/dashboard");

    return { success: true };
  } catch (err: unknown) {
    const message =
      err instanceof Error && err.message.startsWith("UNAUTHORIZED:")
        ? err.message
        : "Unable to update lead status.";
    return { success: false, error: message };
  }
}

export async function deleteLeadAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { supabase } = await verifyAdminAuth({ requiredRole: "admin" });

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

    revalidatePath("/admin/leads");
    revalidatePath("/admin/dashboard");

    return { success: true };
  } catch (err: unknown) {
    const message =
      err instanceof Error && err.message.startsWith("UNAUTHORIZED:")
        ? err.message
        : "Unable to delete lead record.";
    return { success: false, error: message };
  }
}
