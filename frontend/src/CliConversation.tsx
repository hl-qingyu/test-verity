import './cli-workspace.css';
import { EmptyState } from './EmptyState';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import { apiRequest } from './api/http';
import { createGuards } from './api/guards';
import { Form } from './Form';
import { Owl } from './Owl';
import {
  nativeSessionUrl,
  nativeTurnFailure,
  sessionResponse,
  terminalEnabled,
} from './nativeTerminalApi';
import type { NativeSession } from './nativeTerminalApi';
import type { NativeCliWorkspace } from './NativeCliWorkspace';

type Message = { id: string; turn: string; role: 'user' | 'assistant' | 'activity'; text: string };
type MessageEvent = Message & { append: boolean };
const { obj } = createGuards('generation_response_invalid');
const messagesError = '暂时无法读取 CLI 对话。';
const accessErrors = new Set([
  'not_authenticated',
  'project_not_found',
  'project_access_denied',
  'analysis_terminal_not_found',
  'analysis_terminal_owner_only',
  'generation_owner_only',
  'generation_not_found',
  'analysis_record_deleted',
]);

function message(value: unknown): Message {
  const { id, turn, role, text } = obj(value);
  if (
    typeof id !== 'string' ||
    typeof turn !== 'string' ||
    typeof text !== 'string' ||
    (role !== 'assistant' && role !== 'user' && role !== 'activity')
  )
    throw Error('generation_response_invalid');
  return { id, turn, role, text };
}

async function readHistory(base: string, signal: AbortSignal, before: number | null = null) {
  const value = obj(
    await apiRequest(`${base}/history${before ? `?before=${before}` : ''}`, { signal }),
  );
  if (
    !Array.isArray(value.items) ||
    (value.before !== null &&
      (typeof value.before !== 'number' || !Number.isSafeInteger(value.before) || value.before < 1))
  )
    throw Error('generation_response_invalid');
  return {
    items: value.items.map(message),
    before: value.before as number | null,
    key: typeof value.conversation_key === 'string' ? value.conversation_key : '',
  };
}

const MessageCard = memo(function MessageCard({ item }: { item: Message }) {
  return (
    <article className={`code-chat-message${item.role === 'user' ? ' mine' : ''}`}>
      <strong>
        {item.role === 'user' ? '你' : item.role === 'activity' ? 'CLI 执行过程' : 'Codex'}
      </strong>
      <p>{item.text}</p>
    </article>
  );
});

const MessageList = memo(function MessageList({ messages }: { messages: Message[] }) {
  return messages.map((item) => <MessageCard key={item.id} item={item} />);
});

