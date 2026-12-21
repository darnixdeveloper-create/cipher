import React, {useState} from 'react';
import {motion} from 'motion/react';
import {Check, Copy, LogOut, Moon, Shield, Sun} from 'lucide-react';
import {supabase} from '../lib/supabase';
import {formatJoinedDate} from '../lib/formatters';
import type {Profile, ThemeMode} from '../types';
import {Avatar} from './Avatar';
import {PWAInstallButton} from './PWAInstallButton';

interface ProfileViewProps {
  profile: Profile;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onProfileUpdated: (updated: Profile) => void;
  onSignOut: () => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const AVATAR_SWATCHES = [
  '#8B5CF6',
  '#EC4899',
  '#6366F1',
  '#D946EF',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#F43F5E',
  '#14B8A6',
  '#A855F7',
];

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  theme,
  onToggleTheme,
  onProfileUpdated,
  onSignOut,
  onNotify,
}) => {
  const [copied, setCopied] = useState(false);
  const [savingColor, setSavingColor] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(profile.username);
      setCopied(true);
      onNotify(`Copied ${profile.username} to clipboard`, 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Unable to copy handle', 'error');
    }
  };

  const handleSelectColor = async (color: string) => {
    if (color === profile.avatar_color || savingColor) return;
    setSavingColor(true);
    const {error} = await supabase
      .from('profiles')
      .update({avatar_color: color})
      .eq('id', profile.id);

    setSavingColor(false);
    if (error) {
      onNotify(error.message, 'error');
      return;
    }

    onProfileUpdated({...profile, avatar_color: color});
    onNotify('Avatar color updated', 'success');
  };

  return (
    <motion.div
      initial={{opacity: 0, y: 8}}
      animate={{opacity: 1, y: 0}}
      transition={{duration: 0.22}}
      className="h-full overflow-y-auto cipher-scroll px-5 py-6 sm:px-8"
    >
      <div className="mx-auto max-w-xl space-y-6 pb-20 md:pb-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Your Identity
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Share your handle so others can start a private 1-to-1 chat with you.
          </p>
        </div>

        {/* Identity Card */}
        <section className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-[#111829]/80 p-6 backdrop-blur-xl shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <Avatar username={profile.username} color={profile.avatar_color} size="xl" isOnline />
            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  {profile.username}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl bg-gradient-to-r from-violet-500 to-pink-500 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-95 active:scale-[0.98]"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy Handle'}</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="capitalize">{profile.role} account</span>
                <span aria-hidden="true">·</span>
                <span>Joined {formatJoinedDate(profile.created_at)}</span>
                <span aria-hidden="true">·</span>
                <span>Email hidden</span>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-slate-200/70 dark:border-white/[0.06]">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-3">
              Avatar Accent Color
            </p>
            <div className="flex flex-wrap gap-2.5">
              {AVATAR_SWATCHES.map((swatch) => {
                const active = profile.avatar_color === swatch;
                return (
                  <button
                    key={swatch}
                    type="button"
                    disabled={savingColor}
                    onClick={() => handleSelectColor(swatch)}
                    aria-label={`Select avatar color ${swatch}`}
                    aria-pressed={active}
                    style={{backgroundColor: swatch}}
                    className={`h-10 w-10 rounded-xl transition flex items-center justify-center ${
                      active
                        ? 'ring-2 ring-offset-2 ring-violet-500 dark:ring-offset-[#111829] scale-105'
                        : 'opacity-80 hover:opacity-100'
                    }`}
                  >
                    {active && <Check className="h-4 w-4 text-white" />}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Preferences & App */}
        <section className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-[#111829]/80 divide-y divide-slate-200/70 dark:divide-white/[0.06] backdrop-blur-xl">
          <div className="flex items-center justify-between gap-4 p-5">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">Appearance</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {theme === 'dark' ? 'Deep navy dark mode active' : 'Crisp slate light mode active'}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-2 min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-4 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.08]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
            </button>
          </div>

          <div className="p-5 flex items-start gap-3">
            <Shield className="h-4 w-4 text-violet-500 mt-0.5 shrink-0" aria-hidden="true" />
            <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <p className="font-semibold text-slate-900 dark:text-white">Handle Immutability</p>
              <p className="mt-0.5">
                Your handle <span className="font-mono">{profile.username}</span> and role are
                enforced in Postgres triggers and row-level security policies. Email addresses are
                never exposed to other users.
              </p>
            </div>
          </div>
        </section>

        <div className="space-y-3">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[46px] rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 text-sm font-semibold text-rose-600 dark:text-rose-300 transition hover:bg-rose-500/15 flex items-center justify-center gap-2"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </motion.div>
  );
};
