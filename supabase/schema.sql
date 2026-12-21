-- ============================================================================
-- CIPHER PRIVATE CHAT - COMPLETE SUPABASE SCHEMA, FUNCTIONS, TRIGGERS & RLS
-- Paste this entire file into the Supabase SQL Editor and run once.
-- ============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. CONFIGURATION (Easy to customize prefix & admin number)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.cipher_config (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id = TRUE),
  username_prefix TEXT NOT NULL DEFAULT 'DRX',
  admin_number INTEGER NOT NULL DEFAULT 0 CHECK (admin_number >= 0),
  rate_limit_max_messages INTEGER NOT NULL DEFAULT 20 CHECK (rate_limit_max_messages > 0),
  rate_limit_window_seconds INTEGER NOT NULL DEFAULT 10 CHECK (rate_limit_window_seconds > 0)
);

-- Edit 'DRX' or 0 below if you want a custom prefix or reserved admin number.
INSERT INTO public.cipher_config (
  id,
  username_prefix,
  admin_number,
  rate_limit_max_messages,
  rate_limit_window_seconds
)
VALUES (TRUE, 'DRX', 0, 20, 10)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.cipher_config ENABLE ROW LEVEL SECURITY;
-- No policies on cipher_config: only SECURITY DEFINER functions and DB owners can access it.

-- Sequential counter for auto-generated handles (DRX-001, DRX-002, ... DRX-1000)
CREATE SEQUENCE IF NOT EXISTS public.username_seq
  START WITH 1
  INCREMENT BY 1
  NO MAXVALUE
  CACHE 1;

CREATE OR REPLACE FUNCTION public.format_username(p_prefix TEXT, p_num INTEGER)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT UPPER(TRIM(p_prefix)) || '-' || CASE
    WHEN p_num < 1000 THEN LPAD(p_num::TEXT, 3, '0')
    ELSE p_num::TEXT
  END;
$$;

-- ============================================================================
-- 2. CORE TABLES
-- ============================================================================

-- Profiles (never stores email; email remains private inside auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  avatar_color TEXT NOT NULL DEFAULT '#8B5CF6',
  is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1-to-1 Conversations
CREATE TABLE IF NOT EXISTS public.conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  direct_pair_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Conversation Members
CREATE TABLE IF NOT EXISTS public.conversation_members (
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  last_read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (conversation_id, user_id)
);

-- Messages
CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT CHECK (content IS NULL OR char_length(content) <= 2000),
  image_path TEXT,
  image_mime TEXT CHECK (image_mime IS NULL OR image_mime IN ('image/jpeg', 'image/png', 'image/webp')),
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'delivered', 'read')),
  deleted_for UUID[] NOT NULL DEFAULT '{}',
  deleted_for_everyone BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT messages_non_empty CHECK (
    deleted_for_everyone = TRUE
    OR (content IS NOT NULL AND char_length(trim(content)) > 0)
    OR image_path IS NOT NULL
  )
);

-- User-to-User Blocks
CREATE TABLE IF NOT EXISTS public.blocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT blocks_distinct_users CHECK (blocker_id <> blocked_id),
  UNIQUE (blocker_id, blocked_id)
);

-- Abuse / Moderation Reports
CREATE TABLE IF NOT EXISTS public.reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reported_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  message_id UUID REFERENCES public.messages(id) ON DELETE SET NULL,
  reason TEXT NOT NULL CHECK (char_length(trim(reason)) BETWEEN 3 AND 500),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Global Admin Announcements
