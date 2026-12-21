# Cipher — Private 1-to-1 Messaging PWA

Cipher is a mobile-first, installable Progressive Web App for private 1-to-1 conversations backed by Supabase (Auth, Postgres, Realtime, and private Storage). Every account receives a permanent, server-assigned handle (`DRX-001`, `DRX-002`, ...) on signup, while email addresses stay hidden inside `auth.users`.

---

## Step-by-Step Setup

### 1. Create a Supabase Project
1. Create a new project at [supabase.com](https://supabase.com).
2. In **Authentication -> Providers -> Email**, keep **Confirm email** enabled and set the minimum password length to **8**.
3. Under **Authentication -> URL Configuration**, add your local URL (`http://localhost:3000`) and production Vercel URL to **Redirect URLs**.

### 2. Run the Database Schema
1. Open the **SQL Editor** in your Supabase dashboard.
2. Copy the entire contents of `/supabase/schema.sql` and run it once.
   - To customize the handle prefix (`DRX`) or reserved admin number (`0`), edit the `INSERT INTO public.cipher_config` values at the top of `/supabase/schema.sql` before running.
3. Verify that the private storage bucket `chat-images` was created under **Storage**.

### 3. Configure Environment Variables
1. Copy `.env.example` to `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
2. Fill in your project's public **Project URL** and **anon public key** from **Settings -> API**:
   ```env
   VITE_SUPABASE_URL="https://your-project-ref.supabase.co"
   VITE_SUPABASE_ANON_KEY="your-supabase-anon-key"
   ```
   > Never place `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`, `.env`, or any `VITE_` variable.

### 4. Run Locally
```bash
npm install
npm run dev
```
Open `http://localhost:3000`.

### 5. Create the First Admin (`DRX-000`)
1. Sign up through the Cipher UI with the email you want to designate as the administrator and confirm your email.
2. Open `/supabase/seed-admin.sql`, replace `'admin@example.com'` with your admin email, and run it once in the **Supabase SQL Editor**:
   ```sql
   -- Promotes the signed-up user to admin with reserved handle DRX-000
   -- Full script is in /supabase/seed-admin.sql
   ```
3. Refresh the app or sign in again. The hidden `/admin` console and Admin navigation tab will now be available exclusively to that account.

### 6. Deploy to Vercel
1. Push your repository to GitHub/GitLab/Bitbucket (verify `.env*` is ignored by `.gitignore`).
2. Import the repository in [vercel.com](https://vercel.com).
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in **Project Settings -> Environment Variables**.
4. Deploy. Vercel automatically applies the security headers and SPA rewrites from `vercel.json`.

---

## Security Checklist

- [x] **Row Level Security (RLS) on Every Table**: `cipher_config`, `profiles`, `conversations`, `conversation_members`, `messages`, `blocks`, `reports`, and `announcements` all have RLS enabled with explicit policies.
- [x] **No Public Directory & No Email Exposure**: `profiles` contains no email column; `profiles` SELECT policy restricts reads to self, active conversation peers, or admins; new chats are opened via the `SECURITY DEFINER` RPC `start_or_get_conversation(p_target_username)`.
- [x] **Immutable Handles & Role Protection**: `protect_profile_immutable_fields()` trigger plus column-level `REVOKE UPDATE` / `GRANT UPDATE (avatar_color, last_seen)` prevent users from changing their `username`, `role`, or `is_blocked` status.
- [x] **Blocked User Enforcement**: Globally blocked users (`profiles.is_blocked = TRUE`) and user-to-user blocks (`public.blocks`) are blocked from inserting messages, uploading files, or starting conversations at the Postgres policy/trigger level and signed out automatically on the client.
- [x] **Server-Side Rate Limiting**: `enforce_message_guard()` trigger restricts each user to a maximum of 20 messages per 10 seconds.
- [x] **Input Validation & XSS Prevention**: Message content is sanitized (`<= 2000` chars, null bytes stripped) in Postgres and rendered strictly as plain text via React bindings (no raw HTML injection).
- [x] **Private Storage Bucket & Signed URLs**: `chat-images` is a private bucket restricted to `image/jpeg`, `image/png`, and `image/webp` (`<= 5 MB`), with storage policies enforcing conversation membership and `auth.uid()` sender paths.
- [x] **Minimal Realtime Surface**: Realtime publication is enabled exclusively on `messages`, `conversation_members`, and `announcements`, governed by RLS.
- [x] **Security Headers**: `vercel.json` enforces `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.
- [x] **Client Session Hygiene**: Invalid or expired sessions trigger automatic sign-out; `/admin` redirects non-admins immediately; zero `service_role` keys exist in the client or repo.
