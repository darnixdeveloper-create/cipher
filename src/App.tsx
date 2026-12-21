import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Lock,
  MessageSquare,
  Moon,
  Search,
  ShieldAlert,
  Sun,
  User,
} from 'lucide-react';
import type {RealtimeChannel, Session} from '@supabase/supabase-js';
import {AdminPanel} from './components/AdminPanel';
import {AuthScreen} from './components/AuthScreen';
import {BottomNav} from './components/BottomNav';
import {ChatWindow} from './components/ChatWindow';
import {ConversationList} from './components/ConversationList';
import {NewChatView} from './components/NewChatView';
import {OfflineIndicator} from './components/OfflineIndicator';
import {ProfileView} from './components/ProfileView';
import {ToastContainer} from './components/ToastContainer';
import {useTheme} from './hooks/useTheme';
import {useToast} from './hooks/useToast';
import {isSupabaseConfigured, supabase} from './lib/supabase';
import type {
  Announcement,
  AppTab,
  ConversationSummary,
  Profile,
} from './types';

interface PresenceStatePayload {
  user_id: string;
  typing_to: string | null;
}

export default function App() {
  const {theme, toggleTheme} = useTheme();
  const {toasts, pushToast, dismissToast} = useToast();

  const [authLoading, setAuthLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [blockedNotice, setBlockedNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>(() =>
    window.location.pathname === '/admin' ? 'admin' : 'chats'
  );
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [typingConvPeers, setTypingConvPeers] = useState<Map<string, Set<string>>>(new Map());

  const presenceChannelRef = useRef<RealtimeChannel | null>(null);

  const navigateTab = useCallback(
    (tab: AppTab, isAdminUser: boolean) => {
      const targetTab = tab === 'admin' && !isAdminUser ? 'chats' : tab;
      setActiveTab(targetTab);
      if (targetTab !== 'chats') {
        setSelectedConversationId(null);
      }

      const targetPath = targetTab === 'admin' ? '/admin' : '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState(null, '', targetPath);
      }
    },
    []
  );

  // Enforce /admin route guard on browser history navigation
  useEffect(() => {
    const onPopState = () => {
      if (window.location.pathname === '/admin') {
        if (profile?.role === 'admin') {
          setActiveTab('admin');
        } else {
          window.history.replaceState(null, '', '/');
          setActiveTab('chats');
        }
      } else {
        setActiveTab('chats');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [profile?.role]);

  const forceSignOut = useCallback(async (reason?: string) => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setConversations([]);
    setSelectedConversationId(null);
    setAnnouncements([]);
    if (reason) {
      setBlockedNotice(reason);
    }
    if (window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/');
    }
  }, []);

  const loadUserProfile = useCallback(
    async (userId: string) => {
      // Verify session is genuinely valid on the auth server
      const {data: userCheck, error: userErr} = await supabase.auth.getUser();
      if (userErr || !userCheck.user || userCheck.user.id !== userId) {
        await forceSignOut('Session expired or invalid. Please sign in again.');
        return null;
      }

      const {data, error} = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();

      if (error || !data) {
        await forceSignOut('Unable to verify account profile.');
        return null;
      }

      const loadedProfile = data as Profile;
      if (loadedProfile.is_blocked) {
        await forceSignOut('Your account has been suspended by an administrator.');
        return null;
      }

      setProfile(loadedProfile);
      if (window.location.pathname === '/admin' && loadedProfile.role !== 'admin') {
        window.history.replaceState(null, '', '/');
        setActiveTab('chats');
      }
      return loadedProfile;
    },
    [forceSignOut]
  );

  // Bootstrap auth session & listen for auth state changes
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(async ({data, error}) => {
      if (!mounted) return;
      if (error || !data.session) {
        setSession(null);
        setProfile(null);
        setAuthLoading(false);
        return;
      }
      setSession(data.session);
      await loadUserProfile(data.session.user.id);
      if (mounted) setAuthLoading(false);
    });

    const {data: authSub} = supabase.auth.onAuthStateChange(async (event, nextSession) => {
      if (!mounted) return;
      if (event === 'SIGNED_OUT' || !nextSession) {
        setSession(null);
        setProfile(null);
        setConversations([]);
        setSelectedConversationId(null);
        setAuthLoading(false);
        return;
      }

      setSession(nextSession);
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        await loadUserProfile(nextSession.user.id);
        if (mounted) setAuthLoading(false);
      }
    });

    return () => {
      mounted = false;
      authSub.subscription.unsubscribe();
    };
  }, [loadUserProfile]);

  const fetchConversations = useCallback(async () => {
    if (!profile) return;
    const {data, error} = await supabase.rpc('get_my_conversations');
    if (error) {
      if (error.message.toLowerCase().includes('account is blocked')) {
        await forceSignOut('Your account has been suspended by an administrator.');
        return;
      }
      pushToast(error.message, 'error');
      return;
    }
    setConversations((data as ConversationSummary[]) || []);
  }, [forceSignOut, profile, pushToast]);

  const fetchAnnouncements = useCallback(async () => {
    if (!profile) return;
    const {data} = await supabase
      .from('announcements')
      .select('*')
      .order('created_at', {ascending: false})
      .limit(10);
    if (data) {
      setAnnouncements(data as Announcement[]);
    }
  }, [profile]);

  // Initial inbox & announcements load + heartbeat
  useEffect(() => {
    if (!profile) return;

    setLoadingConversations(true);
    Promise.all([
      fetchConversations(),
      fetchAnnouncements(),
      supabase.rpc('mark_all_delivered'),
      supabase.from('profiles').update({last_seen: new Date().toISOString()}).eq('id', profile.id),
    ]).finally(() => {
      setLoadingConversations(false);
    });

    const heartbeat = window.setInterval(() => {
      supabase
        .from('profiles')
        .update({last_seen: new Date().toISOString()})
        .eq('id', profile.id)
        .then(() => {});
    }, 60_000);

    return () => window.clearInterval(heartbeat);
  }, [fetchAnnouncements, fetchConversations, profile]);

  // Realtime Inbox + Announcements + Presence
  useEffect(() => {
    if (!profile) return;

    const inboxChannel = supabase
      .channel(`inbox:${profile.id}`)
      .on(
        'postgres_changes',
        {event: '*', schema: 'public', table: 'messages'},
        () => {
          supabase.rpc('mark_all_delivered').then(() => fetchConversations());
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'conversation_members',
          filter: `user_id=eq.${profile.id}`,
        },
        () => {
          fetchConversations();
        }
      )
      .on(
        'postgres_changes',
        {event: '*', schema: 'public', table: 'announcements'},
        () => {
          fetchAnnouncements();
        }
      )
      .subscribe();

    const presenceChannel = supabase.channel('cipher:presence', {
      config: {presence: {key: profile.id}},
    });

    presenceChannel
      .on('presence', {event: 'sync'}, () => {
        const state = presenceChannel.presenceState<PresenceStatePayload>();
        const online = new Set<string>();
        const typingMap = new Map<string, Set<string>>();

        Object.values(state).forEach((entries) => {
          entries.forEach((entry) => {
            if (entry.user_id) {
              online.add(entry.user_id);
              if (entry.typing_to) {
                const current = typingMap.get(entry.typing_to) || new Set<string>();
                current.add(entry.user_id);
                typingMap.set(entry.typing_to, current);
              }
            }
          });
        });

        setOnlineUserIds(online);
        setTypingConvPeers(typingMap);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await presenceChannel.track({
            user_id: profile.id,
            typing_to: null,
          });
        }
      });

    presenceChannelRef.current = presenceChannel;

    return () => {
      presenceChannelRef.current = null;
      supabase.removeChannel(inboxChannel);
      supabase.removeChannel(presenceChannel);
    };
  }, [fetchAnnouncements, fetchConversations, profile]);

  const handleTypingChange = useCallback(
    (conversationId: string, isTyping: boolean) => {
      if (!profile || !presenceChannelRef.current) return;
      presenceChannelRef.current.track({
        user_id: profile.id,
        typing_to: isTyping ? conversationId : null,
      });
    },
    [profile]
  );

  const selectedConversation = useMemo(
    () =>
      conversations.find((c) => c.conversation_id === selectedConversationId) || null,
    [conversations, selectedConversationId]
  );

  const unreadTotal = useMemo(
    () => conversations.reduce((sum, c) => sum + Number(c.unread_count || 0), 0),
    [conversations]
  );

  if (authLoading) {
    return (
      <div className="h-[100dvh] w-full flex items-center justify-center bg-[#F6F8FC] dark:bg-[#070B14]">
        <div className="flex flex-col items-center gap-4">
          <img
            src="/icon.svg"
            alt="Cipher"
            className="h-12 w-12 rounded-2xl animate-pulse"
            referrerPolicy="no-referrer"
          />
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Verifying private session...
          </p>
        </div>
      </div>
    );
  }

  if (!session || !profile) {
    return (
      <>
        <OfflineIndicator />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <AuthScreen
          theme={theme}
          onToggleTheme={toggleTheme}
          blockedNotice={blockedNotice}
          onClearBlockedNotice={() => setBlockedNotice(null)}
        />
      </>
    );
  }

  const isAdmin = profile.role === 'admin';
  const showMobileChat = Boolean(selectedConversation && activeTab === 'chats');

  return (
    <div className="h-[100dvh] w-full overflow-hidden bg-[#F6F8FC] dark:bg-[#070B14] text-slate-900 dark:text-slate-100 flex">
      <OfflineIndicator />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* Desktop Navigation Rail */}
      <aside
        aria-label="Primary navigation"
        className="hidden md:flex w-[72px] shrink-0 flex-col items-center justify-between border-r border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-[#0B101E]/95 py-4 backdrop-blur-xl"
      >
        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={() => navigateTab('chats', isAdmin)}
            aria-label="Cipher Chats"
            className="mb-3 rounded-2xl focus-visible:outline-2 focus-visible:outline-violet-500"
          >
            <img
              src="/icon.svg"
              alt="Cipher logo"
              className="h-10 w-10 rounded-xl shadow-md shadow-violet-500/20"
              referrerPolicy="no-referrer"
            />
          </button>

          <button
            type="button"
            onClick={() => navigateTab('chats', isAdmin)}
            aria-label="Chats"
            className={`relative min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition ${
              activeTab === 'chats'
                ? 'bg-gradient-to-br from-violet-500 to-pink-500 text-white shadow-md shadow-violet-500/25'
                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/[0.06]'
            }`}
          >
            <MessageSquare className="h-5 w-5" />
            {unreadTotal > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-pink-500 text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                {unreadTotal > 99 ? '99+' : unreadTotal}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => navigateTab('new-chat', isAdmin)}
            aria-label="Find user by handle"
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition ${
              activeTab === 'new-chat'
                ? 'bg-gradient-to-br from-violet-500 to-pink-500 text-white shadow-md shadow-violet-500/25'
                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/[0.06]'
            }`}
          >
            <Search className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => navigateTab('profile', isAdmin)}
            aria-label="Profile"
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition ${
              activeTab === 'profile'
                ? 'bg-gradient-to-br from-violet-500 to-pink-500 text-white shadow-md shadow-violet-500/25'
                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/[0.06]'
            }`}
          >
            <User className="h-5 w-5" />
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => navigateTab('admin', isAdmin)}
              aria-label="Admin Console"
              className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition ${
                activeTab === 'admin'
                  ? 'bg-gradient-to-br from-violet-500 to-pink-500 text-white shadow-md shadow-violet-500/25'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/[0.06]'
              }`}
            >
              <ShieldAlert className="h-5 w-5" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/[0.06] transition"
        >
          {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </button>
      </aside>

      {/* Desktop Conversation Sidebar (shown when on chats or new-chat or profile; hidden full-width for admin) */}
      {activeTab !== 'admin' && (
        <aside
          className={`${
            showMobileChat || activeTab !== 'chats' ? 'hidden md:flex' : 'flex'
          } w-full md:w-[340px] lg:w-[360px] shrink-0 flex-col border-r border-slate-200/80 dark:border-white/[0.08]`}
        >
          <ConversationList
            profile={profile}
            conversations={conversations}
            loading={loadingConversations}
            selectedConversationId={selectedConversationId}
            onlineUserIds={onlineUserIds}
            announcements={announcements}
            onSelectConversation={(id) => {
              setSelectedConversationId(id);
              setActiveTab('chats');
            }}
            onStartNewChat={() => navigateTab('new-chat', isAdmin)}
            onNotify={pushToast}
          />
        </aside>
      )}

      {/* Main Content Stage */}
      <main
        className={`flex-1 min-w-0 h-full ${
          !showMobileChat && activeTab === 'chats' ? 'hidden md:block' : 'block'
        }`}
      >
        {activeTab === 'admin' && isAdmin ? (
          <AdminPanel
            currentUser={profile}
            announcements={announcements}
            onAnnouncementsChanged={fetchAnnouncements}
            onNotify={pushToast}
          />
        ) : activeTab === 'profile' ? (
          <ProfileView
            profile={profile}
            theme={theme}
            onToggleTheme={toggleTheme}
            onProfileUpdated={setProfile}
            onSignOut={() => forceSignOut()}
            onNotify={pushToast}
          />
        ) : activeTab === 'new-chat' ? (
          <NewChatView
            ownUsername={profile.username}
            onConversationOpened={async (convId) => {
              await fetchConversations();
              setSelectedConversationId(convId);
              navigateTab('chats', isAdmin);
            }}
            onCancel={() => navigateTab('chats', isAdmin)}
          />
        ) : selectedConversation ? (
          <ChatWindow
            currentUser={profile}
            conversation={selectedConversation}
            isPeerOnline={onlineUserIds.has(selectedConversation.peer_id)}
            isPeerTyping={Boolean(
              typingConvPeers
                .get(selectedConversation.conversation_id)
                ?.has(selectedConversation.peer_id)
            )}
            onTypingChange={(typing) =>
              handleTypingChange(selectedConversation.conversation_id, typing)
            }
            onBack={() => setSelectedConversationId(null)}
            onRefreshConversations={fetchConversations}
            onAccountBlocked={() =>
              forceSignOut('Your account has been suspended by an administrator.')
            }
            onNotify={pushToast}
          />
        ) : (
          /* Desktop Empty Stage when no conversation is selected */
          <div className="h-full flex flex-col items-center justify-center text-center px-8">
            <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-violet-500/15 to-pink-500/15 border border-violet-500/20 flex items-center justify-center text-violet-500 mb-5">
              <Lock className="h-7 w-7" aria-hidden="true" />
            </div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Select a private conversation
            </h2>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed">
              Choose an existing thread on the left or start a new 1-to-1 chat using a member’s
              exact DRX handle.
            </p>
            <button
              type="button"
              onClick={() => navigateTab('new-chat', isAdmin)}
              className="mt-6 min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-violet-500 to-pink-500 text-sm font-semibold text-white shadow-lg shadow-violet-500/25 hover:opacity-95"
            >
              Start Chat by Handle
            </button>
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation (hidden when inside an active chat thread) */}
      {!showMobileChat && (
        <BottomNav
          activeTab={activeTab}
          isAdmin={isAdmin}
          unreadTotal={unreadTotal}
          onSelectTab={(tab) => navigateTab(tab, isAdmin)}
        />
      )}
    </div>
  );
}
