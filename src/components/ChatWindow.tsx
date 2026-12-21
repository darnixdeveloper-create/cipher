import React, {useCallback, useEffect, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  Copy,
  Flag,
  Image as ImageIcon,
  MoreVertical,
  Send,
  ShieldAlert,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatDateSeparator,
  formatLastSeen,
  formatMessageTime,
  isSameCalendarDay,
} from '../lib/formatters';
import {
  getSignedImageUrl,
  MAX_MESSAGE_LENGTH,
  sanitizeMessageInput,
  supabase,
  validateImageFile,
} from '../lib/supabase';
import type {ChatMessage, ConversationSummary, Profile} from '../types';
import {Avatar} from './Avatar';

interface ChatWindowProps {
  currentUser: Profile;
  conversation: ConversationSummary;
  isPeerOnline: boolean;
  isPeerTyping: boolean;
  onTypingChange: (isTyping: boolean) => void;
  onBack?: () => void;
  onRefreshConversations: () => void;
  onAccountBlocked: () => void;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const PAGE_SIZE = 30;
const QUICK_EMOJIS = [
  '😀', '😂', '🥹', '😍', '😎', '🤔', '🙌', '👏',
  '🔥', '✨', '💜', '🩷', '🎉', '🔒', '👀', '💯',
  '👍', '🙏', '🥳', '🤝', '🚀', '⚡', '🫶', '🫡',
];

const PrivateImageAttachment: React.FC<{
  imagePath: string;
  onOpenLightbox: (url: string) => void;
}> = ({imagePath, onOpenLightbox}) => {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getSignedImageUrl(imagePath).then((signed) => {
      if (active) {
        setUrl(signed);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [imagePath]);

  if (loading) {
    return (
      <div className="h-44 w-56 rounded-xl bg-black/15 dark:bg-white/10 animate-pulse mb-1.5" />
    );
  }

  if (!url) {
    return (
      <div className="rounded-xl bg-black/10 dark:bg-white/10 px-3 py-2 text-xs opacity-75 mb-1">
        Image unavailable
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpenLightbox(url)}
      className="block overflow-hidden rounded-xl mb-1.5 focus-visible:outline-2 focus-visible:outline-white"
    >
      <img
        src={url}
        alt="Encrypted attachment"
        referrerPolicy="no-referrer"
        className="max-h-64 max-w-[240px] sm:max-w-[280px] rounded-xl object-cover transition hover:brightness-95"
      />
    </button>
  );
};

export const ChatWindow: React.FC<ChatWindowProps> = ({
  currentUser,
  conversation,
  isPeerOnline,
  isPeerTyping,
  onTypingChange,
  onBack,
  onRefreshConversations,
  onAccountBlocked,
  onNotify,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [activeMessageMenu, setActiveMessageMenu] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<{
    messageId: string | null;
    label: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const isNearBottomRef = useRef(true);

  const conversationBlocked =
    conversation.blocked_by_me || conversation.has_blocked_me || conversation.peer_is_blocked;

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({top: el.scrollHeight, behavior});
  }, []);

  const refreshConversationsRef = useRef(onRefreshConversations);
  refreshConversationsRef.current = onRefreshConversations;

  const markAsRead = useCallback(async () => {
    await supabase.rpc('mark_conversation_read', {
      p_conversation_id: conversation.conversation_id,
    });
    refreshConversationsRef.current();
  }, [conversation.conversation_id]);

  // Initial load of latest 30 messages
  useEffect(() => {
    let active = true;
    setLoadingInitial(true);
    setMessages([]);
    setHasMoreOlder(false);
    setActiveMessageMenu(null);
    setShowHeaderMenu(false);

    const loadLatest = async () => {
      const {data, error} = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', conversation.conversation_id)
        .order('created_at', {ascending: false})
        .limit(PAGE_SIZE);

      if (!active) return;

      if (error) {
        onNotify(error.message, 'error');
        setLoadingInitial(false);
        return;
      }

      const rows = ((data as ChatMessage[]) || []).reverse();
      setMessages(rows);
      setHasMoreOlder(rows.length === PAGE_SIZE);
      setLoadingInitial(false);

      window.requestAnimationFrame(() => {
        scrollToBottom('auto');
      });

      markAsRead();
    };

    loadLatest();

    return () => {
      active = false;
    };
  }, [conversation.conversation_id, markAsRead, onNotify, scrollToBottom]);

  // Realtime subscription for messages in the active conversation
  useEffect(() => {
    const channel = supabase
      .channel(`messages:${conversation.conversation_id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversation.conversation_id}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const incoming = payload.new as ChatMessage;
            if (incoming.deleted_for?.includes(currentUser.id)) return;

            setMessages((prev) => {
              if (prev.some((m) => m.id === incoming.id)) return prev;
              return [...prev, incoming];
            });

            if (incoming.sender_id !== currentUser.id) {
              markAsRead();
            }

            if (isNearBottomRef.current || incoming.sender_id === currentUser.id) {
              window.requestAnimationFrame(() => scrollToBottom('smooth'));
            }
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as ChatMessage;
            if (updated.deleted_for?.includes(currentUser.id)) {
              setMessages((prev) => prev.filter((m) => m.id !== updated.id));
              return;
            }
            setMessages((prev) =>
              prev.map((m) => (m.id === updated.id ? updated : m))
            );
          } else if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as {id: string};
            setMessages((prev) => prev.filter((m) => m.id !== oldRow.id));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversation.conversation_id, currentUser.id, markAsRead, scrollToBottom]);

  // Infinite scroll older messages (30 at a time)
  const loadOlderMessages = useCallback(async () => {
    if (loadingOlder || !hasMoreOlder || messages.length === 0) return;
    const container = scrollContainerRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;

    setLoadingOlder(true);
    const oldestTimestamp = messages[0].created_at;

    const {data, error} = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', conversation.conversation_id)
      .lt('created_at', oldestTimestamp)
      .order('created_at', {ascending: false})
      .limit(PAGE_SIZE);

    setLoadingOlder(false);
    if (error) {
      onNotify('Failed to load older messages', 'error');
      return;
    }

    const olderRows = ((data as ChatMessage[]) || []).reverse();
    setHasMoreOlder(olderRows.length === PAGE_SIZE);
    if (olderRows.length === 0) return;

    setMessages((prev) => {
      const existingIds = new Set(prev.map((m) => m.id));
      const uniqueOlder = olderRows.filter((m) => !existingIds.has(m.id));
      return [...uniqueOlder, ...prev];
    });

    window.requestAnimationFrame(() => {
      if (container) {
        const newScrollHeight = container.scrollHeight;
        container.scrollTop = newScrollHeight - prevScrollHeight;
      }
    });
  }, [conversation.conversation_id, hasMoreOlder, loadingOlder, messages, onNotify]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    isNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (el.scrollTop < 80 && hasMoreOlder && !loadingOlder) {
      loadOlderMessages();
    }
  };

  // Cleanup preview object URL
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const err = validateImageFile(file);
    if (err) {
      onNotify(err, 'error');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const clearSelectedFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    onTypingChange(val.trim().length > 0);
    if (typingTimeoutRef.current) {
      window.clearTimeout(typingTimeoutRef.current);
    }
    typingTimeoutRef.current = window.setTimeout(() => {
      onTypingChange(false);
    }, 2400);
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (sending || conversationBlocked) return;

    const cleanText = sanitizeMessageInput(draft);
    if (!cleanText && !selectedFile) return;

    if (cleanText.length > MAX_MESSAGE_LENGTH) {
      onNotify(`Message exceeds ${MAX_MESSAGE_LENGTH} characters.`, 'error');
      return;
    }

    setSending(true);
    onTypingChange(false);
    setShowEmojiPicker(false);

    try {
      let uploadedPath: string | null = null;
      let uploadedMime: string | null = null;

      if (selectedFile) {
        const ext =
          selectedFile.type === 'image/png'
            ? 'png'
            : selectedFile.type === 'image/webp'
              ? 'webp'
              : 'jpg';
        const filePath = `${conversation.conversation_id}/${currentUser.id}/${crypto.randomUUID()}.${ext}`;
        const {error: uploadErr} = await supabase.storage
          .from('chat-images')
          .upload(filePath, selectedFile, {
            contentType: selectedFile.type,
            upsert: false,
          });

        if (uploadErr) {
          onNotify(uploadErr.message, 'error');
          setSending(false);
          return;
        }
        uploadedPath = filePath;
        uploadedMime = selectedFile.type;
      }

      const {data, error} = await supabase
        .from('messages')
        .insert({
          conversation_id: conversation.conversation_id,
          sender_id: currentUser.id,
          content: cleanText || null,
          image_path: uploadedPath,
          image_mime: uploadedMime,
        })
        .select('*')
        .single();

      if (error) {
        if (error.message.toLowerCase().includes('account is blocked')) {
          onAccountBlocked();
          return;
        }
        onNotify(error.message, 'error');
        return;
      }

      if (data) {
        const inserted = data as ChatMessage;
        setMessages((prev) =>
          prev.some((m) => m.id === inserted.id) ? prev : [...prev, inserted]
        );
      }

      setDraft('');
      clearSelectedFile();
      window.requestAnimationFrame(() => scrollToBottom('smooth'));
      onRefreshConversations();
    } finally {
      setSending(false);
    }
  };

  const handleDeleteForMe = async (messageId: string) => {
    setActiveMessageMenu(null);
    const {error} = await supabase.rpc('delete_message_for_me', {
      p_message_id: messageId,
    });
    if (error) {
      onNotify(error.message, 'error');
      return;
    }
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
    onRefreshConversations();
  };

  const handleDeleteForEveryone = async (msg: ChatMessage) => {
    setActiveMessageMenu(null);
    const {error} = await supabase.rpc('delete_message_for_everyone', {
      p_message_id: msg.id,
    });
    if (error) {
      onNotify(error.message, 'error');
      return;
    }
    if (msg.image_path) {
      await supabase.storage.from('chat-images').remove([msg.image_path]);
    }
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msg.id
          ? {...m, deleted_for_everyone: true, content: null, image_path: null}
          : m
      )
    );
    onRefreshConversations();
  };

  const handleToggleBlockPeer = async () => {
    setShowHeaderMenu(false);
    if (conversation.blocked_by_me) {
      const {error} = await supabase
        .from('blocks')
        .delete()
        .eq('blocker_id', currentUser.id)
        .eq('blocked_id', conversation.peer_id);
      if (error) {
        onNotify(error.message, 'error');
        return;
      }
      onNotify(`Unblocked ${conversation.peer_username}`, 'success');
    } else {
      const {error} = await supabase.from('blocks').insert({
        blocker_id: currentUser.id,
        blocked_id: conversation.peer_id,
      });
      if (error) {
        onNotify(error.message, 'error');
        return;
      }
      onNotify(`Blocked ${conversation.peer_username}`, 'info');
    }
    onRefreshConversations();
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget) return;
    const trimmed = reportReason.trim();
    if (trimmed.length < 3) {
      onNotify('Please describe the reason (at least 3 characters).', 'error');
      return;
    }

    setSubmittingReport(true);
    const {error} = await supabase.from('reports').insert({
      reporter_id: currentUser.id,
      reported_user_id: conversation.peer_id,
      message_id: reportTarget.messageId,
      reason: trimmed.slice(0, 500),
    });
    setSubmittingReport(false);

    if (error) {
      onNotify(error.message, 'error');
      return;
    }

    onNotify('Report submitted for admin review.', 'success');
    setReportTarget(null);
    setReportReason('');
  };

  return (
    <div className="relative flex h-full flex-col bg-[#F6F8FC] dark:bg-[#070B14]">
      {/* Sticky Top Chat Header */}
      <header className="relative z-20 flex items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-[#0B101E]/85 px-3 sm:px-5 py-2.5 pt-safe backdrop-blur-xl">
        <div className="flex items-center gap-2.5 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to conversations"
              className="md:hidden min-h-[44px] min-w-[44px] -ml-1 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <Avatar
            username={conversation.peer_username}
            color={conversation.peer_avatar_color}
            size="md"
            isOnline={isPeerOnline && !conversationBlocked}
          />
          <div className="min-w-0">
            <h2 className="font-mono text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              {conversation.peer_username}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {conversationBlocked
                ? 'Messaging restricted'
                : isPeerTyping
                  ? 'Typing...'
                  : isPeerOnline
                    ? 'Online now'
                    : formatLastSeen(conversation.peer_last_seen)}
            </p>
          </div>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowHeaderMenu((prev) => !prev)}
            aria-label="Conversation options"
            aria-expanded={showHeaderMenu}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <MoreVertical className="h-5 w-5" />
          </button>

          {showHeaderMenu && (
            <div className="absolute right-0 mt-1.5 w-48 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111829] p-1.5 shadow-2xl z-30">
              <button
                type="button"
                onClick={() => {
                  setShowHeaderMenu(false);
                  setReportTarget({
                    messageId: null,
                    label: `Report ${conversation.peer_username}`,
                  });
                }}
                className="w-full min-h-[40px] flex items-center gap-2.5 rounded-xl px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
              >
                <Flag className="h-4 w-4 text-amber-500" />
                <span>Report User</span>
              </button>
              <button
                type="button"
                onClick={handleToggleBlockPeer}
                className="w-full min-h-[40px] flex items-center gap-2.5 rounded-xl px-3 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
              >
                <Ban className="h-4 w-4" />
                <span>{conversation.blocked_by_me ? 'Unblock User' : 'Block User'}</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Messages Feed */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        onClick={() => {
          setShowHeaderMenu(false);
          setActiveMessageMenu(null);
        }}
        className="flex-1 overflow-y-auto cipher-scroll px-3 sm:px-6 py-4 space-y-1"
      >
        {loadingOlder && (
          <div className="py-2 text-center text-xs text-slate-500 dark:text-slate-400">
            Loading older messages...
          </div>
        )}

        {loadingInitial ? (
          <div className="space-y-4 py-4" aria-label="Loading messages">
            {[false, true, false, true].map((mine, idx) => (
              <div key={idx} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`h-14 rounded-2xl animate-pulse ${
                    mine
                      ? 'w-52 bg-violet-500/20'
                      : 'w-60 bg-slate-200 dark:bg-white/[0.06]'
                  }`}
                />
              </div>
            ))}
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-12">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-violet-500/15 to-pink-500/15 border border-violet-500/20 flex items-center justify-center text-violet-500 mb-3">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Direct line with {conversation.peer_username}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-xs">
              Messages sent here are private to you and {conversation.peer_username}. Say hello
              below.
            </p>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const prev = messages[idx - 1];
            const next = messages[idx + 1];
            const isMine = msg.sender_id === currentUser.id;
            const showDateSeparator =
              !prev || !isSameCalendarDay(prev.created_at, msg.created_at);
            const sameSenderAsPrev =
              Boolean(prev) &&
              prev.sender_id === msg.sender_id &&
              !showDateSeparator &&
              new Date(msg.created_at).getTime() - new Date(prev.created_at).getTime() <
                5 * 60_000;
            const sameSenderAsNext =
              Boolean(next) &&
              next.sender_id === msg.sender_id &&
              isSameCalendarDay(msg.created_at, next.created_at) &&
              new Date(next.created_at).getTime() - new Date(msg.created_at).getTime() <
                5 * 60_000;

            return (
              <React.Fragment key={msg.id}>
                {showDateSeparator && (
                  <div className="flex justify-center py-3">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {formatDateSeparator(msg.created_at)}
                    </span>
                  </div>
                )}

                <motion.div
                  initial={{opacity: 0, y: 8}}
                  animate={{opacity: 1, y: 0}}
                  transition={{duration: 0.16}}
                  className={`group relative flex ${isMine ? 'justify-end' : 'justify-start'} ${
                    sameSenderAsPrev ? 'mt-0.5' : 'mt-3'
                  }`}
                >
                  <div
                    className={`relative max-w-[82%] sm:max-w-[68%] flex items-end gap-1.5 ${
                      isMine ? 'flex-row-reverse' : 'flex-row'
                    }`}
                  >
                    {/* Bubble */}
                    <div
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setActiveMessageMenu(msg.id);
                      }}
                      className={`rounded-2xl px-3.5 py-2.5 shadow-sm ${
                        msg.deleted_for_everyone
                          ? 'border border-slate-200 dark:border-white/10 bg-slate-100/80 dark:bg-white/[0.03] text-slate-500 dark:text-slate-400 italic'
                          : isMine
                            ? 'bg-gradient-to-br from-violet-500 to-pink-500 text-white shadow-violet-500/15'
                            : 'bg-white dark:bg-[#141D32] border border-slate-200/80 dark:border-white/[0.07] text-slate-900 dark:text-slate-100'
                      } ${
                        isMine
                          ? sameSenderAsNext
                            ? 'rounded-br-md'
                            : ''
                          : sameSenderAsNext
                            ? 'rounded-bl-md'
                            : ''
                      }`}
                    >
                      {msg.deleted_for_everyone ? (
                        <p className="text-xs">This message was deleted</p>
                      ) : (
                        <>
                          {msg.image_path && (
                            <PrivateImageAttachment
                              imagePath={msg.image_path}
                              onOpenLightbox={setLightboxUrl}
                            />
                          )}
                          {msg.content && (
                            <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">
                              {msg.content}
                            </p>
                          )}
                        </>
                      )}

                      <div
                        className={`mt-1 flex items-center justify-end gap-1 text-[10px] tabular-nums ${
                          msg.deleted_for_everyone
                            ? 'text-slate-400'
                            : isMine
                              ? 'text-white/80'
                              : 'text-slate-400 dark:text-slate-400'
                        }`}
                      >
                        <span>{formatMessageTime(msg.created_at)}</span>
                        {isMine && !msg.deleted_for_everyone && (
                          <span aria-label={`Message ${msg.status}`}>
                            {msg.status === 'read' ? (
                              <CheckCheck className="h-3.5 w-3.5 text-cyan-200" />
                            ) : msg.status === 'delivered' ? (
                              <CheckCheck className="h-3.5 w-3.5 text-white/75" />
                            ) : (
                              <Check className="h-3.5 w-3.5 text-white/75" />
                            )}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Message action button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveMessageMenu((prevMenu) =>
                          prevMenu === msg.id ? null : msg.id
                        );
                      }}
                      aria-label="Message actions"
                      className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white transition"
                    >
                      <MoreVertical className="h-3.5 w-3.5" />
                    </button>

                    {/* Message dropdown */}
                    {activeMessageMenu === msg.id && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className={`absolute bottom-full mb-1.5 z-30 w-44 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111829] p-1.5 shadow-2xl ${
                          isMine ? 'right-0' : 'left-0'
                        }`}
                      >
                        {msg.content && !msg.deleted_for_everyone && (
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(msg.content || '');
                              setActiveMessageMenu(null);
                              onNotify('Message copied', 'success');
                            }}
                            className="w-full min-h-[38px] flex items-center gap-2 rounded-xl px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy Text</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteForMe(msg.id)}
                          className="w-full min-h-[38px] flex items-center gap-2 rounded-xl px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete for me</span>
                        </button>
                        {isMine && !msg.deleted_for_everyone && (
                          <button
                            type="button"
                            onClick={() => handleDeleteForEveryone(msg)}
                            className="w-full min-h-[38px] flex items-center gap-2 rounded-xl px-2.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete for everyone</span>
                          </button>
                        )}
                        {!isMine && !msg.deleted_for_everyone && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveMessageMenu(null);
                              setReportTarget({
                                messageId: msg.id,
                                label: `Report message from ${conversation.peer_username}`,
                              });
                            }}
                            className="w-full min-h-[38px] flex items-center gap-2 rounded-xl px-2.5 text-xs font-medium text-amber-600 dark:text-amber-400 hover:bg-amber-500/10"
                          >
                            <Flag className="h-3.5 w-3.5" />
                            <span>Report Message</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </motion.div>
              </React.Fragment>
            );
          })
        )}

        {/* Live Typing Bubble */}
        <AnimatePresence>
          {isPeerTyping && !conversationBlocked && (
            <motion.div
              initial={{opacity: 0, y: 6}}
              animate={{opacity: 1, y: 0}}
              exit={{opacity: 0, y: 4}}
              className="flex justify-start pt-2"
            >
              <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white dark:bg-[#141D32] px-4 py-2.5 flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-violet-500 animate-bounce [animation-delay:-0.2s]" />
                <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-500 animate-bounce [animation-delay:-0.1s]" />
                <span className="h-1.5 w-1.5 rounded-full bg-pink-500 animate-bounce" />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Composer */}
      <div className="relative z-20 border-t border-slate-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-[#0B101E]/90 px-3 sm:px-5 py-3 pb-safe backdrop-blur-xl">
        {conversationBlocked ? (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-100 dark:bg-white/[0.04] px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
            <span>
              {conversation.blocked_by_me
                ? `You blocked ${conversation.peer_username}.`
                : 'You cannot send messages in this conversation.'}
            </span>
            {conversation.blocked_by_me && (
              <button
                type="button"
                onClick={handleToggleBlockPeer}
                className="min-h-[34px] px-3 rounded-lg bg-violet-500 text-white font-semibold"
              >
                Unblock
              </button>
            )}
          </div>
        ) : (
          <form onSubmit={handleSend} className="space-y-2">
            {/* Image preview chip */}
            {previewUrl && (
              <div className="relative inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/[0.05] p-1.5">
                <img
                  src={previewUrl}
                  alt="Upload preview"
                  className="h-16 w-16 rounded-lg object-cover"
                />
                <button
                  type="button"
                  onClick={clearSelectedFile}
                  aria-label="Remove selected image"
                  className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg bg-black/50 text-white hover:bg-black/70"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Emoji Quick Picker */}
            {showEmojiPicker && (
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111829] p-2.5 shadow-xl grid grid-cols-8 gap-1">
                {QUICK_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleDraftChange(`${draft}${emoji}`)}
                    className="min-h-[40px] rounded-xl text-lg hover:bg-slate-100 dark:hover:bg-white/10 transition"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Attach image"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] shrink-0"
              >
                <ImageIcon className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={() => setShowEmojiPicker((prev) => !prev)}
                aria-label="Toggle emoji picker"
                aria-expanded={showEmojiPicker}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08] shrink-0"
              >
                <Smile className="h-5 w-5" />
              </button>

              <textarea
                rows={1}
                value={draft}
                maxLength={MAX_MESSAGE_LENGTH}
                onChange={(e) => handleDraftChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder={`Message ${conversation.peer_username}...`}
                aria-label="Message input"
                className="flex-1 min-h-[44px] max-h-32 resize-none rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.05] px-3.5 py-2.5 text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
              />

              <button
                type="submit"
                disabled={sending || (!draft.trim() && !selectedFile)}
                aria-label="Send message"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-gradient-to-r from-violet-500 to-pink-500 text-white shadow-md shadow-violet-500/25 transition hover:opacity-95 active:scale-95 disabled:opacity-40 shrink-0"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Lightbox Modal */}
      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="Close image preview"
            className="absolute top-4 right-4 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/10 text-white"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Full size attachment"
            referrerPolicy="no-referrer"
            className="max-h-[85dvh] max-w-full rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}

      {/* Report Modal */}
      {reportTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
        >
          <form
            onSubmit={handleSubmitReport}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111829] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 id="report-dialog-title" className="font-display text-lg font-bold">
                {reportTarget.label}
              </h3>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                aria-label="Close report dialog"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Reports are reviewed privately by Cipher administrators.
            </p>
            <textarea
              rows={3}
              required
              maxLength={500}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Describe the abuse, spam, or policy violation..."
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] p-3 text-slate-900 dark:text-white focus:border-violet-500 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReport}
                className="min-h-[42px] px-4 rounded-xl bg-gradient-to-r from-violet-500 to-pink-500 text-xs font-semibold text-white disabled:opacity-60"
              >
                {submittingReport ? 'Submitting...' : 'Submit Report'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
