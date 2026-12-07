"use server";

import { processLeadSubmission } from "@/lib/leads/submitLead";
import { LeadInput, LeadActionResult } from "@/types/lead";

export async function submitLeadAction(
  data: LeadInput
): Promise<LeadActionResult> {
  return processLeadSubmission(data);
}
