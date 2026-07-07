import { CheckCircle2, CircleAlert, CircleX, Info, X } from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export type AppMessageKind = 'success' | 'error' | 'warning' | 'info';

export interface AppMessage {
  id: string;
  kind: AppMessageKind;
  title: string;
  description?: string;
  progressPercent?: number;
  collapsed?: boolean;
  createdAt: number;
  durationMs: number;
  dedupeKey?: string;
}

export interface PublishAppMessageInput {
  title: string;
  description?: string;
  progressPercent?: number;
  durationMs?: number;
  dedupeKey?: string;
}

interface AppMessagesContextValue {
  messages: AppMessage[];
  latestMessage: AppMessage | null;
  unreadCount: number;
  isCenterOpen: boolean;
  success(input: PublishAppMessageInput): string;
  error(input: PublishAppMessageInput): string;
  warning(input: PublishAppMessageInput): string;
  info(input: PublishAppMessageInput): string;
  toggleCenter(): void;
  openCenter(): void;
  closeCenter(): void;
  dismiss(id: string): void;
  clear(): void;
}

const AppMessagesContext = createContext<AppMessagesContextValue | null>(null);

const maxVisibleMessages = 3;

export function resolveAppMessageDuration(kind: AppMessageKind) {
  if (kind === 'error') {
    return 6400;
  }
  if (kind === 'warning') {
    return 5000;
  }
  return 3600;
}