CREATE TABLE IF NOT EXISTS public.announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 120),
  body TEXT NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. INDEXES
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON public.messages(conversation_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_messages_sender_created
  ON public.messages(sender_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_conversation_members_user
  ON public.conversation_members(user_id);

CREATE INDEX IF NOT EXISTS idx_profiles_username
  ON public.profiles(username);

CREATE INDEX IF NOT EXISTS idx_blocks_pair
  ON public.blocks(blocker_id, blocked_id);

CREATE INDEX IF NOT EXISTS idx_reports_status_created
  ON public.reports(status, created_at DESC);

-- ============================================================================
-- 4. SECURITY HELPER FUNCTIONS (SECURITY DEFINER + search_path = '')
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
      AND is_blocked = FALSE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_conversation_member(p_conversation_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversation_members
    WHERE conversation_id = p_conversation_id
      AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_user_blocked_global(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (SELECT is_blocked FROM public.profiles WHERE id = p_user_id),
    TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.conversation_has_block(p_conversation_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversation_members cm1
    JOIN public.conversation_members cm2
      ON cm1.conversation_id = cm2.conversation_id
     AND cm1.user_id <> cm2.user_id
    JOIN public.blocks b
      ON (b.blocker_id = cm1.user_id AND b.blocked_id = cm2.user_id)
      OR (b.blocker_id = cm2.user_id AND b.blocked_id = cm1.user_id)
    WHERE cm1.conversation_id = p_conversation_id
  );
$$;

-- ============================================================================
-- 5. TRIGGERS: AUTO-USERNAME, IMMUTABLE PROFILE FIELDS, RATE LIMITING
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_prefix TEXT;
  v_admin_num INTEGER;
  v_seq_num BIGINT;
  v_username TEXT;
  v_palette TEXT[] := ARRAY[
    '#8B5CF6', '#EC4899', '#6366F1', '#D946EF',
    '#0EA5E9', '#10B981', '#F59E0B', '#F43F5E',
    '#14B8A6', '#A855F7'
  ];
  v_color TEXT;
BEGIN
  SELECT username_prefix, admin_number
    INTO v_prefix, v_admin_num
  FROM public.cipher_config
  WHERE id = TRUE;

  v_prefix := COALESCE(v_prefix, 'DRX');
  v_admin_num := COALESCE(v_admin_num, 0);

  LOOP
    v_seq_num := nextval('public.username_seq');
    EXIT WHEN v_seq_num <> v_admin_num;
  END LOOP;

  v_username := public.format_username(v_prefix, v_seq_num::INTEGER);
  v_color := v_palette[1 + ((v_seq_num - 1) % array_length(v_palette, 1))];

  INSERT INTO public.profiles (id, username, role, avatar_color)
  VALUES (NEW.id, v_username, 'user', v_color);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Enforce username immutability and prevent privilege escalation on profiles
CREATE OR REPLACE FUNCTION public.protect_profile_immutable_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Always block ID or created_at changes
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Cannot modify immutable identity columns';
  END IF;

  -- When executed from an authenticated API request (auth.uid() IS NOT NULL)
  IF auth.uid() IS NOT NULL THEN
    -- Username is strictly immutable for all API callers
    IF NEW.username IS DISTINCT FROM OLD.username THEN
      RAISE EXCEPTION 'Username cannot be changed';
    END IF;

    -- Regular users cannot change role or is_blocked
    IF NOT public.is_admin() THEN
      IF NEW.role IS DISTINCT FROM OLD.role THEN
        RAISE EXCEPTION 'Regular users cannot change their role';
      END IF;
      IF NEW.is_blocked IS DISTINCT FROM OLD.is_blocked THEN
        RAISE EXCEPTION 'Regular users cannot modify block status';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_immutable_fields();

-- Enforce rate limiting (max 20 messages per 10 seconds), block checks, and sanitization
CREATE OR REPLACE FUNCTION public.enforce_message_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_max_msgs INTEGER;
  v_window_sec INTEGER;
  v_recent_count INTEGER;
BEGIN
  -- Verify sender matches caller when coming from API
  IF auth.uid() IS NOT NULL AND NEW.sender_id <> auth.uid() THEN
    RAISE EXCEPTION 'Sender mismatch';
  END IF;

  -- Verify sender is not globally blocked
  IF public.is_user_blocked_global(NEW.sender_id) THEN
    RAISE EXCEPTION 'Account is blocked from sending messages';
  END IF;

  -- Verify sender is a member of the conversation
  IF NOT EXISTS (
    SELECT 1 FROM public.conversation_members
    WHERE conversation_id = NEW.conversation_id AND user_id = NEW.sender_id
  ) THEN
    RAISE EXCEPTION 'Not a member of this conversation';
  END IF;

  -- Verify neither participant blocked the other
  IF public.conversation_has_block(NEW.conversation_id) THEN
    RAISE EXCEPTION 'Cannot send messages in a blocked conversation';
  END IF;

  -- Rate limit check
  SELECT rate_limit_max_messages, rate_limit_window_seconds
    INTO v_max_msgs, v_window_sec
  FROM public.cipher_config
  WHERE id = TRUE;

  v_max_msgs := COALESCE(v_max_msgs, 20);
  v_window_sec := COALESCE(v_window_sec, 10);

  SELECT COUNT(*)
    INTO v_recent_count
  FROM public.messages
  WHERE sender_id = NEW.sender_id
    AND created_at >= NOW() - make_interval(secs => v_window_sec);

  IF v_recent_count >= v_max_msgs THEN
    RAISE EXCEPTION 'Rate limit exceeded: please wait a few seconds before sending more messages';
  END IF;

  -- Sanitize text content (strip null bytes, trim excess outer whitespace, enforce max 2000 chars)
  IF NEW.content IS NOT NULL THEN
    NEW.content := replace(NEW.content, chr(0), '');
    NEW.content := btrim(NEW.content);
    IF char_length(NEW.content) = 0 THEN
      NEW.content := NULL;
    ELSIF char_length(NEW.content) > 2000 THEN
      RAISE EXCEPTION 'Message exceeds maximum length of 2000 characters';
    END IF;
  END IF;

  IF NEW.content IS NULL AND NEW.image_path IS NULL THEN
    RAISE EXCEPTION 'Message must include text or an image';
  END IF;

  -- Reset server-controlled flags on insert
  NEW.status := 'sent';
  NEW.deleted_for := '{}';
  NEW.deleted_for_everyone := FALSE;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_message_guard ON public.messages;
CREATE TRIGGER trg_enforce_message_guard
  BEFORE INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_message_guard();

-- Keep conversations.updated_at in sync when a message arrives
CREATE OR REPLACE FUNCTION public.touch_conversation_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.conversations
  SET updated_at = NEW.created_at
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_touch_conversation ON public.messages;
CREATE TRIGGER trg_touch_conversation
  AFTER INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_conversation_updated_at();

-- Guard message updates so clients cannot alter message text or forge statuses
CREATE OR REPLACE FUNCTION public.guard_message_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NOT public.is_conversation_member(OLD.conversation_id) THEN
    RAISE EXCEPTION 'Not authorized to update this message';
  END IF;

  -- Immutable identity columns
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.conversation_id IS DISTINCT FROM OLD.conversation_id
     OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.image_mime IS DISTINCT FROM OLD.image_mime THEN
    RAISE EXCEPTION 'Cannot modify immutable message metadata';
  END IF;

  -- Non-admins cannot arbitrarily edit message text/image unless deleting for everyone
  IF NEW.deleted_for_everyone IS DISTINCT FROM OLD.deleted_for_everyone THEN
    IF auth.uid() <> OLD.sender_id OR NEW.deleted_for_everyone = FALSE THEN
      RAISE EXCEPTION 'Only the sender can delete a message for everyone';
    END IF;
    NEW.content := NULL;
    NEW.image_path := NULL;
  ELSIF NEW.content IS DISTINCT FROM OLD.content OR NEW.image_path IS DISTINCT FROM OLD.image_path THEN
    RAISE EXCEPTION 'Messages cannot be edited after sending';
  END IF;

  -- Status can only advance forward by the recipient
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF auth.uid() = OLD.sender_id THEN
      RAISE EXCEPTION 'Sender cannot modify delivery status';
    END IF;
    IF OLD.status = 'read' OR (OLD.status = 'delivered' AND NEW.status = 'sent') THEN
      RAISE EXCEPTION 'Invalid message status transition';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_message_update ON public.messages;
CREATE TRIGGER trg_guard_message_update
  BEFORE UPDATE ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_message_update();

-- ============================================================================
-- 6. ROW LEVEL SECURITY (RLS) ON EVERY TABLE
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

-- PROFILES POLICIES
-- Note: profiles table contains no email/private contact info.
-- Users can only read their own profile or profiles of users they share a 1-to-1 chat with (admins read all).
DROP POLICY IF EXISTS profiles_select_policy ON public.profiles;
CREATE POLICY profiles_select_policy ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() = id
    OR public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.conversation_members cm1
      JOIN public.conversation_members cm2
        ON cm1.conversation_id = cm2.conversation_id
      WHERE cm1.user_id = auth.uid()
        AND cm2.user_id = profiles.id
    )
  );

DROP POLICY IF EXISTS profiles_update_own_policy ON public.profiles;
CREATE POLICY profiles_update_own_policy ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id AND is_blocked = FALSE)
  WITH CHECK (auth.uid() = id AND is_blocked = FALSE);

-- Column-level restriction: authenticated users can only update non-sensitive fields directly
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (avatar_color, last_seen) ON public.profiles TO authenticated;

-- CONVERSATIONS POLICIES
DROP POLICY IF EXISTS conversations_select_policy ON public.conversations;
CREATE POLICY conversations_select_policy ON public.conversations
  FOR SELECT
  TO authenticated
  USING (
    public.is_conversation_member(id)
    OR public.is_admin()
  );

-- CONVERSATION_MEMBERS POLICIES
-- Users can read only their own conversation_members rows
DROP POLICY IF EXISTS conversation_members_select_own ON public.conversation_members;
CREATE POLICY conversation_members_select_own ON public.conversation_members
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS conversation_members_update_own ON public.conversation_members;
CREATE POLICY conversation_members_update_own ON public.conversation_members
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- MESSAGES POLICIES
DROP POLICY IF EXISTS messages_select_member ON public.messages;
CREATE POLICY messages_select_member ON public.messages
  FOR SELECT
  TO authenticated
  USING (
    (
      public.is_conversation_member(conversation_id)
      AND NOT (auth.uid() = ANY(deleted_for))
    )
    OR public.is_admin()
  );

DROP POLICY IF EXISTS messages_insert_member ON public.messages;
CREATE POLICY messages_insert_member ON public.messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.is_conversation_member(conversation_id)
    AND NOT public.is_user_blocked_global(auth.uid())
    AND NOT public.conversation_has_block(conversation_id)
  );

