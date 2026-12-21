export type UserRole = 'user' | 'admin';
export type ThemeMode = 'dark' | 'light';
export type MessageStatus = 'sent' | 'delivered' | 'read';
export type AppTab = 'chats' | 'new-chat' | 'profile' | 'admin';

export interface Profile {
  id: string;
  username: string;
  role: UserRole;
  avatar_color: string;
  is_blocked: boolean;
  last_seen: string;
  created_at: string;
}

export interface ConversationSummary {
  conversation_id: string;
  updated_at: string;
  peer_id: string;
  peer_username: string;
  peer_avatar_color: string;
  peer_last_seen: string;
  peer_is_blocked: boolean;
  blocked_by_me: boolean;
  has_blocked_me: boolean;
  last_message_id: string | null;
  last_message_sender_id: string | null;
  last_message_content: string | null;
  last_message_has_image: boolean;
  last_message_status: MessageStatus | null;
  last_message_deleted_for_everyone: boolean;
  last_message_created_at: string | null;
  unread_count: number;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string | null;
  image_path: string | null;
  image_mime: string | null;
  status: MessageStatus;
  deleted_for: string[];
  deleted_for_everyone: boolean;
  created_at: string;
}

export interface Announcement {
  id: string;
  author_id: string;
  title: string;
  body: string;
  created_at: string;
}

export interface AdminStats {
  total_users: number;
  messages_today: number;
  active_users: number;
  blocked_users: number;
  open_reports: number;
}

export interface AdminUserRow {
  id: string;
  username: string;
  role: UserRole;
  avatar_color: string;
  is_blocked: boolean;
  last_seen: string;
  created_at: string;
}

export interface AdminReportRow {
  id: string;
  reporter_username: string;
  reported_user_id: string;
  reported_username: string;
  message_id: string | null;
  message_content: string | null;
  message_image_path: string | null;
  message_deleted: boolean;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  created_at: string;
}

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}
