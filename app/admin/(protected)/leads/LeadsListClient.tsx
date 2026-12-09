"use client";

import React, { useEffect, useRef, useState } from "react";
import { LeadRecord, LeadStatus, LeadFilterStatus } from "@/types/lead";
import { updateLeadStatusAction, deleteLeadAction } from "./actions";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { useAdminRealtime } from "@/components/admin/AdminRealtimeProvider";

interface LeadsListClientProps {
  initialLeads: LeadRecord[];
  canDelete?: boolean;
  initialSelectedId?: string;
}

export function LeadsListClient({
  initialLeads,
  canDelete = true,
  initialSelectedId,
}: LeadsListClientProps) {
  const realtime = useAdminRealtime();
  const [fallbackLeads, setFallbackLeads] = useState<LeadRecord[]>(initialLeads);
  const [filter, setFilter] = useState<LeadFilterStatus>("all");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(
    initialSelectedId ?? null
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const detailDialogRef = useRef<HTMLDivElement>(null);

  const leads = realtime?.leads ?? fallbackLeads;
  const highlightedIds = realtime?.highlightedIds ?? [];

  const applyLeadsUpdate = (updater: (prev: LeadRecord[]) => LeadRecord[]) => {
    if (realtime) {
      realtime.setLocalLeads(updater);
    } else {
      setFallbackLeads(updater);
    }
  };

  useEffect(() => {
    if (!selectedLeadId) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedLeadId(null);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [selectedLeadId]);

  const newCount = leads.filter((l) => l.status === "new").length;
  const contactedCount = leads.filter((l) => l.status === "contacted").length;
  const archivedCount = leads.filter((l) => l.status === "archived").length;

  const filteredLeads = leads.filter((l) => {
    if (filter === "all") return true;
    return l.status === filter;
  });

  const selectedLead = selectedLeadId
    ? leads.find((l) => l.id === selectedLeadId) ?? null
    : null;

  const handleStatusChange = async (id: string, newStatus: LeadStatus) => {
    try {
      setActionError(null);
      setActionSuccess(null);
      setUpdatingId(id);

      const res = await updateLeadStatusAction(id, newStatus);
      if (!res.success) {
        setActionError(res.error || "Failed to update lead status.");
        return;
      }

      applyLeadsUpdate((prev) =>
        prev.map((l) => (l.id === id ? { ...l, status: newStatus } : l))
      );
      setActionSuccess(`Lead status updated to ${newStatus.toUpperCase()}.`);
    } catch {
      setActionError("Unexpected failure while updating lead status.");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      setActionError(null);
      setActionSuccess(null);
      setDeletingId(id);

      const res = await deleteLeadAction(id);
      if (!res.success) {
        setActionError(res.error || "Failed to delete lead.");
        setConfirmDeleteId(null);
        return;
      }

      applyLeadsUpdate((prev) => prev.filter((l) => l.id !== id));
      if (selectedLeadId === id) setSelectedLeadId(null);
      setConfirmDeleteId(null);
      setActionSuccess("Lead record permanently removed.");
    } catch {
      setActionError("Unexpected failure while deleting lead.");
    } finally {
      setDeletingId(null);
    }
  };

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

  return (
    <div className="flex flex-col gap-8">
      {/* Feedback Messages */}
      {actionError && (
        <AlertBanner
          variant="error"
          tone="tinted"
          dismissStyle="text"
          message={actionError}
          onDismiss={() => setActionError(null)}
        />
      )}

      {actionSuccess && (
        <AlertBanner
          variant="status"
          tone="tinted"
          dismissStyle="text"
          message={actionSuccess}
          onDismiss={() => setActionSuccess(null)}
        />
      )}

      {/* Filter Tabs Matrix */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#262626] pb-4">
        <button
          type="button"
          onClick={() => setFilter("all")}
          className={`px-4 py-2 min-h-[44px] font-label-mono text-xs uppercase tracking-wider transition-colors border cursor-pointer ${
            filter === "all"
              ? "border-primary bg-primary text-white font-bold"
              : "border-[#262626] bg-black text-paper-dim hover:text-white hover:border-[#6b6b6b]"
          }`}
        >
          ALL LEADS ({leads.length})
        </button>

        <button
          type="button"
          onClick={() => setFilter("new")}
          className={`px-4 py-2 min-h-[44px] font-label-mono text-xs uppercase tracking-wider transition-colors border cursor-pointer ${
            filter === "new"
              ? "border-primary bg-primary text-white font-bold"
              : "border-[#262626] bg-black text-paper-dim hover:text-white hover:border-[#6b6b6b]"
          }`}
        >
          NEW ({newCount})
        </button>

        <button
          type="button"
          onClick={() => setFilter("contacted")}
          className={`px-4 py-2 min-h-[44px] font-label-mono text-xs uppercase tracking-wider transition-colors border cursor-pointer ${
            filter === "contacted"
              ? "border-primary bg-primary text-white font-bold"
              : "border-[#262626] bg-black text-paper-dim hover:text-white hover:border-[#6b6b6b]"
          }`}
        >
          CONTACTED ({contactedCount})
        </button>

        <button
          type="button"
          onClick={() => setFilter("archived")}
          className={`px-4 py-2 min-h-[44px] font-label-mono text-xs uppercase tracking-wider transition-colors border cursor-pointer ${
            filter === "archived"
              ? "border-primary bg-primary text-white font-bold"
              : "border-[#262626] bg-black text-paper-dim hover:text-white hover:border-[#6b6b6b]"
          }`}
        >
          ARCHIVED ({archivedCount})
        </button>
      </div>

      {/* Leads Matrix */}
      {filteredLeads.length === 0 ? (
        <div className="border border-[#262626] bg-surface-container-low p-12 text-center">
          <p className="font-label-mono text-sm text-paper-dim uppercase tracking-widest m-0">
            {filter === "all"
              ? "No client enquiries have been recorded yet."
              : `No leads currently classified under "${filter.toUpperCase()}".`}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {filteredLeads.map((lead) => {
            const isUpdating = updatingId === lead.id;
            const isDeleting = deletingId === lead.id;
            const isConfirming = confirmDeleteId === lead.id;
            const isNewStatus = lead.status === "new";
            const isRecentlyArrived = highlightedIds.includes(lead.id);

            const cleanOrg = lead.organization?.trim() || null;
            const cleanEmail = lead.email?.trim() || null;
            const cleanPhone = lead.phone?.trim() || null;
            const cleanDetails = lead.details?.trim() || null;
            const cleanIndustry = lead.industry?.trim() || null;
            const cleanTimeline = lead.timeline?.trim() || null;
            const cleanSourcePath = lead.source_path?.trim() || null;

            return (
              <div
                key={lead.id}
                data-testid={`lead-card-${lead.id}`}
                className={`border p-6 md:p-8 flex flex-col gap-6 transition-colors ${
                  isNewStatus
                    ? "border-l-4 border-l-primary border-[#3a1820] bg-[#0d0709] hover:border-primary/80"
                    : "border-[#262626] bg-surface-container-low hover:border-[#444]"
                }`}
              >
                {/* Header Row: Name, Organization, Contact, Status, Date */}
                <div className="border-b border-[#262626] pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-3 flex-wrap">
                      <h3 className="font-headline-md text-xl md:text-2xl uppercase text-white font-bold tracking-tight m-0">
                        {lead.full_name}
                      </h3>
                      {cleanOrg && (
                        <span className="font-label-mono text-xs uppercase tracking-wider text-paper-dim border border-[#262626] px-2 py-0.5">
                          {cleanOrg}
                        </span>
                      )}
                      {isRecentlyArrived && (
                        <span className="font-label-mono text-[10px] uppercase tracking-widest bg-primary text-white px-2 py-0.5 font-bold">
                          JUST RECEIVED
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-4">
                      {cleanPhone && (
                        <a
                          href={`tel:${cleanPhone}`}
                          className="font-label-mono text-xs uppercase text-white hover:text-primary-text transition-colors tracking-wider"
                        >
                          {cleanPhone} ↗
                        </a>
                      )}
                      {cleanEmail && (
                        <a
                          href={`mailto:${cleanEmail}`}
                          className="font-label-mono text-xs uppercase text-paper-dim hover:text-primary-text transition-colors tracking-wider"
                        >
                          {cleanEmail} ↗
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 flex-wrap">
                    <span
                      className={`font-label-mono text-[11px] uppercase tracking-widest px-3 py-1 font-bold border ${
                        isNewStatus
                          ? "border-primary bg-[#1f0d14] text-primary-text"
                          : lead.status === "contacted"
                          ? "border-white bg-black text-white"
                          : "border-[#444] bg-black text-[#8a8a8a]"
                      }`}
                    >
                      ● {lead.status.toUpperCase()}
                    </span>

                    <span className="font-label-mono text-xs text-[#9a9a9a] uppercase tracking-wider">
                      {formatDate(lead.created_at)}
                    </span>

                    <button
                      type="button"
                      onClick={() => setSelectedLeadId(lead.id)}
                      className="min-h-[36px] px-3 border border-[#262626] hover:border-white font-label-mono text-[11px] uppercase tracking-wider text-paper-dim hover:text-white transition-colors cursor-pointer"
                    >
                      VIEW DETAILS
                    </button>
                  </div>
                </div>

                {/* Metadata Badges: Industry, Timeline, Source Page */}
                {(cleanIndustry || cleanTimeline || cleanSourcePath) && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {cleanIndustry && (
                      <div className="border border-[#1e1e1e] bg-black px-3 py-2">
                        <span className="font-label-mono text-[10px] text-paper-dim uppercase tracking-wider block">
                          INDUSTRY
                        </span>
                        <span className="font-body-sm text-xs text-white">
                          {cleanIndustry}
                        </span>
                      </div>
                    )}
                    {cleanTimeline && (
                      <div className="border border-[#1e1e1e] bg-black px-3 py-2">
                        <span className="font-label-mono text-[10px] text-paper-dim uppercase tracking-wider block">
                          TIMELINE
                        </span>
                        <span className="font-body-sm text-xs text-white">
                          {cleanTimeline}
                        </span>
                      </div>
                    )}
                    {cleanSourcePath && (
                      <div className="border border-[#1e1e1e] bg-black px-3 py-2">
                        <span className="font-label-mono text-[10px] text-paper-dim uppercase tracking-wider block">
                          SOURCE PAGE
                        </span>
                        <span className="font-label-mono text-xs text-white">
                          {cleanSourcePath}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Selected Services */}
                {lead.disciplines && lead.disciplines.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <span className="font-label-mono text-[10px] text-paper-dim uppercase tracking-wider">
                      SERVICES REQUESTED:
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {lead.disciplines.map((disc) => (
                        <span
                          key={disc}
                          className="font-label-mono text-xs uppercase tracking-wider border border-[#262626] bg-black px-3 py-1 text-white"
                        >
                          {disc}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Project Details (rendered only when non-empty) */}
                {cleanDetails && (
                  <div className="border border-[#1e1e1e] bg-black p-4">
                    <span className="font-label-mono text-[10px] text-paper-dim uppercase tracking-wider block mb-2">
                      PROJECT REQUIREMENTS &amp; OVERVIEW:
                    </span>
                    <p className="font-body-md text-sm text-paper-dim leading-relaxed whitespace-pre-wrap m-0">
                      {cleanDetails}
                    </p>
                  </div>
                )}

                {/* Footer Controls: Status Transition & Delete */}
                <div className="border-t border-[#262626] pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-label-mono text-[11px] text-paper-dim uppercase tracking-wider mr-1">
                      UPDATE STATUS:
                    </span>
                    {(["new", "contacted", "archived"] as LeadStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => handleStatusChange(lead.id, st)}
                        disabled={isUpdating || lead.status === st}
                        className={`min-h-[36px] font-label-mono text-xs uppercase tracking-wider px-3 py-1.5 border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                          lead.status === st
                            ? "border-primary bg-primary text-white font-bold opacity-100"
                            : "border-[#262626] bg-black text-paper-dim hover:border-white hover:text-white disabled:opacity-30"
                        }`}
                      >
                        {isUpdating && lead.status !== st ? "..." : st.toUpperCase()}
                      </button>
                    ))}
                  </div>

                  {canDelete && (
                    <div className="flex items-center gap-2">
                      {isConfirming ? (
                        <div className="flex items-center gap-2">
                          <span className="font-label-mono text-xs text-primary-text font-bold uppercase">
                            CONFIRM DELETE?
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDelete(lead.id)}
                            disabled={isDeleting}
                            className="min-h-[36px] border border-primary bg-primary hover:bg-white hover:text-black text-white px-3 py-1 font-label-mono text-xs uppercase tracking-wider font-bold transition-colors cursor-pointer"
                          >
                            {isDeleting ? "DELETING..." : "YES, DELETE"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            disabled={isDeleting}
                            className="min-h-[36px] border border-[#262626] text-paper-dim hover:text-white px-3 py-1 font-label-mono text-xs uppercase tracking-wider transition-colors cursor-pointer"
                          >
                            CANCEL
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(lead.id)}
                          className="min-h-[36px] font-label-mono text-xs text-[#8a8a8a] hover:text-primary-text uppercase tracking-wider px-2 py-1 transition-colors cursor-pointer"
                        >
                          DELETE RECORD
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Lead Details Modal (does NOT mutate status on open) */}
      {selectedLead && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-end md:items-center justify-center p-0 md:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedLeadId(null);
          }}
        >
          <div
            ref={detailDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="lead-detail-modal-title"
            className="w-full md:max-w-2xl max-h-[90dvh] overflow-y-auto bg-black border-t md:border border-[#262626] p-6 md:p-8 space-y-6"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#262626] pb-4">
              <div>
                <span className="font-label-mono text-[10px] uppercase tracking-widest text-primary-text font-bold block mb-1">
                  ENQUIRY DETAILS · {selectedLead.status.toUpperCase()}
                </span>
                <h2
                  id="lead-detail-modal-title"
                  className="font-headline-md text-2xl uppercase text-white font-bold m-0"
                >
                  {selectedLead.full_name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLeadId(null)}
                aria-label="Close enquiry details"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center border border-[#262626] text-paper-dim hover:text-white hover:border-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm m-0">
              {selectedLead.phone?.trim() && (
                <div>
                  <dt className="font-label-mono text-[10px] text-paper-dim uppercase">PHONE</dt>
                  <dd className="m-0 text-white font-label-mono mt-1">{selectedLead.phone}</dd>
                </div>
              )}
              {selectedLead.email?.trim() && (
                <div>
                  <dt className="font-label-mono text-[10px] text-paper-dim uppercase">EMAIL</dt>
                  <dd className="m-0 text-white font-label-mono mt-1">{selectedLead.email}</dd>
                </div>
              )}
              {selectedLead.organization?.trim() && (
                <div>
                  <dt className="font-label-mono text-[10px] text-paper-dim uppercase">BUSINESS</dt>
                  <dd className="m-0 text-white mt-1">{selectedLead.organization}</dd>
                </div>
              )}
              {selectedLead.industry?.trim() && (
                <div>
                  <dt className="font-label-mono text-[10px] text-paper-dim uppercase">INDUSTRY</dt>
                  <dd className="m-0 text-white mt-1">{selectedLead.industry}</dd>
                </div>
              )}
              {selectedLead.timeline?.trim() && (
                <div>
                  <dt className="font-label-mono text-[10px] text-paper-dim uppercase">TIMELINE</dt>
                  <dd className="m-0 text-white mt-1">{selectedLead.timeline}</dd>
                </div>
              )}
              {selectedLead.source_path?.trim() && (
                <div>
                  <dt className="font-label-mono text-[10px] text-paper-dim uppercase">SOURCE PAGE</dt>
                  <dd className="m-0 text-white font-label-mono mt-1">{selectedLead.source_path}</dd>
                </div>
              )}
              <div>
                <dt className="font-label-mono text-[10px] text-paper-dim uppercase">SUBMITTED</dt>
                <dd className="m-0 text-white font-label-mono mt-1">
                  {formatDate(selectedLead.created_at)}
                </dd>
              </div>
            </dl>

            {selectedLead.disciplines && selectedLead.disciplines.length > 0 && (
              <div>
                <span className="font-label-mono text-[10px] text-paper-dim uppercase block mb-2">
                  SERVICES
                </span>
                <div className="flex flex-wrap gap-2">
                  {selectedLead.disciplines.map((d) => (
                    <span
                      key={d}
                      className="font-label-mono text-xs uppercase border border-[#262626] px-2.5 py-1 text-white"
                    >
                      {d}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {selectedLead.details?.trim() && (
              <div className="border border-[#262626] bg-surface-container-low p-4">
                <span className="font-label-mono text-[10px] text-paper-dim uppercase block mb-2">
                  PROJECT REQUIREMENTS
                </span>
                <p className="m-0 text-sm text-paper-dim whitespace-pre-wrap leading-relaxed">
                  {selectedLead.details}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
