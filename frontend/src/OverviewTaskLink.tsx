import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Owl } from './Owl';
import { readActiveTaskCounts } from './overviewApi';

export function OverviewTaskLink({
  projectId,
  onCounts,
}: {
  projectId: number;
  onCounts: (projectId: number, counts: { queued: number; running: number } | null) => void;
}) {
  const [counts, setCounts] = useState<{ queued: number; running: number } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function refresh() {
      if (loading || document.hidden || controller.signal.aborted) return;
      loading = true;
      try {
        const counts = await readActiveTaskCounts(projectId, controller.signal);
        if (!controller.signal.aborted) {
          setCounts(counts);
          onCounts(projectId, counts);
        }
      } catch {
        if (!controller.signal.aborted) {
          setCounts(null);
          onCounts(projectId, null);
        }
      } finally {
        loading = false;
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 15000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [projectId, onCounts]);
  if (!counts || (!counts.queued && !counts.running)) return null;
  const label = `${counts.queued + counts.running} 个分析执行中`;
  return (
    <Link className="owl-task" to="/?view=running" aria-label={label} title="查看执行中的分析">
      <Owl size={34} state="read" />
      <span>
        <strong>{label}</strong>
        <small>
          排队 {counts.queued} · 分析中 {counts.running}
        </small>
      </span>
    </Link>
  );
}