export function CliConversation({
  base,
  cancelInitial,
  initialCancelLabel,
  workspaceTitle,
  errorMessage,
  onInitialFinished,
  onClose,
  open = true,
  label = '整体',
  reference,
  reviewLabel = '查看 CLI 候选轮次',
  renderResults,
  cancelResume = (id) => `${base}/${id}/cancel`,
}: ComponentProps<typeof NativeCliWorkspace>) {
  const [session, setSession] = useState<NativeSession | null>(null);
  const [archived, setArchived] = useState<Message[]>([]);
  const [live, setLive] = useState<Message[]>([]);
  const [question, setQuestion] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [bound, setBound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [earlierBusy, setEarlierBusy] = useState(false);
  const [before, setBefore] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [streamError, setStreamError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [review, setReview] = useState(false);
  const [submitted, setSubmitted] = useState<{ text: string; stream: string } | null>(null);
  const callbacks = useRef({ errorMessage, onInitialFinished });
  callbacks.current = { errorMessage, onInitialFinished };
  const request = useRef({ id: '', text: '' });
  const mutating = useRef(false);
  const scope = useRef(new AbortController());
  const timeline = useRef<HTMLDivElement>(null);
  const stickToEnd = useRef(true);
  const historyAnchor = useRef<number | null>(null);
  const historyKey = useRef('');
  const earlierLoaded = useRef(false);
  const readScope = useRef<AbortController | null>(null);
  const active = session?.status === 'QUEUED' || session?.status === 'RUNNING';
  const stream = session ? nativeSessionUrl(base, session) : '';
  const streamKey = stream
    ? `${stream}:${session?.epoch || ''}:${session?.conversation_key || ''}`
    : '';

  const clearMessages = useCallback(() => {
    setArchived([]);
    setLive([]);
    setBefore(null);
    setSubmitted(null);
    earlierLoaded.current = false;
    stickToEnd.current = true;
  }, []);
  const accessLost = useCallback(() => {
    readScope.current?.abort();
    clearMessages();
    setLoading(false);
    setBound(false);
    setEnabled(false);
    setSession(null);
    historyKey.current = '';
  }, [clearMessages]);

  useEffect(() => {
    const controller = new AbortController();
    scope.current = controller;
    return () => controller.abort();
  }, [base]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    readScope.current = controller;
    const { signal } = controller;
    async function load() {
      try {
        const value = await apiRequest(base, { signal });
        if (signal.aborted) return;
        const current = sessionResponse(value);
        const nextKey = current?.conversation_key || '';
        if (historyKey.current !== nextKey) {
          historyKey.current = nextKey;
          clearMessages();
        }
        setSession(current);
        setEnabled(terminalEnabled(value));
        setBound(obj(value).generation_bound === true);
        const page = await readHistory(base, signal);
        if (signal.aborted || historyKey.current !== page.key) return;
        setArchived((old) =>
          [...new Map([...old, ...page.items].map((item) => [item.id, item])).values()].sort(
            (a, b) => Number(a.id) - Number(b.id),
          ),
        );
        if (!earlierLoaded.current) setBefore(page.before);
        setError('');
      } catch (reason) {
        if (signal.aborted) return;
        if (reason instanceof Error && accessErrors.has(reason.message)) accessLost();
        setError(callbacks.current.errorMessage(reason));
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [accessLost, base, clearMessages, open, refresh]);

  useEffect(() => {
    if (!stream) return;
    let disposed = false;
    let cursor = 0;
    let socket: WebSocket | undefined;
    let timer: number;
    let wasActive = false;
    // Batch replay and token bursts, but never delay the final message until reconnect.
    let pending: MessageEvent[] = [];
    let flushTimer: number | undefined;
    function flush() {
      window.clearTimeout(flushTimer);
      flushTimer = undefined;
      if (!pending.length) return;
      const events = pending;
      pending = [];
      setLive((current) => {
        const next = new Map(current.map((row) => [row.id, row]));
        for (const { append, ...item } of events) {
          next.set(item.id, {
            ...item,
            text: append ? (next.get(item.id)?.text || '') + item.text : item.text,
          });
        }
        return [...next.values()];
      });
    }
    function connect() {
      if (disposed) return;
      const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(
        `${protocol}//${location.host}${stream}/conversation?cursor=${cursor}`,
      );
      let ready = false;
      let complete = false;
      let finished = false;
      socket.onopen = () => {
        if (!disposed) setStreamError('');
      };
      socket.onmessage = (event) => {
        if (disposed) return;
        try {
          const frame = obj(JSON.parse(String(event.data)));
          if (frame.type === 'state') {
            flush();
            const status = sessionResponse(frame);
            complete = status?.status !== 'QUEUED' && status?.status !== 'RUNNING';
            if (complete && wasActive) {
              finished = true;
              if (status?.kind === 'generation') callbacks.current.onInitialFinished?.();
            }
            if (status?.conversation_key && status.conversation_key !== historyKey.current) {
              historyKey.current = status.conversation_key;
              clearMessages();
              setRefresh((value) => value + 1);
            }
            wasActive = !complete;
            setSession((old) => status && { ...old, ...status });
          } else if (frame.type === 'ready') {
            ready = true;
          } else if (
            frame.type === 'output' &&
            Array.isArray(frame.chunks) &&
            typeof frame.cursor === 'number' &&
            Number.isSafeInteger(frame.cursor) &&
            frame.cursor > cursor
          ) {
            const events: MessageEvent[] = frame.chunks.map((raw: unknown) => {
              const row = message(raw);
              if (typeof obj(raw).append !== 'boolean') throw Error('generation_response_invalid');
              return {
                ...row,
                id: `${streamKey}/${row.turn}/${row.id}`,
                append: obj(raw).append === true,
              };
            });
            cursor = frame.cursor;
            pending.push(...events);
            if (flushTimer === undefined) flushTimer = window.setTimeout(flush, 50);
          } else {
            throw Error('generation_response_invalid');
          }
        } catch {
          setStreamError(messagesError);
        }
      };
      socket.onclose = (event) => {
        if (disposed) return;
        flush();
        if (event.code === 1008) {
          accessLost();
          setStreamError('对话连接的访问权限已失效。');
        } else if (!complete || !ready) {
          setStreamError('对话连接已中断，正在重新连接…');
          timer = window.setTimeout(connect, 1500);
        } else if (finished) {
          setRefresh((value) => value + 1);
        }
      };
    }
    connect();
    return () => {
      disposed = true;
      window.clearTimeout(flushTimer);
      window.clearTimeout(timer);
      socket?.close();
    };
  }, [accessLost, clearMessages, stream, streamKey]);

  const messages = useMemo(() => {
    if (!live.length) return archived;
    const liveTurns = new Set(live.map((item) => `${item.turn}/${item.role}`));
    return [
      ...archived.filter((item) => !item.turn || !liveTurns.has(`${item.turn}/${item.role}`)),
      ...live,
    ];
  }, [archived, live]);
  const waitingQuestion = useMemo(
    () =>
      submitted &&
      !live.some((item) => item.role === 'user' && item.id.startsWith(`${submitted.stream}/`)),
    [live, submitted],
  );
  useEffect(() => {
    const element = timeline.current;
    if (!open || !element) return;
    if (historyAnchor.current !== null) {
      element.scrollTop = element.scrollHeight - historyAnchor.current;
      historyAnchor.current = null;
    } else if (stickToEnd.current) {
      element.scrollTop = element.scrollHeight;
    }
  }, [archived, live, open, submitted]);

  async function earlier() {
    if (before === null || earlierBusy) return;
    const { signal } = scope.current;
    setEarlierBusy(true);
    try {
      const page = await readHistory(base, signal, before);
      if (signal.aborted || historyKey.current !== page.key) return;
      if (timeline.current)
        historyAnchor.current = timeline.current.scrollHeight - timeline.current.scrollTop;
      setArchived((old) =>
        [...new Map([...page.items, ...old].map((item) => [item.id, item])).values()].sort(
          (a, b) => Number(a.id) - Number(b.id),
        ),
      );
      earlierLoaded.current = true;
      setBefore(page.before);
    } catch (reason) {
      if (!signal.aborted) setError(errorMessage(reason));
    } finally {
      if (!signal.aborted) setEarlierBusy(false);
    }
  }

  async function submit() {
    const text = question.trim();
    if (!text || mutating.current || active || !enabled || !session?.resumable) return;
    mutating.current = true;
    setBusy(true);
    setError('');
    const { signal } = scope.current;
    if (request.current.text !== text) request.current = { id: crypto.randomUUID(), text };
    try {
      const result = sessionResponse(
        await apiRequest(base, {
          method: 'POST',
          signal,
          body: JSON.stringify({ request_id: request.current.id, question: text }),
        }),
      );
      if (!result) throw Error('generation_response_invalid');
      if (signal.aborted) return;
      stickToEnd.current = true;
      setSession(result);
      setSubmitted({
        text,
        stream: `${nativeSessionUrl(base, result)}:${result.epoch || ''}:${result.conversation_key || ''}`,
      });
      setQuestion('');
      request.current = { id: '', text: '' };
    } catch (reason) {
      if (!signal.aborted) setError(errorMessage(reason));
    } finally {
      mutating.current = false;
      if (!signal.aborted) setBusy(false);
    }
  }

  async function cancel() {
    if (!session || mutating.current) return;
    mutating.current = true;
    setBusy(true);
    setError('');
    const { signal } = scope.current;
    try {
      await apiRequest(session.kind === 'generation' ? cancelInitial : cancelResume(session.id), {
        method: 'POST',
        signal,
      });
      if (signal.aborted) return;
      if (session.kind === 'generation') onInitialFinished?.();
      setRefresh((value) => value + 1);
    } catch (reason) {
      if (!signal.aborted) setError(errorMessage(reason));
    } finally {
      mutating.current = false;
      if (!signal.aborted) setBusy(false);
    }
  }

  const status =
    session &&
    ({
      QUEUED: '排队中',
      RUNNING: session.turn_status === 'completed' ? '本轮已完成' : '正在回复…',
      COMPLETED: '本轮已完成',
      FAILED: '本轮未完成',
      CANCELLED: '已取消',
    }[session.status] ||
      '正在读取状态…');
  const failure =
    error ||
    streamError ||
    nativeTurnFailure(session) ||
    (session?.status === 'FAILED' && session.error_code
      ? errorMessage(new Error(session.error_code))
      : '');
  const canSend = !!session?.resumable && enabled && !active && !busy;
  return (
    <section
      className="panel code-chat-main cli-conversation"
      hidden={!open}
      aria-label={workspaceTitle}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="panel-head">
        <div>
          <h2>{label}对话</h2>
          <p className="hint">Codex CLI</p>
        </div>
        <span className="hint" role="status">
          {status}
        </span>
      </div>
      <div
        className="code-chat-messages"
        ref={timeline}
        tabIndex={0}
        aria-label="历史消息"
        onScroll={(event) => {
          const element = event.currentTarget;
          stickToEnd.current = element.scrollHeight - element.scrollTop - element.clientHeight < 32;
        }}
      >
        {before !== null && (
          <button
            type="button"
            className="ghost small"
            disabled={earlierBusy}
            onClick={() => void earlier()}
          >
            更早的对话
          </button>
        )}
        {loading && (
          <p className="hint" role="status">
            正在读取对话…
          </p>
        )}
        {!loading &&
          !messages.length &&
          !waitingQuestion &&
          (active ? (
            <p className="hint" role="status">
              等待第一条消息…
            </p>
          ) : (
            <EmptyState compact title="暂无可显示的对话消息" />
          ))}
        <MessageList messages={messages} />
        {submitted && waitingQuestion && (
          <article className="code-chat-message mine">
            <strong>你</strong>
            <p>{submitted.text}</p>
          </article>
        )}
      </div>
      {bound && renderResults && (
        <details
          className="evidence cli-candidates"
          onToggle={(event) => setReview(event.currentTarget.open)}
        >
          <summary>{reviewLabel}</summary>
          {review && renderResults(session)}
        </details>
      )}
      <Form
        className="code-chat-compose"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {reference && <p className="hint">当前引用：{reference}</p>}
        <div className="owl-chat-field requirement-ui">
          <Owl size={30} follow />
          <label className="form-field field-label">
            继续追问
            <textarea
              rows={3}
              maxLength={10000}
              placeholder="输入想进一步核对的问题"
              value={question}
              disabled={!canSend}
              onChange={(event) => setQuestion(event.target.value)}
            />
          </label>
        </div>
        {failure && (
          <p className="form-error" role="alert">
            {failure}
          </p>
        )}
        <div className="between">
          <span className="hint">
            {loading
              ? ''
              : !enabled
                ? '当前会话仅可查看。'
                : !active && !session?.resumable
                  ? '暂无可续接的对话。'
                  : '发送会继续当前会话，可能计费。'}
          </span>
          <div className="row">
            {active && (
              <button
                type="button"
                className="danger"
                disabled={busy}
                onClick={() => void cancel()}
              >
                {session.kind === 'generation' ? initialCancelLabel : '取消本轮'}
              </button>
            )}
            <button type="submit" className="primary" disabled={!canSend || !question.trim()}>
              发送
            </button>
          </div>
        </div>
      </Form>
    </section>
  );
}
