export const CONVERSATIONAL_SERVICES = [
  "Social Media Management & Marketing",
  "AI Agents & Automation",
  "Paid Advertising",
  "Google Business Profile Management",
  "Search Engine Optimization",
  "Custom Web Development",
  "Not sure yet",
] as const;

export type ConversationalService = (typeof CONVERSATIONAL_SERVICES)[number];

export const LEGACY_DISCIPLINES = [
  "AI Agents",
  "Paid Ad Management",
  "SEO Management",
  "Creative Production",
] as const;

export const ALLOWED_DISCIPLINES = [
  ...CONVERSATIONAL_SERVICES,
  ...LEGACY_DISCIPLINES,
] as const;

export type AllowedDiscipline = (typeof ALLOWED_DISCIPLINES)[number];

export const BUSINESS_INDUSTRIES = [
  "Healthcare / Clinic / Hospital",
  "Real Estate",
  "Jewellery",
  "Retail & E-commerce",
  "Professional Services",
  "Other",
] as const;

export type BusinessIndustry = (typeof BUSINESS_INDUSTRIES)[number];

export const PROJECT_TIMELINES = [
  "As soon as possible",
  "Within 30 days",
  "Within 1–3 months",
  "Just exploring",
] as const;

export type ProjectTimeline = (typeof PROJECT_TIMELINES)[number];

export const PRIVACY_NOTICE_VERSION = "v1-2026-12" as const;

export type LeadStatus = "new" | "contacted" | "archived";

export interface LeadRecord {
  id: string;
  full_name: string;
  organization: string | null;
  email: string | null;
  phone: string | null;
  disciplines: string[];
  industry: string | null;
  timeline: string | null;
  details: string | null;
  source_path: string | null;
  submission_id: string | null;
  privacy_notice_version: string | null;
  privacy_acknowledged_at: string | null;
  status: LeadStatus;
  created_at: string;
}

export interface LeadInput {
  full_name: string;
  organization?: string | null;
  email?: string | null;
  phone?: string | null;
  country_code?: string | null;
  disciplines: string[];
  industry?: string | null;
  timeline?: string | null;
  details?: string | null;
  source_path?: string | null;
  submission_id?: string | null;
  privacy_acknowledged?: boolean;
  website?: string;
  turnstileToken?: string;
}

export type LeadFilterStatus = "all" | LeadStatus;

export interface LeadActionResult {
  success: boolean;
  error?: string;
  lead?: LeadRecord;
}

export interface AdminLeadsSummary {
  leads: LeadRecord[];
  newCount: number;
}
