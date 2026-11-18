// User Types
export interface User {
  id: string;
  email: string;
  full_name: string;
  role: "admin" | "manager" | "staff";
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface LoginResponse {
  user: User;
  token: {
    access_token: string;
    token_type: string;
    expires_in: number;
  };
}

// Telegram Types
export interface TelegramAccount {
  id: string;
  staff_id: string;
  name: string;
  phone_masked: string;
  username: string | null;
  telegram_user_id: number | null;
  status: "active" | "logged_out" | "restricted" | "flood_wait" | "error";
  status_message: string | null;
  flood_wait_until: string | null;
  last_active_at: string | null;
  connected_at: string;
  has_active_session: boolean;
  can_manage_groups: boolean;
  created_at: string;
  updated_at: string;
}

// Group Types
export interface TelegramGroup {
  id: string;
  telegram_account_id: string;
  account_name: string | null;
  name: string;
  username: string | null;
  telegram_group_id: number;
  type: "group" | "supergroup" | "channel";
  purpose: "source" | "destination" | "both";
  member_count: number | null;
  description: string | null;
  is_verified: boolean;
  last_fetched_at: string | null;
  imported_count: number;
  members_hidden?: boolean;
  company_owned?: boolean;
  created_at: string;
}

export interface ResolvedGroupResponse {
  id: string;
  telegram_account_id: string;
  name: string;
  username: string | null;
  telegram_group_id: number;
  type: "group" | "supergroup" | "channel";
  purpose: "source" | "destination" | "both";
  member_count: number | null;
  description: string | null;
  is_verified: boolean;
  is_new: boolean;
}

// Lead Types
export type LeadStatus =
  | "new"
  | "contacted"
  | "interested"
  | "follow_up"
  | "customer"
  | "not_interested"
  | "blocked"
  | "archived";

export interface Tag {
  id: string;
  name: string;
  color: string;
  description: string | null;
}

export interface Lead {
  id: string;
  staff_id: string | null;
  staff_name: string | null;
  telegram_account_id: string | null;
  telegram_user_id: number;
  first_name: string | null;
  last_name: string | null;
  username: string | null;
  phone: string | null;
  has_phone: boolean;
  is_bot: boolean;
  is_verified: boolean;
  is_premium: boolean;
  status: LeadStatus;
  lead_score: number;
  last_active?: string | null;
  last_contacted_at: string | null;
  last_interaction_at: string | null;
  telegram_contact_status: string;
  company_group_status: string;
  tags: Tag[];
  source_groups: string[];
  created_at: string;
  updated_at: string;
}

export interface LeadNote {
  id: string;
  lead_id: string;
  staff_id: string;
  staff_name: string | null;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface LeadActivity {
  id: string;
  lead_id: string;
  staff_id: string | null;
  staff_name: string | null;
  action: string;
  details: {
    note_preview?: string;
    new_status?: string;
    old_status?: string;
    follow_up_id?: string;
    assigned_to?: string;
    [key: string]: unknown;
  } | null;
  created_at: string;
}

export interface FollowUp {
  id: string;
  lead_id: string;
  lead_name: string | null;
  staff_id: string;
  staff_name: string | null;
  scheduled_at: string;
  reason: string;
  status: "upcoming" | "due_today" | "completed" | "overdue" | "cancelled";
  completed_at: string | null;
  notes: string | null;
  created_at: string;
}

// Job Types
export interface Job {
  id: string;
  job_type: "import_members" | "add_contacts" | "invite_to_group" | "send_messages";
  status: "queued" | "running" | "completed" | "failed" | "paused" | "cancelled";
  total_items: number;
  processed_items: number;
  successful_items: number;
  failed_items: number;
  skipped_items: number;
  progress_percent: number;
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface InviteResult {
  success: boolean;
  result: string;
  invite_method: string;
  message: string;
}

// Team Types
export interface TeamMember {
  id: string;
  full_name: string;
  username: string;
  role: "admin" | "manager" | "staff";
  is_active: boolean;
}

export interface Team {
  id: string;
  name: string;
  description: string | null;
  members: TeamMember[];
  member_count: number;
  created_at: string;
  updated_at: string;
}

// Promotion Types
export type PromotionMediaType = "image" | "audio" | "video" | "document";

export interface PromotionMedia {
  id: string;
  url: string;
  original_name: string;
  mime_type: string;
  file_size: number | null;
  media_type: PromotionMediaType;
  position: number;
}

export interface Promotion {
  id: string;
  name: string;
  caption: string | null;
  is_active: boolean;
  sent_count: number;
  created_at: string;
  updated_at: string;
  media: PromotionMedia[];
}
