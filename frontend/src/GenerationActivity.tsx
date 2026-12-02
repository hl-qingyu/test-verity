import { useEffect, useState } from 'react';
import { generationDuration } from './generationPage';
import type { GenerationRecord } from './generationPage';
import { generationFailure } from './generationApi';

export function GenerationDuration({ timings }: Pick<GenerationRecord, 'timings'>) {
  const [now, setNow] = useState(Date.now());
  const running = timings?.some((t) => t.startedAt && !t.finishedAt);
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  return (
    <small title="时:分:秒；累计各批次本次执行，不含排队及历史重试。取消或中断按最后保存进度计算。">
      耗时 {generationDuration(timings, now)}
    </small>
  );
}
export function GenerationCallDiagnostics({
  values,
}: {
  values?: Record<string, string | number>;
}) {
  if (!values || !Object.keys(values).length) return null;
  return (
    <details>
      <summary>调用诊断</summary>
      <dl>
        {[
          ['请求ID', values.request_id],
          ['响应ID', values.response_id],
          ['HTTP状态', values.upstream_http_status || values.http_status],
          ['供应商错误代码', values.upstream_code],
          ['供应商错误类型', values.upstream_type],
          ['结束事件', values.termination],
          ['调用耗时（秒）', values.elapsed_seconds],
          ['供应商报告超时（秒）', values.reported_timeout_seconds],
        ]
          .filter(([, value]) => value !== undefined)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className="mono">{value}</dd>
            </div>
          ))}
      </dl>
    </details>
  );
}

export function GenerationActivity({
  record,
  onRetry,
  onRevalidate,
  candidateBase,
  busy = false,
}: {
  record: Pick<GenerationRecord, 'batches'> & Partial<Pick<GenerationRecord, 'nativeRounds'>>;
  onRetry?: (id: number) => void;
  onRevalidate?: (id: number) => void;
  candidateBase?: string;
  busy?: boolean;
}) {
  const [now, setNow] = useState(Date.now());
  // The API returns native rounds in descending result time.
  const latestRound = record.nativeRounds?.[0];
  const isActive = (status: string) => status === 'QUEUED' || status === 'RUNNING';
  const attemptTime = (b: GenerationRecord['batches'][number]) =>
    Date.parse(b.progressAt || b.startedAt || '') || 0;
  const active = record.batches.some((b) => isActive(b.status));
  const newerBatch = latestRound
    ? record.batches
        .filter(
          (b) =>
            !b.nativeResultId &&
            (isActive(b.status) ||
              (['FAILED', 'COMPLETED', 'CANCELLED'].includes(b.status) &&
                attemptTime(b) > Date.parse(latestRound.timestamp))),
        )
        .sort(
          (a, b) =>
            Number(isActive(b.status)) - Number(isActive(a.status)) ||
            attemptTime(b) - attemptTime(a),
        )[0]
    : undefined;
  const visibleBatches = latestRound
    ? newerBatch && newerBatch.status !== 'COMPLETED'
      ? [newerBatch]
      : []
    : record.batches.filter((b) => isActive(b.status) || b.status === 'FAILED');
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  const phases: Record<string, string> = {
    cli_native_running: '原生CLI执行中',
    preparing: '准备调用资料',
    request_sent: '连接AI，等待响应',
    connected: '已连接，等待AI输出',
    receiving: '正在接收AI响应',
    validating_response: '正在校验AI响应',
    validating_report: '正在校验并保存候选',
    completed: '候选已保存',
    cli_starting: '正在启动CLI',
    cli_waiting: 'CLI已启动，等待模型结果',
    cli_reasoning: 'CLI正在推理',
    cli_reading: 'CLI正在读取固定资料',
    cli_failed: 'CLI执行失败',
  };
  const categories: Record<string, string> = {
    context_limit: '上下文容量超限',
    output_limit: '输出容量超限',
    timeout: '上游超时',
    quota: '额度不足',
    rate_limit: '请求限流',
    authentication: '认证失败',
    model_unavailable: '模型不可用',
    overloaded: '服务繁忙',
    connection: '连接异常',
    parameters: '参数被拒绝',
    unknown: '供应商未提供可识别原因',
  };
  return (
    <div className="generation-activity-list">
      {visibleBatches.map((b) => {
        const d = b.diagnostics || {},
          running = b.status === 'RUNNING',
          waiting = b.status === 'QUEUED';
        const elapsed = b.startedAt
          ? Math.max(0, Math.floor((now - Date.parse(b.startedAt)) / 1000))
          : null;
        return (
          <section
            className="generation-activity evidence"
            key={b.key}
            aria-busy={running || waiting}
          >
            <div className="row">
              {(running || waiting) && <span className="generation-spinner" aria-hidden="true" />}
              <strong role="status">
                {waiting
                  ? '排队中 · 等待后台开始'
                  : running
                    ? `正在生成 · ${phases[String(d.phase)] || '等待AI完成'}`
                    : b.status === 'CANCELLED'
                      ? '生成已取消'
                      : b.candidateAvailable
                        ? 'AI已返回 · 候选待核对'
                        : '生成失败'}
              </strong>
              {running && elapsed !== null && (
                <span className="hint">
                  已运行 {Math.floor(elapsed / 60)}分{elapsed % 60}秒
                </span>
              )}
            </div>
            {(running || waiting) && <p className="hint">任务在后台继续，可离开页面。</p>}
            {typeof d.received_bytes === 'number' && (
              <p className="hint">
                {d.call_mode === 'CODEX_EXEC' ? 'CLI事件已接收' : '已接收'}{' '}
                {d.received_bytes.toLocaleString()} 字节 · 输出文字{' '}
                {Number(d.output_characters || 0).toLocaleString()} 字符
              </p>
            )}
            {b.status === 'FAILED' && (
              <p className="form-error">
                {b.candidateAvailable
                  ? '原始响应已保存，结果校验未通过；可查看候选并免费重新校验'
                  : categories[String(d.error_category)] || '调用失败，未保存详细上游原因'}{' '}
                · {generationFailure(b.reason)}
              </p>
            )}
            {b.status === 'FAILED' && b.candidateAvailable && b.id && (
              <div className="row">
                {candidateBase && (
                  <a className="button-link small" href={`${candidateBase}/${b.id}/candidate`}>
                    下载原始候选
                  </a>
                )}
                {onRevalidate && (
                  <button className="small" disabled={busy} onClick={() => onRevalidate(b.id!)}>
                    重新校验（不调用AI）
                  </button>
                )}
              </div>
            )}
            {b.status === 'FAILED' && !b.nativeResultId && onRetry && b.id && (
              <button className="small" disabled={busy} onClick={() => onRetry(b.id!)}>
                人工重试（使用本人AI，可能计费）
              </button>
            )}
            <GenerationCallDiagnostics values={b.diagnostics} />
          </section>
        );
      })}
    </div>
  );
}
