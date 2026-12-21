-- ============================================================================
-- CIPHER - SEED FIRST ADMIN ACCOUNT (DRX-000)
-- ============================================================================
-- Instructions:
-- 1. Sign up normally in the Cipher app using the email you want as admin.
-- 2. Confirm the email in Supabase Auth (or your inbox).
-- 3. Replace 'admin@example.com' below with that exact email address.
-- 4. Run this script once in the Supabase SQL Editor.
-- ============================================================================

DO $$
DECLARE
  v_admin_email TEXT := 'admin@example.com'; -- <-- CHANGE THIS EMAIL
  v_user_id UUID;
  v_prefix TEXT;
  v_admin_num INTEGER;
  v_admin_username TEXT;
BEGIN
  SELECT id INTO v_user_id
  FROM auth.users
  WHERE LOWER(email) = LOWER(TRIM(v_admin_email))
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No auth.users account found for email %. Sign up first, then re-run this script.', v_admin_email;
  END IF;

  SELECT username_prefix, admin_number
    INTO v_prefix, v_admin_num
  FROM public.cipher_config
  WHERE id = TRUE;

  v_admin_username := public.format_username(COALESCE(v_prefix, 'DRX'), COALESCE(v_admin_num, 0));

  UPDATE public.profiles
  SET role = 'admin',
      username = v_admin_username,
      is_blocked = FALSE
  WHERE id = v_user_id;

  RAISE NOTICE 'Promoted % (user_id: %) to admin with handle %', v_admin_email, v_user_id, v_admin_username;
END $$;