DROP POLICY IF EXISTS messages_update_member ON public.messages;
CREATE POLICY messages_update_member ON public.messages
  FOR UPDATE
  TO authenticated
  USING (
    public.is_conversation_member(conversation_id)
    OR public.is_admin()
  )
  WITH CHECK (
    public.is_conversation_member(conversation_id)
    OR public.is_admin()
  );

-- BLOCKS POLICIES
DROP POLICY IF EXISTS blocks_select_own ON public.blocks;
CREATE POLICY blocks_select_own ON public.blocks
  FOR SELECT
  TO authenticated
  USING (blocker_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS blocks_insert_own ON public.blocks;
CREATE POLICY blocks_insert_own ON public.blocks
  FOR INSERT
  TO authenticated
  WITH CHECK (
    blocker_id = auth.uid()
    AND blocker_id <> blocked_id
    AND NOT public.is_user_blocked_global(auth.uid())
  );

DROP POLICY IF EXISTS blocks_delete_own ON public.blocks;
CREATE POLICY blocks_delete_own ON public.blocks
  FOR DELETE
  TO authenticated
  USING (blocker_id = auth.uid());

-- REPORTS POLICIES (Users can insert; ONLY admins can read/update)
DROP POLICY IF EXISTS reports_insert_own ON public.reports;
CREATE POLICY reports_insert_own ON public.reports
  FOR INSERT
  TO authenticated
  WITH CHECK (
    reporter_id = auth.uid()
    AND NOT public.is_user_blocked_global(auth.uid())
  );

DROP POLICY IF EXISTS reports_admin_select ON public.reports;
CREATE POLICY reports_admin_select ON public.reports
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS reports_admin_update ON public.reports;
CREATE POLICY reports_admin_update ON public.reports
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ANNOUNCEMENTS POLICIES (All active users can read; ONLY admins can write)
DROP POLICY IF EXISTS announcements_select_auth ON public.announcements;
CREATE POLICY announcements_select_auth ON public.announcements
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND NOT public.is_user_blocked_global(auth.uid())
  );

