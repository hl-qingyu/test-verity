import { useEffect, useState } from 'react';
import { apiErrorMessage, apiRequest } from './api/http';

const states = {
  pending: '等待检测',
  not_installed: '未检测到 CLI',
  running: '检测中',
  passed: '通过',
  failed: '失败',
  unavailable: '检测状态暂不可用',
};
const checks = { read_turn: '只读文件与完整回复', cancel: '运行中取消与清理' };
const outcomes = { passed: '通过', failed: '失败', timeout: '超时' };
type Report = {
  status: keyof typeof states;
  version?: string | null;
  checked_at?: string;
  checks?: Partial<Record<keyof typeof checks, keyof typeof outcomes>>;
};

function parseReport(input: unknown): Report {
  if (!input || typeof input !== 'object') throw new Error('invalid_response');
  const value = input as Record<string, unknown>;
  if (
    !Object.hasOwn(states, String(value.status)) ||
    (value.version != null && typeof value.version !== 'string') ||
    (value.checked_at !== undefined &&
      (typeof value.checked_at !== 'string' || !Number.isFinite(Date.parse(value.checked_at)))) ||
    (value.checks !== undefined &&
      (!value.checks ||
        typeof value.checks !== 'object' ||
        Array.isArray(value.checks) ||
        !Object.entries(value.checks).every(
          ([k, v]) => Object.hasOwn(checks, k) && Object.hasOwn(outcomes, String(v)),
        )))
  ) {
    throw new Error('invalid_response');
  }
  return value as Report;
}

export function CLICompatibility({ onSessionEnd }: { onSessionEnd: () => void }) {
  const [report, setReport] = useState<Report>({ status: 'pending' });
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function load() {
      let delay = 30000;
      try {
        const value = parseReport(
          await apiRequest<unknown>('/api/ai-service/cli/compatibility', {
            signal: controller.signal,
            timeoutMs: 10000,
          }),
        );
        if (controller.signal.aborted) return;
        setReport(value);
        if (value.status === 'running' || value.status === 'pending') delay = 3000;
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof Error && error.message === 'not_authenticated') {
          apiErrorMessage(error, onSessionEnd, {});
          return;
        }
        setReport({ status: 'unavailable' });
      }
      timer = window.setTimeout(() => void load(), delay);
    }
    void load();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [onSessionEnd]);
  return (
    <div className="cli-compatibility mb" role="status">
      <strong>CLI 兼容回归 · {states[report.status]}</strong>
      {report.version && <span>{report.version}</span>}
      {report.checked_at && (
        <time dateTime={report.checked_at}>
          {new Date(report.checked_at).toLocaleString('zh-CN')}
        </time>
      )}
      {report.checks &&
        Object.entries(checks).map(([key, label]) => {
          const value = report.checks?.[key as keyof typeof checks];
          return (
            value && (
              <span key={key} className={value === 'passed' ? '' : 'form-error'}>
                {label} · {outcomes[value]}
              </span>
            )
          );
        })}
    </div>
  );
}
