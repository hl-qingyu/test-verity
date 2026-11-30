import { createGuards } from './api/guards';
import { apiRequest } from './api/http';
import { overviewModules } from './overviewApi';

export const notificationStates = { COMPLETED: '已完成', FAILED: '失败', CANCELLED: '已取消' };
const g = createGuards('notification_response_invalid');

export async function readNotifications(signal: AbortSignal, before?: number) {
  const query = before ? `?before=${before}` : '';
  const page = g.obj(await apiRequest(`/api/notifications${query}`, { signal }));
  return {
    unread: g.int(page.unread, 0),
    next: g.nullable(page.next_before, g.int),
    items: g.list(
      page.items,
      (value) => {
        const item = g.obj(value);
        return {
          id: g.int(item.id),
          projectId: g.int(item.project_id),
          projectName: g.str(item.project_name),
          module: g.choice(item.module, overviewModules),
          recordId: g.int(item.record_id),
          title: g.str(item.title),
          status: g.choice(item.status, notificationStates),
          createdAt: g.str(item.created_at),
          read: g.nullable(item.read_at, g.str) !== null,
        };
      },
      20,
    ),
  };
}

export async function markNotificationRead(id?: number) {
  const path = id ? `/${id}/read` : '/read';
  const result = g.obj(await apiRequest(`/api/notifications${path}`, { method: 'PUT' }));
  if (result.ok !== true) g.invalid();
}