DROP POLICY IF EXISTS announcements_admin_insert ON public.announcements;
CREATE POLICY announcements_admin_insert ON public.announcements
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin() AND author_id = auth.uid());

DROP POLICY IF EXISTS announcements_admin_delete ON public.announcements;
CREATE POLICY announcements_admin_delete ON public.announcements
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- ============================================================================
-- 7. RPC FUNCTIONS (SECURITY DEFINER + search_path = '')
-- ============================================================================

-- Start or fetch a 1-to-1 conversation strictly by exact username (never exposes emails or directory)
CREATE OR REPLACE FUNCTION public.start_or_get_conversation(p_target_username TEXT)
RETURNS TABLE (
  conversation_id UUID,
  peer_id UUID,
  peer_username TEXT,
  peer_avatar_color TEXT,
  peer_last_seen TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_normalized_username TEXT := UPPER(TRIM(COALESCE(p_target_username, '')));
  v_target public.profiles%ROWTYPE;
  v_pair_key TEXT;
  v_conv_id UUID;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF public.is_user_blocked_global(v_caller_id) THEN
    RAISE EXCEPTION 'Account is blocked';
  END IF;

  IF v_normalized_username = '' THEN
    RAISE EXCEPTION 'Please enter a username';
  END IF;

  SELECT * INTO v_target
  FROM public.profiles
  WHERE username = v_normalized_username;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No user found with handle %', v_normalized_username;
  END IF;

  IF v_target.id = v_caller_id THEN
    RAISE EXCEPTION 'You cannot start a conversation with yourself';
  END IF;

  IF v_target.is_blocked THEN
    RAISE EXCEPTION 'This user is currently unavailable';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.blocks b
    WHERE (b.blocker_id = v_caller_id AND b.blocked_id = v_target.id)
       OR (b.blocker_id = v_target.id AND b.blocked_id = v_caller_id)
  ) THEN
    RAISE EXCEPTION 'Cannot start conversation due to an active block';
  END IF;

  v_pair_key := LEAST(v_caller_id::TEXT, v_target.id::TEXT) || ':' || GREATEST(v_caller_id::TEXT, v_target.id::TEXT);

  INSERT INTO public.conversations (direct_pair_key)
  VALUES (v_pair_key)
  ON CONFLICT (direct_pair_key) DO UPDATE SET updated_at = public.conversations.updated_at
  RETURNING id INTO v_conv_id;

  INSERT INTO public.conversation_members (conversation_id, user_id)
  VALUES
    (v_conv_id, v_caller_id),
    (v_conv_id, v_target.id)
  ON CONFLICT (conversation_id, user_id) DO NOTHING;

  RETURN QUERY
  SELECT
    v_conv_id,
    v_target.id,
    v_target.username,
    v_target.avatar_color,
    v_target.last_seen;