function createMessageId() {
  return `app-message-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
}

function createAppMessage(kind: AppMessageKind, input: PublishAppMessageInput, createId: () => string): AppMessage {
  return {
    id: createId(),
    kind,
    title: input.title,
    description: input.description,
    progressPercent: normalizeProgressPercent(input.progressPercent),
    createdAt: Date.now(),
    durationMs: input.durationMs ?? resolveAppMessageDuration(kind),
    dedupeKey: input.dedupeKey,
  };
}

function upsertAppMessage(messages: AppMessage[], message: AppMessage) {
  const previous = message.dedupeKey ? messages.find((item) => item.dedupeKey === message.dedupeKey) : undefined;
  if (previous?.collapsed && message.progressPercent !== undefined && message.progressPercent < 100) {
    message = { ...message, collapsed: true };
  }
  const deduped = message.dedupeKey ? messages.filter((item) => item.dedupeKey !== message.dedupeKey) : messages;
  return [...deduped, message].slice(-maxVisibleMessages);
}

function normalizeProgressPercent(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) {
    return undefined;
  }
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function createAppMessageController(options?: { createId?: () => string }) {
  const createId = options?.createId ?? createMessageId;
  let messages: AppMessage[] = [];
  const timeoutMap = new Map<string, ReturnType<typeof setTimeout>>();

  const publish = (kind: AppMessageKind, input: PublishAppMessageInput) => {
    const message = createAppMessage(kind, input, createId);
    const nextMessages = upsertAppMessage(messages, message);

    for (const staleMessage of messages) {
      if (nextMessages.some((item) => item.id === staleMessage.id)) {
        continue;
      }
      const timeoutId = timeoutMap.get(staleMessage.id);
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutMap.delete(staleMessage.id);
      }
    }

    if (message.dedupeKey) {
      for (const existing of messages) {
        if (existing.dedupeKey !== message.dedupeKey) {
          continue;
        }
        const timeoutId = timeoutMap.get(existing.id);
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutMap.delete(existing.id);
        }
      }
    }

    messages = nextMessages;
    if (message.progressPercent === undefined || message.progressPercent >= 100) {
      timeoutMap.set(
        message.id,
        setTimeout(() => {
          messages = messages.filter((item) => item.id !== message.id);
          timeoutMap.delete(message.id);
        }, message.durationMs),
      );
    }
    return message.id;
  };

  return {
    getSnapshot() {
      return { messages };
    },
    success(input: PublishAppMessageInput) {
      return publish('success', input);
    },
    error(input: PublishAppMessageInput) {
      return publish('error', input);
    },
    warning(input: PublishAppMessageInput) {
      return publish('warning', input);
    },
    info(input: PublishAppMessageInput) {
      return publish('info', input);
    },
    dismiss(id: string) {
      messages = dismissMessage(messages, id);
      const timeoutId = timeoutMap.get(id);
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutMap.delete(id);
      }
    },
    clear() {
      for (const timeoutId of timeoutMap.values()) {
        clearTimeout(timeoutId);
      }
      timeoutMap.clear();
      messages = [];
    },
  };
}

function isRunningProgressMessage(message: AppMessage) {
  return message.progressPercent !== undefined && message.progressPercent < 100;
}

function dismissMessage(messages: AppMessage[], id: string) {
  return messages.flatMap((message) => {
    if (message.id !== id) {
      return [message];
    }
    return isRunningProgressMessage(message) ? [{ ...message, collapsed: true }] : [];
  });
}

export function MessageProvider({
  children,
  initialMessages = [],
}: {
  children: ReactNode;
  initialMessages?: AppMessage[];
}) {
  const [messages, setMessages] = useState<AppMessage[]>(() => initialMessages.slice(-maxVisibleMessages));
  const [readIds, setReadIds] = useState<string[]>([]);
  const [isCenterOpen, setIsCenterOpen] = useState(false);
  const timeoutMapRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const collapsedProgressKeysRef = useRef(new Set<string>());

  useEffect(() => {
    const timeoutMap = timeoutMapRef.current;
    const messageIds = new Set(messages.map((message) => message.id));

    for (const [id, timeoutId] of timeoutMap.entries()) {
      if (!messageIds.has(id)) {
        clearTimeout(timeoutId);
        timeoutMap.delete(id);
      }
    }

    for (const message of messages) {
      if (isRunningProgressMessage(message)) {
        continue;
      }
      if (timeoutMap.has(message.id)) {
        continue;
      }
      const elapsed = Date.now() - message.createdAt;
      const remaining = Math.max(0, message.durationMs - elapsed);
      const timeoutId = setTimeout(() => {
        setMessages((current) => current.filter((item) => item.id !== message.id));
        timeoutMapRef.current.delete(message.id);
      }, remaining);
      timeoutMap.set(message.id, timeoutId);
    }

    return () => {
      for (const timeoutId of timeoutMap.values()) {
        clearTimeout(timeoutId);
      }
      timeoutMap.clear();
    };
  }, [messages]);

  useEffect(() => {
    const messageIdSet = new Set(messages.map((message) => message.id));
    setReadIds((current) => current.filter((id) => messageIdSet.has(id)));
    if (messages.length === 0) {
      setIsCenterOpen(false);
    }
  }, [messages]);

  useEffect(() => {
    if (!isCenterOpen || messages.length === 0) {
      return;
    }
    setReadIds((current) => {
      const readIdSet = new Set(current);
      let changed = false;
      for (const message of messages) {
        if (readIdSet.has(message.id)) {
          continue;
        }
        readIdSet.add(message.id);
        changed = true;
      }
      return changed ? Array.from(readIdSet) : current;
    });
  }, [isCenterOpen, messages]);

  const value = useMemo<AppMessagesContextValue>(() => {
    const latestMessage = messages.at(-1) ?? null;
    const readIdSet = new Set(readIds);
    const unreadCount = messages.reduce((count, message) => count + (readIdSet.has(message.id) ? 0 : 1), 0);

    const publish = (kind: AppMessageKind, input: PublishAppMessageInput) => {
      let message = createAppMessage(kind, input, createMessageId);
      if (message.dedupeKey && isRunningProgressMessage(message) && collapsedProgressKeysRef.current.has(message.dedupeKey)) {
        message = { ...message, collapsed: true };
      }
      if (message.dedupeKey && !isRunningProgressMessage(message)) {
        collapsedProgressKeysRef.current.delete(message.dedupeKey);
      }
      setMessages((current) => upsertAppMessage(current, message));
      setIsCenterOpen(!message.collapsed);
      return message.id;
    };

    return {
      messages,
      latestMessage,
      unreadCount,
      isCenterOpen,
      success(input) {
        return publish('success', input);
      },
      error(input) {
        return publish('error', input);
      },
      warning(input) {
        return publish('warning', input);
      },
      info(input) {
        return publish('info', input);
      },
      toggleCenter() {
        setIsCenterOpen((current) => (messages.length === 0 ? false : !current));
      },
      openCenter() {
        if (messages.length === 0) {
          return;
        }
        setIsCenterOpen(true);
      },
      closeCenter() {
        setIsCenterOpen(false);
      },
      dismiss(id) {
        setMessages((current) => {
          const target = current.find((message) => message.id === id);
          if (target?.dedupeKey && isRunningProgressMessage(target)) {
            collapsedProgressKeysRef.current.add(target.dedupeKey);
          }
          return dismissMessage(current, id);
        });
        setReadIds((current) => current.filter((readId) => readId !== id));
        setIsCenterOpen(false);
      },
      clear() {
        collapsedProgressKeysRef.current.clear();
        setMessages([]);
        setReadIds([]);
        setIsCenterOpen(false);
      },
    };
  }, [isCenterOpen, messages, readIds]);

  return <AppMessagesContext.Provider value={value}>{children}</AppMessagesContext.Provider>;
}

export function useAppMessages() {
  const context = useContext(AppMessagesContext);
  if (!context) {
    throw new Error('useAppMessages 必须在 MessageProvider 内使用。');
  }
  return context;
}

function getMessageIcon(kind: AppMessageKind) {
  if (kind === 'success') {
    return CheckCircle2;
  }
  if (kind === 'error') {
    return CircleX;
  }
  if (kind === 'warning') {
    return CircleAlert;
  }
  return Info;
}

export function MessageViewport() {
  const { messages, dismiss } = useAppMessages();

  return (
    <section className="gtw-message-viewport" aria-label="全局消息提醒" aria-live="polite" aria-atomic="false">
      {messages.map((message) => {
        if (message.collapsed) {
          return null;
        }
        const Icon = getMessageIcon(message.kind);
        return (
          <article
            key={message.id}
            className="gtw-message-card"
            data-kind={message.kind}
            role={message.kind === 'error' ? 'alert' : 'status'}
          >
            <div className="gtw-message-card__icon">
              <Icon size={18} strokeWidth={2} aria-hidden="true" />
            </div>
            <div className="gtw-message-card__content">
              <strong>{message.title}</strong>
              {message.description ? <p>{message.description}</p> : null}
              {message.progressPercent !== undefined ? (
                <div className="gtw-message-card__progress" aria-label={`进度 ${message.progressPercent}%`}>
                  <span style={{ width: `${message.progressPercent}%` }} />
                </div>
              ) : null}
            </div>
            <button
              type="button"
              className="gtw-message-card__close"
              onClick={() => dismiss(message.id)}
              aria-label={`关闭消息：${message.title}`}
            >
              <X size={15} strokeWidth={2} aria-hidden="true" />
            </button>
          </article>
        );
      })}
    </section>
  );
}
