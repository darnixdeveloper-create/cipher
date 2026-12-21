import React, {useState} from 'react';
import {motion} from 'motion/react';
import {ArrowRight, Lock, Search, UserPlus} from 'lucide-react';
import {normalizeHandleQuery, supabase} from '../lib/supabase';

interface NewChatViewProps {
  ownUsername: string;
  onConversationOpened: (conversationId: string) => void;
  onCancel?: () => void;
}

export const NewChatView: React.FC<NewChatViewProps> = ({
  ownUsername,
  onConversationOpened,
  onCancel,
}) => {
  const [handleInput, setHandleInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const normalized = normalizeHandleQuery(handleInput);
    if (!normalized || normalized.length < 4) {
      setErrorMsg('Enter a valid handle such as DRX-001.');
      return;
    }

    if (normalized === ownUsername.toUpperCase()) {
      setErrorMsg('You cannot start a conversation with yourself.');
      return;
    }

    setSearching(true);
    try {
      const {data, error} = await supabase.rpc('start_or_get_conversation', {
        p_target_username: normalized,
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.conversation_id) {
        setErrorMsg('Unable to open conversation.');
        return;
      }

      setHandleInput('');
      onConversationOpened(row.conversation_id);
    } catch {
      setErrorMsg('Network error while starting conversation.');
    } finally {
      setSearching(false);
    }
  };

  return (
    <motion.div
      initial={{opacity: 0, y: 10}}
      animate={{opacity: 1, y: 0}}
      transition={{duration: 0.22}}
      className="h-full overflow-y-auto px-5 py-6 sm:px-8 flex items-center justify-center pb-24 md:pb-8"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-[#111829]/85 p-6 sm:p-8 shadow-xl backdrop-blur-xl">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-pink-500 text-white shadow-lg shadow-violet-500/25 mb-5">
          <UserPlus className="h-5 w-5" aria-hidden="true" />
        </div>

        <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Start a Private Chat
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          Enter the exact Cipher handle of the person you want to message. Usernames are never
          browsable in a public directory.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="target-handle"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Recipient Handle
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="target-handle"
                type="text"
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value.toUpperCase())}
                placeholder="DRX-007"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                className="w-full min-h-[48px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.04] pl-10 pr-4 font-mono uppercase tracking-wide text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
              />
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-600 dark:text-rose-300"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex items-center gap-3">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[46px] px-4 rounded-xl border border-slate-200 dark:border-white/10 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={searching}
              className="flex-1 min-h-[46px] rounded-xl bg-gradient-to-r from-violet-500 to-pink-500 px-4 text-sm font-semibold text-white shadow-lg shadow-violet-500/25 hover:opacity-95 active:scale-[0.99] disabled:opacity-60 flex items-center justify-center gap-2"
            >
              <span>{searching ? 'Locating...' : 'Open Private Chat'}</span>
              {!searching && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </form>

        <div className="mt-5 pt-4 border-t border-slate-200/70 dark:border-white/[0.06] flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Lock className="h-3.5 w-3.5 shrink-0 text-violet-500" aria-hidden="true" />
          <span>Your handle is {ownUsername}. Share it only with trusted contacts.</span>
        </div>
      </div>
    </motion.div>
  );
};
