import React, {useCallback, useEffect, useState} from 'react';
import {motion} from 'motion/react';
import {
  Ban,
  CheckCircle2,
  Megaphone,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {formatJoinedDate, formatLastSeen} from '../lib/formatters';
import {getSignedImageUrl, supabase} from '../lib/supabase';
import type {
  AdminReportRow,
  AdminStats,
  AdminUserRow,
  Announcement,
  Profile,
} from '../types';
import {Avatar} from './Avatar';

interface AdminPanelProps {
  currentUser: Profile;
  announcements: Announcement[];
  onAnnouncementsChanged: () => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type AdminSection = 'users' | 'reports' | 'broadcast';

const ReportImageLink: React.FC<{imagePath: string}> = ({imagePath}) => {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    getSignedImageUrl(imagePath).then(setUrl);
  }, [imagePath]);

  if (!url) return null;
  return (
    <img
      src={url}
      alt="Reported attachment"
      referrerPolicy="no-referrer"
      className="mt-2 max-h-40 rounded-xl border border-slate-200 dark:border-white/10 object-cover"
    />
  );
};

export const AdminPanel: React.FC<AdminPanelProps> = ({
  currentUser,
  announcements,
  onAnnouncementsChanged,
  onNotify,
}) => {
  const [section, setSection] = useState<AdminSection>('users');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [reports, setReports] = useState<AdminReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [userSearch, setUserSearch] = useState('');

  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementBody, setAnnouncementBody] = useState('');
  const [broadcasting, setBroadcasting] = useState(false);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    const [statsRes, usersRes, reportsRes] = await Promise.all([
      supabase.rpc('admin_get_dashboard_stats'),
      supabase.rpc('admin_list_users'),
      supabase.rpc('admin_list_reports'),
    ]);

    setLoading(false);

    if (statsRes.error) {
      onNotify(statsRes.error.message, 'error');
      return;
    }

    const statsRow = Array.isArray(statsRes.data) ? statsRes.data[0] : statsRes.data;
    if (statsRow) setStats(statsRow as AdminStats);
    if (usersRes.data) setUsers(usersRes.data as AdminUserRow[]);
    if (reportsRes.data) setReports(reportsRes.data as AdminReportRow[]);
  }, [onNotify]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const handleToggleBlock = async (target: AdminUserRow) => {
    const nextBlocked = !target.is_blocked;
    const {error} = await supabase.rpc('admin_toggle_block_user', {
      p_user_id: target.id,
      p_blocked: nextBlocked,
    });
    if (error) {
      onNotify(error.message, 'error');
      return;
    }
    onNotify(
      nextBlocked ? `Blocked ${target.username}` : `Unblocked ${target.username}`,
      'success'
    );
    loadAdminData();
  };

  const handleDeleteReportedMessage = async (report: AdminReportRow) => {
    const {error} = await supabase.rpc('admin_delete_reported_message', {
      p_message_id: report.message_id,
      p_report_id: report.id,
    });
    if (error) {
      onNotify(error.message, 'error');
      return;
    }
    onNotify('Reported message deleted and report resolved', 'success');
    loadAdminData();
  };

  const handleDismissReport = async (reportId: string) => {
    const {error} = await supabase.rpc('admin_dismiss_report', {
      p_report_id: reportId,
    });
    if (error) {
      onNotify(error.message, 'error');
      return;
    }
    onNotify('Report dismissed', 'info');
    loadAdminData();
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = announcementTitle.trim();
    const body = announcementBody.trim();
    if (!title || !body) {
      onNotify('Enter both a title and message body.', 'error');
      return;
    }

    setBroadcasting(true);
    const {error} = await supabase.from('announcements').insert({
      author_id: currentUser.id,
      title,
      body,
    });
    setBroadcasting(false);

    if (error) {
      onNotify(error.message, 'error');
      return;
    }

    setAnnouncementTitle('');
    setAnnouncementBody('');
    onNotify('Announcement broadcasted to all users', 'success');
    onAnnouncementsChanged();
  };

  const handleDeleteAnnouncement = async (id: string) => {
    const {error} = await supabase.from('announcements').delete().eq('id', id);
    if (error) {
      onNotify(error.message, 'error');
      return;
    }
    onNotify('Announcement removed', 'info');
    onAnnouncementsChanged();
  };

  const filteredUsers = users.filter((u) =>
    u.username.toLowerCase().includes(userSearch.trim().toLowerCase())
  );

  return (
    <motion.div
      initial={{opacity: 0, y: 8}}
      animate={{opacity: 1, y: 0}}
      transition={{duration: 0.22}}
      className="h-full overflow-y-auto cipher-scroll px-4 sm:px-8 py-6 pb-24 md:pb-8"
    >
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Admin Console
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Restricted to {currentUser.username} · Moderation &amp; System Health
            </p>
          </div>
          <button
            type="button"
            onClick={loadAdminData}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.04] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] flex items-center gap-2"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            {label: 'Total Users', value: stats?.total_users ?? 0},
            {label: 'Messages Today', value: stats?.messages_today ?? 0},
            {label: 'Active (24h)', value: stats?.active_users ?? 0},
            {label: 'Open Reports', value: stats?.open_reports ?? 0},
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-[#111829]/85 p-4 backdrop-blur-xl"
            >
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {item.label}
              </p>
              <p className="mt-1.5 font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {loading ? '—' : item.value}
              </p>
            </div>
          ))}
        </div>

        {/* Segmented Sub-Navigation */}
        <div
          role="tablist"
          aria-label="Admin sections"
          className="inline-flex rounded-xl bg-slate-200/70 dark:bg-white/[0.05] p-1 gap-1"
        >
          {(
            [
              {id: 'users', label: `Users (${users.length})`},
              {id: 'reports', label: `Reports (${stats?.open_reports ?? 0})`},
              {id: 'broadcast', label: 'Broadcast'},
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={section === tab.id}
              onClick={() => setSection(tab.id)}
              className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                section === tab.id
                  ? 'bg-white dark:bg-[#1A243B] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Section 1: Users */}
        {section === 'users' && (
          <section className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-[#111829]/85 backdrop-blur-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200/70 dark:border-white/[0.06] flex items-center justify-between gap-3">
              <div className="relative flex-1 max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Filter by DRX handle..."
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] pl-9 pr-3 text-xs text-slate-900 dark:text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
              {filteredUsers.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  No matching user handles.
                </p>
              ) : (
                filteredUsers.map((u) => (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar username={u.username} color={u.avatar_color} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-slate-900 dark:text-white">
                            {u.username}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                            · {u.role}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          Joined {formatJoinedDate(u.created_at)} · {formatLastSeen(u.last_seen)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`text-xs font-medium ${
                          u.is_blocked
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {u.is_blocked ? 'Blocked' : 'Active'}
                      </span>

                      {u.role !== 'admin' && (
                        <button
                          type="button"
                          onClick={() => handleToggleBlock(u)}
                          className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 ${
                            u.is_blocked
                              ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/20'
                              : 'border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20'
                          }`}
                        >
                          {u.is_blocked ? (
                            <>
                              <ShieldCheck className="h-3.5 w-3.5" />
                              <span>Unblock</span>
                            </>
                          ) : (
                            <>
                              <Ban className="h-3.5 w-3.5" />
                              <span>Block</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {/* Section 2: Reports */}
        {section === 'reports' && (
          <section className="space-y-3">
            {reports.length === 0 ? (
              <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-[#111829]/85 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No moderation reports submitted yet.
              </div>
            ) : (
              reports.map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-[#111829]/85 p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-slate-600 dark:text-slate-300">
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">
                        {rep.reporter_username}
                      </span>{' '}
                      reported{' '}
                      <span className="font-mono font-semibold text-rose-500">
                        {rep.reported_username}
                      </span>
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="tabular-nums">{formatJoinedDate(rep.created_at)}</span>
                    </div>
                    <span
                      className={`text-xs font-semibold capitalize ${
                        rep.status === 'open'
                          ? 'text-amber-500'
                          : rep.status === 'resolved'
                            ? 'text-emerald-500'
                            : 'text-slate-400'
                      }`}
                    >
                      {rep.status}
                    </span>
                  </div>

                  <p className="text-sm text-slate-800 dark:text-slate-200">
                    Reason: {rep.reason}
                  </p>

                  {rep.message_id && (
                    <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50 dark:bg-white/[0.03] p-3 text-xs text-slate-600 dark:text-slate-300">
                      {rep.message_deleted ? (
                        <span className="italic">Reported message has been deleted.</span>
                      ) : (
                        <>
                          {rep.message_content && (
                            <p className="whitespace-pre-wrap break-words">{rep.message_content}</p>
                          )}
                          {rep.message_image_path && (
                            <ReportImageLink imagePath={rep.message_image_path} />
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {rep.status === 'open' && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {rep.message_id && !rep.message_deleted && (
                        <button
                          type="button"
                          onClick={() => handleDeleteReportedMessage(rep)}
                          className="min-h-[38px] px-3.5 rounded-xl bg-rose-500 text-xs font-semibold text-white hover:bg-rose-600 flex items-center gap-1.5"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete Reported Message</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDismissReport(rep.id)}
                        className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Dismiss Report</span>
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </section>
        )}

        {/* Section 3: Broadcast Announcements */}
        {section === 'broadcast' && (
          <div className="grid gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleBroadcast}
              className="lg:col-span-6 rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-[#111829]/85 p-5 space-y-4 h-fit"
            >
              <div className="flex items-center gap-2.5">
                <Megaphone className="h-4 w-4 text-violet-500" />
                <h2 className="font-display text-base font-bold">Broadcast Announcement</h2>
              </div>
              <div>
                <label htmlFor="ann-title" className="block text-xs font-medium mb-1.5">
                  Title
                </label>
                <input
                  id="ann-title"
                  type="text"
                  required
                  maxLength={120}
                  value={announcementTitle}
                  onChange={(e) => setAnnouncementTitle(e.target.value)}
                  placeholder="Scheduled maintenance or security update"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] px-3.5 text-sm focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="ann-body" className="block text-xs font-medium mb-1.5">
                  Message
                </label>
                <textarea
                  id="ann-body"
                  rows={4}
                  required
                  maxLength={1000}
                  value={announcementBody}
                  onChange={(e) => setAnnouncementBody(e.target.value)}
                  placeholder="Delivered instantaneously to all active users via Supabase Realtime..."
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] p-3.5 text-sm focus:border-violet-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={broadcasting}
                className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-violet-500 to-pink-500 text-sm font-semibold text-white shadow-md shadow-violet-500/20 hover:opacity-95 disabled:opacity-60"
              >
                {broadcasting ? 'Broadcasting...' : 'Send Global Announcement'}
              </button>
            </form>

            <div className="lg:col-span-6 space-y-3">
              <h2 className="font-display text-sm font-semibold text-slate-700 dark:text-slate-300">
                Recent Broadcasts
              </h2>
              {announcements.length === 0 ? (
                <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-[#111829]/85 p-6 text-xs text-slate-500">
                  No announcements have been sent yet.
                </div>
              ) : (
                announcements.map((ann) => (
                  <div
                    key={ann.id}
                    className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-[#111829]/85 p-4 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {ann.title}
                      </p>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {ann.body}
                      </p>
                      <p className="mt-2 text-[11px] text-slate-400 tabular-nums">
                        {formatJoinedDate(ann.created_at)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteAnnouncement(ann.id)}
                      aria-label="Delete announcement"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-rose-500 hover:bg-rose-500/10 shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
};