END;
$$;

-- Fetch user's conversation list with peer info, last message preview, and unread count
CREATE OR REPLACE FUNCTION public.get_my_conversations()
RETURNS TABLE (
  conversation_id UUID,
  updated_at TIMESTAMPTZ,
  peer_id UUID,
  peer_username TEXT,
  peer_avatar_color TEXT,
  peer_last_seen TIMESTAMPTZ,
  peer_is_blocked BOOLEAN,
  blocked_by_me BOOLEAN,
  has_blocked_me BOOLEAN,
  last_message_id UUID,
  last_message_sender_id UUID,
  last_message_content TEXT,
  last_message_has_image BOOLEAN,
  last_message_status TEXT,
  last_message_deleted_for_everyone BOOLEAN,
  last_message_created_at TIMESTAMPTZ,
  unread_count BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF public.is_user_blocked_global(v_caller_id) THEN
    RAISE EXCEPTION 'Account is blocked';
  END IF;

  RETURN QUERY
  SELECT
    c.id AS conversation_id,
    c.updated_at,
    p.id AS peer_id,
    p.username AS peer_username,
    p.avatar_color AS peer_avatar_color,
    p.last_seen AS peer_last_seen,
    p.is_blocked AS peer_is_blocked,
    EXISTS (
      SELECT 1 FROM public.blocks b
      WHERE b.blocker_id = v_caller_id AND b.blocked_id = p.id
    ) AS blocked_by_me,
    EXISTS (
      SELECT 1 FROM public.blocks b
      WHERE b.blocker_id = p.id AND b.blocked_id = v_caller_id
    ) AS has_blocked_me,
    lm.id AS last_message_id,
    lm.sender_id AS last_message_sender_id,
    lm.content AS last_message_content,
    (lm.image_path IS NOT NULL) AS last_message_has_image,
    lm.status AS last_message_status,
    COALESCE(lm.deleted_for_everyone, FALSE) AS last_message_deleted_for_everyone,
    lm.created_at AS last_message_created_at,
    (
      SELECT COUNT(*)
      FROM public.messages um
      WHERE um.conversation_id = c.id
        AND um.sender_id <> v_caller_id
        AND um.status <> 'read'
        AND NOT (v_caller_id = ANY(um.deleted_for))
    ) AS unread_count
  FROM public.conversation_members my_cm
  JOIN public.conversations c
    ON c.id = my_cm.conversation_id
  JOIN public.conversation_members peer_cm
    ON peer_cm.conversation_id = c.id
   AND peer_cm.user_id <> v_caller_id
  JOIN public.profiles p
    ON p.id = peer_cm.user_id
  LEFT JOIN LATERAL (
    SELECT m.*
    FROM public.messages m
    WHERE m.conversation_id = c.id
      AND NOT (v_caller_id = ANY(m.deleted_for))
    ORDER BY m.created_at DESC
    LIMIT 1
  ) lm ON TRUE
  WHERE my_cm.user_id = v_caller_id
  ORDER BY COALESCE(lm.created_at, c.updated_at) DESC;
END;
$$;

-- Mark incoming messages in a conversation as delivered/read
CREATE OR REPLACE FUNCTION public.mark_conversation_read(p_conversation_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_conversation_member(p_conversation_id) THEN
    RAISE EXCEPTION 'Not a member of this conversation';
  END IF;

  UPDATE public.messages
  SET status = 'read'
  WHERE conversation_id = p_conversation_id
    AND sender_id <> v_caller_id
    AND status <> 'read';

  UPDATE public.conversation_members
  SET last_read_at = NOW()
  WHERE conversation_id = p_conversation_id
    AND user_id = v_caller_id;
END;
$$;

-- Mark incoming messages across all conversations as delivered
CREATE OR REPLACE FUNCTION public.mark_all_delivered()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
BEGIN
  IF v_caller_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.messages m
  SET status = 'delivered'
  FROM public.conversation_members cm
  WHERE m.conversation_id = cm.conversation_id
    AND cm.user_id = v_caller_id
    AND m.sender_id <> v_caller_id
    AND m.status = 'sent';
END;
$$;

-- Delete a message only for the caller
CREATE OR REPLACE FUNCTION public.delete_message_for_me(p_message_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_conv_id UUID;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT conversation_id INTO v_conv_id
  FROM public.messages
  WHERE id = p_message_id;

  IF v_conv_id IS NULL OR NOT public.is_conversation_member(v_conv_id) THEN
    RAISE EXCEPTION 'Message not found or access denied';
  END IF;

  UPDATE public.messages
  SET deleted_for = array_append(deleted_for, v_caller_id)
  WHERE id = p_message_id
    AND NOT (v_caller_id = ANY(deleted_for));
END;
$$;

-- Delete a message for everyone (sender only)
CREATE OR REPLACE FUNCTION public.delete_message_for_everyone(p_message_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_sender_id UUID;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT sender_id INTO v_sender_id
  FROM public.messages
  WHERE id = p_message_id;

  IF v_sender_id IS NULL OR v_sender_id <> v_caller_id THEN
    RAISE EXCEPTION 'Only the sender can delete this message for everyone';
  END IF;

  UPDATE public.messages
  SET deleted_for_everyone = TRUE,
      content = NULL,
      image_path = NULL
  WHERE id = p_message_id;
END;
$$;

-- ============================================================================
-- 8. ADMIN RPC FUNCTIONS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_get_dashboard_stats()
RETURNS TABLE (
  total_users BIGINT,
  messages_today BIGINT,
  active_users BIGINT,
  blocked_users BIGINT,
  open_reports BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required';
  END IF;

  RETURN QUERY
  SELECT
    (SELECT COUNT(*) FROM public.profiles)::BIGINT AS total_users,
    (SELECT COUNT(*) FROM public.messages WHERE created_at >= date_trunc('day', NOW()))::BIGINT AS messages_today,
    (SELECT COUNT(*) FROM public.profiles WHERE is_blocked = FALSE AND last_seen >= NOW() - INTERVAL '24 hours')::BIGINT AS active_users,
    (SELECT COUNT(*) FROM public.profiles WHERE is_blocked = TRUE)::BIGINT AS blocked_users,
    (SELECT COUNT(*) FROM public.reports WHERE status = 'open')::BIGINT AS open_reports;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_users()
RETURNS TABLE (
  id UUID,
  username TEXT,
  role TEXT,
  avatar_color TEXT,
  is_blocked BOOLEAN,
  last_seen TIMESTAMPTZ,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.username,
    p.role,
    p.avatar_color,
    p.is_blocked,
    p.last_seen,
    p.created_at
  FROM public.profiles p
  ORDER BY p.created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_toggle_block_user(p_user_id UUID, p_blocked BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_target_role TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required';
  END IF;

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Admins cannot block themselves';
  END IF;

  SELECT role INTO v_target_role FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  IF v_target_role = 'admin' THEN
    RAISE EXCEPTION 'Cannot block another admin account';
  END IF;

  UPDATE public.profiles
  SET is_blocked = p_blocked
  WHERE id = p_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_reports()
RETURNS TABLE (
  id UUID,
  reporter_username TEXT,
  reported_user_id UUID,
  reported_username TEXT,
  message_id UUID,
  message_content TEXT,
  message_image_path TEXT,
  message_deleted BOOLEAN,
  reason TEXT,
  status TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required';
  END IF;

  RETURN QUERY
  SELECT
    r.id,
    rp.username AS reporter_username,
    r.reported_user_id,
    ru.username AS reported_username,
    r.message_id,
    m.content AS message_content,
    m.image_path AS message_image_path,
    COALESCE(m.deleted_for_everyone, FALSE) AS message_deleted,
    r.reason,
    r.status,
    r.created_at
  FROM public.reports r
  JOIN public.profiles rp ON rp.id = r.reporter_id
  JOIN public.profiles ru ON ru.id = r.reported_user_id
  LEFT JOIN public.messages m ON m.id = r.message_id
  ORDER BY (r.status = 'open') DESC, r.created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_reported_message(p_message_id UUID, p_report_id UUID DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required';
  END IF;

  IF p_message_id IS NOT NULL THEN
    UPDATE public.messages
    SET deleted_for_everyone = TRUE,
        content = NULL,
        image_path = NULL
    WHERE id = p_message_id;
  END IF;

  IF p_report_id IS NOT NULL THEN
    UPDATE public.reports
    SET status = 'resolved'
    WHERE id = p_report_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_dismiss_report(p_report_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin privileges required';
  END IF;

  UPDATE public.reports
  SET status = 'dismissed'
  WHERE id = p_report_id;
END;
$$;

-- ============================================================================
-- 9. PRIVATE STORAGE BUCKET & POLICIES (chat-images)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'chat-images',
  'chat-images',
  FALSE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = FALSE,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

-- Path format required: <conversation_id>/<sender_id>/<filename>
DROP POLICY IF EXISTS chat_images_select_member ON storage.objects;
CREATE POLICY chat_images_select_member ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'chat-images'
    AND (
      public.is_admin()
      OR (
        (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND public.is_conversation_member(((storage.foldername(name))[1])::UUID)
      )
    )
  );

DROP POLICY IF EXISTS chat_images_insert_member ON storage.objects;
CREATE POLICY chat_images_insert_member ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'chat-images'
    AND auth.uid() IS NOT NULL
    AND NOT public.is_user_blocked_global(auth.uid())
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (storage.foldername(name))[2] = auth.uid()::TEXT
    AND public.is_conversation_member(((storage.foldername(name))[1])::UUID)
    AND NOT public.conversation_has_block(((storage.foldername(name))[1])::UUID)
  );

DROP POLICY IF EXISTS chat_images_delete_owner ON storage.objects;
CREATE POLICY chat_images_delete_owner ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'chat-images'
    AND (
      (storage.foldername(name))[2] = auth.uid()::TEXT
      OR public.is_admin()
    )
  );

-- ============================================================================
-- 10. REALTIME PUBLICATION (Only messages, conversation_members, announcements)
-- ============================================================================

ALTER TABLE public.messages REPLICA IDENTITY FULL;
ALTER TABLE public.conversation_members REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'conversation_members'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.conversation_members;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'announcements'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.announcements;
  END IF;
END $$;
