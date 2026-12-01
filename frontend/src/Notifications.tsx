import { EmptyState } from './EmptyState';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiErrorMessage } from './api/http';
import { CaseDialog } from './CaseDialog';
import { Icon } from './Icon';
import { usePolling } from './usePolling';
import { markNotificationRead, notificationStates, readNotifications } from './notificationApi';
import { overviewHref, overviewModules } from './overviewApi';

type Page = Awaited<ReturnType<typeof readNotifications>>;
type Notification = Page['items'][number];

export function Notifications({
  selectProject,
  onSessionEnd,
  reportCompletion,
}: {
  selectProject: (projectId: number) => void;
  onSessionEnd: () => void;
  reportCompletion: (items: Notification[]) => void;
}) {
  const navigate = useNavigate();
  const trigger = useRef<HTMLButtonElement>(null);
  const operation = useRef(false);
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<Page | null>(null);
  const [unread, setUnread] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const showError = (reason: unknown) =>
    setError(
      apiErrorMessage(reason, onSessionEnd, {
        notification_not_found: '这条通知已不可用，请刷新列表。',
      }),
    );
  usePolling({
    interval: 15000,
    active: true,
    refreshKey: `${open}:${refresh}`,
    load: async (signal) => {
      try {
        const value = await readNotifications(signal);
        if (signal.aborted || operation.current) return;
        setUnread(value.unread);
        reportCompletion(value.items);
        if (open) setPage((current) => (current && current.items.length > 20 ? current : value));
        setError('');
      } catch (reason) {
        if (!signal.aborted && !operation.current) showError(reason);
      }
    },
  });

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  async function updateRead(item?: Notification) {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setError('');
    try {
      if (!item?.read) await markNotificationRead(item?.id);
      if (item) {
        close();
        selectProject(item.projectId);
        navigate(
          overviewHref(item.projectId, {
            module: item.module,
            record_id: item.recordId,
            record_type: item.module === 'generate' || item.module === 'coverage' ? 'run' : 'task',
          }),
        );
      } else {
        setUnread(0);
        setPage(
          (current) =>
            current && {
              ...current,
              unread: 0,
              items: current.items.map((entry) => ({ ...entry, read: true })),
            },
        );
      }
      setRefresh((value) => value + 1);
    } catch (reason) {
      showError(reason);
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="ghost small notification-trigger"
        aria-label={unread ? `通知，${unread} 条未读` : '通知'}
        aria-haspopup="dialog"
        onClick={() => {
          setPage(null);
          setOpen(true);
        }}
      >
        <Icon name="bell" />
        {unread > 0 && <span aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <CaseDialog
          title="通知"
          iconName="bell"
          size="md"
          busy={busy}
          onClose={close}
          className="notification-dialog"
        >
          <div className="between notification-toolbar">
            <span className="hint">{unread} 条未读</span>
            <button
              className="small"
              type="button"
              disabled={!unread || busy}
              onClick={() => void updateRead()}
            >
              全部已读
            </button>
          </div>
          {error && (
            <div className="notice error row" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="small"
                disabled={busy}
                onClick={() => setRefresh((value) => value + 1)}
              >
                重新读取
              </button>
            </div>
          )}
          {!page && !error && <p role="status">正在读取通知…</p>}
          {page && !page.items.length && (
            <EmptyState
              compact
              owl="sleep"
              title="暂无通知"
              description="分析任务完成后，通知会出现在这里。"
            />
          )}
          <ul className="notification-list">
            {page?.items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  disabled={busy}
                  data-unread={!item.read}
                  onClick={() => void updateRead(item)}
                >
                  <strong>{item.title}</strong>
                  <span
                    className={`badge ${item.status === 'COMPLETED' ? 'green' : item.status === 'FAILED' ? 'red' : ''}`}
                  >
                    {notificationStates[item.status]}
                  </span>
                  <small>
                    {item.projectName} · {overviewModules[item.module][0]} ·{' '}
                    {new Date(item.createdAt).toLocaleString('zh-CN')}
                  </small>
                  {!item.read && <span className="screen-reader">未读</span>}
                </button>
              </li>
            ))}
          </ul>
          {page?.next && (
            <button
              type="button"
              disabled={busy}
              className="small"
              onClick={() => {
                const before = page.next!;
                operation.current = true;
                setBusy(true);
                setError('');
                void readNotifications(AbortSignal.timeout(10000), before)
                  .then((value) => {
                    setPage({ ...value, items: [...page.items, ...value.items] });
                    setUnread(value.unread);
                  })
                  .catch(showError)
                  .finally(() => {
                    operation.current = false;
                    setBusy(false);
                  });
              }}
            >
              更多通知
            </button>
          )}
        </CaseDialog>
      )}
    </>
  );
}
