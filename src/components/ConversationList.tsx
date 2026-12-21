import React, {useState} from 'react';
import {motion} from 'motion/react';
import {
  Check,
  CheckCheck,
  Copy,
  Image as ImageIcon,
  Megaphone,
  MessageSquarePlus,
  Search,
  X,
} from 'lucide-react';
import {formatConversationTime} from '../lib/formatters';
import type {Announcement, ConversationSummary, Profile} from '../types';
import {Avatar} from './Avatar';

interface ConversationListProps {
  profile: Profile;
  conversations: ConversationSummary[];
  loading: boolean;
  selectedConversationId: string | null;
  onlineUserIds: Set<string>;
  announcements: Announcement[];
  onSelectConversation: (conversationId: string) => void;
  onStartNewChat: () => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const ConversationList: React.FC<ConversationListProps> = ({
  profile,
  conversations,
  loading,
  selectedConversationId,
  onlineUserIds,
  announcements,
  onSelectConversation,
  onStartNewChat,
  onNotify,
}) => {
  const [filterText, setFilterText] = useState('');
  const [copiedHandle, setCopiedHandle] = useState(false);
  const [dismissedAnnouncementId, setDismissedAnnouncementId] = useState<string | null>(null);

  const latestAnnouncement = announcements[0] || null;
  const showAnnouncement =
    latestAnnouncement && latestAnnouncement.id !== dismissedAnnouncementId;

  const filtered = conversations.filter((conv) =>
    conv.peer_username.toLowerCase().includes(filterText.trim().toLowerCase())
  );

  const handleCopySelf = async () => {
    try {
      await navigator.clipboard.writeText(profile.username);
      setCopiedHandle(true);
      onNotify(`Copied ${profile.username}`, 'success');
      window.setTimeout(() => setCopiedHandle(false), 1800);
    } catch {
      onNotify('Unable to copy handle', 'error');
    }
  };

  return (
    <div className="flex h-full flex-col bg-white/65 dark:bg-[#0B101E]/80 backdrop-blur-xl">
      {/* Header with user handle + copy button */}
      <div className="px-4 pt-4 pb-3 pt-safe border-b border-slate-200/70 dark:border-white/[0.07] space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icon.svg"
              alt="Cipher"
              className="h-8 w-8 rounded-xl shrink-0"
              referrerPolicy="no-referrer"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-sm font-bold text-slate-900 dark:text-white truncate">
                  {profile.username}
                </span>
                <button
                  type="button"
                  onClick={handleCopySelf}
                  aria-label="Copy your handle"
                  className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-white/10 transition"
                >
                  {copiedHandle ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Private Inbox</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onStartNewChat}
            aria-label="Start new chat by handle"
            className="min-h-[40px] px-3 rounded-xl bg-gradient-to-r from-violet-500 to-pink-500 text-xs font-semibold text-white shadow-md shadow-violet-500/20 hover:opacity-95 active:scale-[0.98] transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
            <span>New Chat</span>
          </button>
        </div>

        {/* Filter existing conversations */}
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter chats by handle..."
            aria-label="Filter conversations"
            className="w-full min-h-[40px] rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-100/70 dark:bg-white/[0.04] pl-9 pr-3 text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Global Admin Announcement */}
      {showAnnouncement && (
        <div className="mx-3 mt-3 rounded-2xl border border-violet-500/25 bg-gradient-to-br from-violet-500/10 to-pink-500/10 p-3.5">
          <div className="flex items-start gap-2.5">
            <Megaphone className="h-4 w-4 text-violet-500 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {latestAnnouncement.title}
              </p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {latestAnnouncement.body}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDismissedAnnouncementId(latestAnnouncement.id)}
              aria-label="Dismiss announcement"
              className="min-h-[28px] min-w-[28px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Conversation List */}
      <div className="flex-1 overflow-y-auto cipher-scroll px-2 py-2 pb-24 md:pb-4">
        {loading ? (
          <div className="space-y-2 p-2" aria-label="Loading conversations">
            {Array.from({length: 5}).map((_, i) => (
              <div
                key={i}
                className="flex items-center gap-3 rounded-2xl p-3 animate-pulse bg-slate-200/40 dark:bg-white/[0.03]"
              >
                <div className="h-11 w-11 rounded-2xl bg-slate-300/60 dark:bg-white/10 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-24 rounded bg-slate-300/60 dark:bg-white/10" />
                  <div className="h-3 w-40 rounded bg-slate-300/50 dark:bg-white/[0.06]" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center px-6 py-16">
            <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-violet-500/15 to-pink-500/15 border border-violet-500/20 flex items-center justify-center text-violet-500 mb-4">
              <MessageSquarePlus className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {filterText ? 'No matching chats' : 'No private chats yet'}
            </p>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 max-w-[240px] leading-relaxed">
              {filterText
                ? 'Try a different DRX handle or start a new conversation.'
                : 'Enter someone’s handle like DRX-002 to start a private 1-to-1 conversation.'}
            </p>
            {!filterText && (
              <button
                type="button"
                onClick={onStartNewChat}
                className="mt-5 min-h-[42px] px-4 rounded-xl bg-gradient-to-r from-violet-500 to-pink-500 text-xs font-semibold text-white shadow-md shadow-violet-500/20"
              >
                Find User by Handle
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-1">
            {filtered.map((conv) => {
              const isSelected = conv.conversation_id === selectedConversationId;
              const isOnline = onlineUserIds.has(conv.peer_id);
              const isOwnLast = conv.last_message_sender_id === profile.id;

              let preview = 'Say hello securely';
              if (conv.last_message_deleted_for_everyone) {
                preview = 'Message deleted';
              } else if (conv.last_message_content) {
                preview = conv.last_message_content;
              } else if (conv.last_message_has_image) {
                preview = 'Photo attachment';
              }

              return (
                <motion.button
                  key={conv.conversation_id}
                  type="button"
                  whileTap={{scale: 0.99}}
                  onClick={() => onSelectConversation(conv.conversation_id)}
                  className={`w-full flex items-center gap-3 rounded-2xl p-3 text-left transition min-h-[68px] ${
                    isSelected
                      ? 'bg-gradient-to-r from-violet-500/15 to-pink-500/10 ring-1 ring-violet-500/30'
                      : 'hover:bg-slate-200/50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <Avatar
                    username={conv.peer_username}
                    color={conv.peer_avatar_color}
                    size="md"
                    isOnline={isOnline}
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {conv.peer_username}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {formatConversationTime(
                          conv.last_message_created_at || conv.updated_at
                        )}
                      </span>
                    </div>

                    <div className="mt-1 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 text-xs text-slate-600 dark:text-slate-400">
                        {isOwnLast && conv.last_message_status && !conv.last_message_deleted_for_everyone && (
                          <span className="shrink-0" aria-label={`Status: ${conv.last_message_status}`}>
                            {conv.last_message_status === 'read' ? (
                              <CheckCheck className="h-3.5 w-3.5 text-violet-500" />
                            ) : conv.last_message_status === 'delivered' ? (
                              <CheckCheck className="h-3.5 w-3.5 text-slate-400" />
                            ) : (
                              <Check className="h-3.5 w-3.5 text-slate-400" />
                            )}
                          </span>
                        )}
                        {!conv.last_message_content &&
                          conv.last_message_has_image &&
                          !conv.last_message_deleted_for_everyone && (
                            <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                        <span
                          className={`truncate ${
                            conv.last_message_deleted_for_everyone ? 'italic opacity-75' : ''
                          }`}
                        >
                          {preview}
                        </span>
                      </div>

                      {conv.unread_count > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-gradient-to-r from-violet-500 to-pink-500 text-[11px] font-bold text-white flex items-center justify-center tabular-nums shrink-0">
                          {conv.unread_count > 99 ? '99+' : conv.unread_count}
                        </span>
                      )}
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
