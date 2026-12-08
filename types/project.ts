import { AspectRatio, AssetType, PlatformType } from "./homepage";

export interface ProjectRecord {
  id: string;
  title: string;
  slug: string;
  client: string;
  year: string | number | null;
  discipline: string;
  asset_type: AssetType | string;
  platform: PlatformType | string;
  aspect_ratio: AspectRatio | string;
  description: string | null;
  cover_path: string | null;
  cover_storage_provider?: "supabase" | "cloudinary" | null;
  published: boolean;
  is_featured?: boolean;
  featured_order?: number | null;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type ProjectInput = {
  title: string;
  slug: string;
  client: string;
  year: string;
  discipline: string;
  asset_type: AssetType | string;
  platform: PlatformType | string;
  aspect_ratio: AspectRatio | string;
  description?: string | null;
  cover_path?: string | null;
  cover_storage_provider?: "supabase" | "cloudinary" | null;
  published: boolean;
  is_featured?: boolean;
  featured_order?: number | null;
};

export type ProjectFilterStatus = "all" | "published" | "draft";

export type MediaType = "image" | "video";

export interface MediaRecord {
  id: string;
  project_id: string;
  type: MediaType;
  storage_path: string;
  storage_provider?: "supabase" | "cloudinary";
  file_size?: number | null;
  alt_text: string | null;
  sort_order: number;
  created_at?: string;
  signedUrl?: string | null;
}
