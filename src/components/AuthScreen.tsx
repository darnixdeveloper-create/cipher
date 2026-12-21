import React, {useState} from 'react';
import {motion} from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import {
  isSupabaseConfigured,
  supabase,
  validatePasswordStrength,
} from '../lib/supabase';
import type {ThemeMode} from '../types';
import {PWAInstallButton} from './PWAInstallButton';

interface AuthScreenProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  blockedNotice: string | null;
  onClearBlockedNotice: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  theme,
  onToggleTheme,
  blockedNotice,
  onClearBlockedNotice,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);

  const passwordChecks = [
    {label: 'At least 8 characters', met: password.length >= 8},
    {label: 'Uppercase and lowercase letter', met: /[A-Z]/.test(password) && /[a-z]/.test(password)},
    {label: 'At least one number', met: /[0-9]/.test(password)},
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    onClearBlockedNotice();

    if (!isSupabaseConfigured) {
      setErrorMsg('Supabase environment variables are not configured yet. See README.md for setup.');
      return;
    }

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    if (mode === 'signup') {
      const strengthErr = validatePasswordStrength(password);
      if (strengthErr) {
        setErrorMsg(strengthErr);
        return;
      }
    } else if (!password) {
      setErrorMsg('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        const {data, error} = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: window.location.origin,
          },
        });
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        if (data.user && !data.session) {
          setConfirmationEmail(trimmedEmail);
          setPassword('');
        }
      } else {
        const {error} = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (error) {
          setErrorMsg(error.message);
        }
      }
    } catch {
      setErrorMsg('Unable to reach authentication service. Please check your connection.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-[100dvh] w-full overflow-y-auto bg-[#F6F8FC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Ambient gradient mesh */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-40 -right-28 h-[420px] w-[420px] rounded-full bg-violet-500/15 dark:bg-violet-600/20 blur-3xl" />
        <div className="absolute -bottom-36 -left-24 h-[380px] w-[380px] rounded-full bg-pink-500/15 dark:bg-pink-600/15 blur-3xl" />
      </div>

      {/* Top utility bar */}
      <header className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-4 pt-safe">
        <div className="flex items-center gap-3">
          <img
            src="/icon.svg"
            alt="Cipher logo"
            className="h-9 w-9 rounded-xl shadow-md shadow-violet-500/20"
            referrerPolicy="no-referrer"
          />
          <span className="font-display text-lg font-bold tracking-tight">Cipher</span>
        </div>

        <div className="flex items-center gap-2">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200/80 dark:border-white/10 bg-white/75 dark:bg-white/[0.04] text-slate-700 dark:text-slate-200 backdrop-blur-md transition hover:bg-white dark:hover:bg-white/[0.08]"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main split / centered layout */}
      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-5 py-6 pb-12">
        <div className="grid w-full items-center gap-10 lg:grid-cols-12">
          {/* Left editorial intro (desktop) */}
          <motion.section
            initial={{opacity: 0, y: 12}}
            animate={{opacity: 1, y: 0}}
            transition={{duration: 0.35}}
            className="hidden lg:block lg:col-span-6 space-y-6 pr-6"
          >
            <p className="text-sm font-medium text-violet-600 dark:text-violet-400">
              Private 1-to-1 Messaging
            </p>
            <h1 className="font-display text-4xl xl:text-5xl font-bold tracking-tight text-balance leading-[1.12]">
              Speak freely behind an anonymous handle.
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-md">
              Every account receives a permanent, auto-assigned DRX handle on signup. Your email
              never appears to other members, and every conversation is isolated by Postgres row
              security.
            </p>

            <div className="pt-2 space-y-3 text-sm text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-3">
                <ShieldCheck className="h-4 w-4 text-violet-500 shrink-0" aria-hidden="true" />
                <span>Immutable DRX handles · Zero public user directory</span>
              </div>
              <div className="flex items-center gap-3">
                <Lock className="h-4 w-4 text-pink-500 shrink-0" aria-hidden="true" />
                <span>Private signed-URL media · Realtime presence &amp; read receipts</span>
              </div>
            </div>
          </motion.section>

          {/* Right Auth Card */}
          <motion.section
            initial={{opacity: 0, y: 14}}
            animate={{opacity: 1, y: 0}}
            transition={{duration: 0.3, delay: 0.05}}
            className="w-full max-w-md mx-auto lg:col-span-6"
          >
            <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.09] bg-white/85 dark:bg-[#111829]/85 p-6 sm:p-8 shadow-2xl shadow-slate-950/10 dark:shadow-black/50 backdrop-blur-xl">
              <div className="mb-6 lg:hidden text-center">
                <h1 className="font-display text-2xl font-bold tracking-tight">
                  Private 1-to-1 Messaging
                </h1>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                  Auto-assigned DRX handles · Zero public email exposure
                </p>
              </div>

              {!isSupabaseConfigured && (
                <div className="mb-5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
                  <div>
                    <p className="font-semibold">Supabase not yet connected</p>
                    <p className="mt-0.5 opacity-90">
                      Set <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
                      <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> and run{' '}
                      <code className="font-mono">/supabase/schema.sql</code> to enable sign-in.
                    </p>
                  </div>
                </div>
              )}

              {blockedNotice && (
                <div
                  role="alert"
                  className="mb-5 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-sm text-rose-700 dark:text-rose-200 flex items-start gap-2.5"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-500" />
                  <p>{blockedNotice}</p>
                </div>
              )}

              {/* Segmented mode switch */}
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-white/[0.05] p-1 mb-6"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signin'}
                  onClick={() => {
                    setMode('signin');
                    setErrorMsg(null);
                    setConfirmationEmail(null);
                  }}
                  className={`min-h-[42px] rounded-lg text-sm font-semibold transition whitespace-nowrap ${
                    mode === 'signin'
                      ? 'bg-white dark:bg-[#1A243B] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  onClick={() => {
                    setMode('signup');
                    setErrorMsg(null);
                    setConfirmationEmail(null);
                  }}
                  className={`min-h-[42px] rounded-lg text-sm font-semibold transition whitespace-nowrap ${
                    mode === 'signup'
                      ? 'bg-white dark:bg-[#1A243B] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {confirmationEmail ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-center space-y-3">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-500">
                    <Check className="h-5 w-5" />
                  </div>
                  <h2 className="font-display text-lg font-semibold">Confirm your email</h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    We sent a verification link to{' '}
                    <span className="font-medium text-slate-900 dark:text-white">
                      {confirmationEmail}
                    </span>
                    . Confirm your email, then sign in to reveal your assigned DRX handle.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmationEmail(null);
                      setMode('signin');
                    }}
                    className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-violet-500 to-pink-500 text-sm font-semibold text-white"
                  >
                    Back to Sign In
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                    >
                      Email address
                    </label>
                    <div className="relative">
                      <Mail
                        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@domain.com"
                        className="w-full min-h-[46px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.04] pl-10 pr-4 text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="auth-password"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <Lock
                        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === 'signup' ? 'Min 8 chars, mixed case & number' : 'Enter password'}
                        className="w-full min-h-[46px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.04] pl-10 pr-12 text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {mode === 'signup' && (
                    <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.06] p-3 space-y-1.5">
                      {passwordChecks.map((rule) => (
                        <div
                          key={rule.label}
                          className={`flex items-center gap-2 text-xs ${
                            rule.met
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <Check
                            className={`h-3.5 w-3.5 shrink-0 ${
                              rule.met ? 'opacity-100' : 'opacity-30'
                            }`}
                            aria-hidden="true"
                          />
                          <span>{rule.label}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {errorMsg && (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-600 dark:text-rose-300"
                    >
                      {errorMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-violet-500 to-pink-500 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-500/25 transition hover:opacity-95 active:scale-[0.99] disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    <span>
                      {submitting
                        ? mode === 'signup'
                          ? 'Creating handle...'
                          : 'Signing in...'
                        : mode === 'signup'
                          ? 'Create Private Account'
                          : 'Sign In to Cipher'}
                    </span>
                    {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                  </button>

                  {mode === 'signup' && (
                    <p className="text-center text-xs text-slate-500 dark:text-slate-400 pt-1">
                      Your unique handle (e.g. DRX-001) is assigned automatically by Postgres and
                      cannot be changed.
                    </p>
                  )}
                </form>
              )}
            </div>
          </motion.section>
        </div>
      </main>
    </div>
  );
};
