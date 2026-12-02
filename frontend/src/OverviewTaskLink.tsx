import { taskCountsEvent } from './taskCountsChanged';
import { usePolling } from './usePolling';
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
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const refresh = (event: Event) => {
      if ((event as CustomEvent<number>).detail === projectId) setRevision((v) => v + 1);
    };
    window.addEventListener(taskCountsEvent, refresh);
    return () => window.removeEventListener(taskCountsEvent, refresh);
  }, [projectId]);
  usePolling({
    active: !!(counts?.queued || counts?.running),
    interval: 15000,
    refreshKey: `${projectId}:${revision}`,
    load: async (signal) => {
      try {
        const next = await readActiveTaskCounts(projectId, signal);
        if (signal.aborted) return;
        setCounts(next);
        onCounts(projectId, next);
      } catch {
        if (signal.aborted) return;
        setCounts(null);
        onCounts(projectId, null);
      }
    },
  });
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
