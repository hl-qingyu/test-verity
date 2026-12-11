import { AnalysisSteps } from './AnalysisSteps';
import type { AISelection } from './aiConfiguration';
import { callModeName, readSelectedAI } from './aiConfiguration';
import { PrototypeDirectoryFiles } from './PrototypeDirectoryFiles';
import { useEffect, useState } from 'react';
import { apiRequest } from './api/http';
import { CaseDialog } from './CaseDialog';
import { Form } from './Form';
import { FormSelect } from './FormSelect';
import { PrototypeLinkPages } from './PrototypeLinkPages';
import type { LinkSelection } from './PrototypeLinkPages';
import { parseRiskAnalysisTask, riskError, riskOptions } from './riskApi';
import type { MaterialOption, RiskAnalysisTask } from './riskApi';
import { DialogDraftNotice } from './DialogDraftNotice';
import {
  dialogDraftKey,
  readDialogDraft,
  useDialogDraft,
  useDialogDraftSync,
} from './dialogDrafts';

export function StartAnalysis({
  project,
  base,
  retry,
  materialSelection,
  onClose,
  onStarted,
  onSessionEnd,
}: {
  project: number;
  base: string;
  retry: RiskAnalysisTask | null;
  materialSelection: string;
  onClose: () => void;
  onStarted: (task: RiskAnalysisTask) => void;
  onSessionEnd: () => void;
}) {
  const [options, setOptions] = useState<MaterialOption[]>([]);
  const [selected, setSelected] = useState<Record<number, number | null>>(
    Object.fromEntries(
      (retry?.selections || []).map((item) => [item.document_id, item.version_id]),
    ),
  );
  const [linkPages, setLinkPages] = useState<Record<number, LinkSelection>>(
    Object.fromEntries(
      (retry?.selections || [])
        .filter((s) => s.paths.length)
        .map((s) => [s.document_id, { paths: s.paths, snapshot: s.snapshot }]),
    ),
  );
  // Name and focus only; materials and versions are picked again (a retry keeps its own picks).
  const initialTyped = {
    title: retry ? `${retry.title} · 重新分析` : '',
    focus: retry?.focus || '',
  };
  const draftKey = dialogDraftKey('new-risk-analysis', project, retry?.id);
  const savedTyped = readDialogDraft<typeof initialTyped>(draftKey);
  const [title, setTitle] = useState(savedTyped?.title ?? initialTyped.title);
  const [focus, setFocus] = useState(savedTyped?.focus ?? initialTyped.focus);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ai, setAi] = useState('正在读取个人AI配置…');
  const [aiSelection, setAISelection] = useState<AISelection | null>(null);
  useEffect(() => {
    const c = new AbortController();
    riskOptions(`${base}/options`, c.signal)
      .then((value) => {
        if (c.signal.aborted) return;
        setOptions(value);
        if (materialSelection) {
          const ids = new Set(materialSelection.split(',').map(Number));
          const matches = value.filter(
            (item) => ids.has(item.id) && item.kind === 'FILE' && item.versions.length,
          );
          setSelected(Object.fromEntries(matches.map((item) => [item.id, item.versions[0].id])));
          if (matches.length !== ids.size) setError('部分所选资料已不可用，请核对资料范围。');
        }
      })
      .catch((reason) => {
        if (!c.signal.aborted) setError(riskError(reason, onSessionEnd));
      });
    readSelectedAI(c.signal)
      .then((value) => {
        if (!c.signal.aborted) setAISelection(value.personal);
        if (!c.signal.aborted)
          setAi(
            value.personal
              ? `${callModeName(value.personal.call_mode)} · ${value.personal.name} · ${value.personal.model}`
              : '个人配置未设置',
          );
      })
      .catch((reason) => {
        if (!c.signal.aborted) setError(riskError(reason, onSessionEnd));
      });
    return () => c.abort();
  }, [base, materialSelection, onSessionEnd]);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (step === 0) {
      if (!title.trim()) {
        setError('请填写名称。');
        return;
      }
      setError('');
      setStep(1);
      return;
    }
    const selections =
      retry?.selections ||
      Object.entries(selected).map(([document_id, version_id]) => {
        const id = Number(document_id);
        return {
          document_id: id,
          version_id,
          ...(options.find((o) => o.id === id)?.kind === 'LINK' ||
          options.find((o) => o.id === id)?.kind === 'DIRECTORY'
            ? {
                paths: linkPages[id]?.paths || [],
                snapshot: linkPages[id]?.snapshot || '',
                url:
                  options.find((o) => o.id === id)?.kind === 'LINK'
                    ? options.find((o) => o.id === id)?.url || null
                    : null,
              }
            : {}),
        };
      });
    if (!selections.length) {
      setError('需求资料或原型资料至少选择一项。');
      return;
    }
    if (
      !retry &&
      selections.some(
        (s) =>
          ['LINK', 'DIRECTORY'].includes(options.find((o) => o.id === s.document_id)?.kind || '') &&
          !('paths' in s && s.paths?.length),
      )
    ) {
      setError('请先读取原型链接并选择具体页面。');
      return;
    }
    if (step === 1) {
      setError('');
      setStep(2);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const raw = await apiRequest(`/api/projects/${project}/requirements/risk-analyses`, {
        method: 'POST',
        body: JSON.stringify({
          request_id: crypto.randomUUID(),
          title,
          focus,
          selections,
          retry_of: retry?.id || null,
          ai_version: aiSelection?.version,
          ai_call_mode: aiSelection?.call_mode,
          ai_preference_version: aiSelection?.preference_version,
        }),
      });
      const task = parseRiskAnalysisTask(raw);
      draft.clear();
      onStarted(task);
    } catch (reason) {
      setError(riskError(reason, onSessionEnd));
    } finally {
      setBusy(false);
    }
  }
  function materialRow(item: MaterialOption) {
    const checked = Object.hasOwn(selected, item.id);
    return (
      <div className="risk-material-row" key={item.id}>
        <label className="risk-source-check">
          <input
            type="checkbox"
            checked={checked}
            disabled={busy || (['FILE', 'DIRECTORY'].includes(item.kind) && !item.versions.length)}
            onChange={(event) => {
              if (event.target.checked && error === '需求资料或原型资料至少选择一项。')
                setError('');
              setSelected((current) => {
                const next = { ...current };
                if (event.target.checked)
                  next[item.id] = ['FILE', 'DIRECTORY'].includes(item.kind)
                    ? item.versions[0]?.id || null
                    : null;
                else delete next[item.id];
                return next;
              });
            }}
          />{' '}
          <span>
            <strong>
              {item.kind === 'FILE'
                ? item.versions.find((v) => v.id === selected[item.id])?.filename ||
                  item.versions[0]?.filename ||
                  item.name
                : item.name}
            </strong>
            <small className="hint">
              {['FILE', 'DIRECTORY'].includes(item.kind)
                ? '固定版本文件'
                : item.kind === 'LINK'
                  ? '原型链接 · 选择页面后读取正文'
                  : 'GitHub · 固定提交与已选文件'}
            </small>
          </span>
        </label>
        {checked && ['FILE', 'DIRECTORY'].includes(item.kind) && (
          <FormSelect
            label="固定版本"
            value={String(selected[item.id] || '')}
            onChange={(value) => {
              setSelected((current) => ({ ...current, [item.id]: Number(value) }));
              if (item.kind === 'DIRECTORY')
                setLinkPages((current) => ({ ...current, [item.id]: { paths: [], snapshot: '' } }));
            }}
            disabled={busy}
            options={item.versions.map((version) => ({
              value: String(version.id),
              label: `v${version.number} · ${version.filename}`,
            }))}
          />
        )}
        {checked && item.kind === 'DIRECTORY' && selected[item.id] && !retry && (
          <PrototypeDirectoryFiles
            key={`${item.id}:${selected[item.id]}`}
            projectId={project}
            documentId={item.id}
            versionId={selected[item.id]!}
            value={linkPages[item.id]?.paths || []}
            onChange={(paths) =>
              setLinkPages((current) => ({ ...current, [item.id]: { paths, snapshot: '' } }))
            }
            onSessionEnd={onSessionEnd}
            disabled={busy}
          />
        )}
        {checked && item.kind === 'LINK' && !retry && (
          <PrototypeLinkPages
            projectId={project}
            documentId={item.id}
            value={linkPages[item.id] || { paths: [], snapshot: '' }}
            onChange={(value) => setLinkPages((current) => ({ ...current, [item.id]: value }))}
            onSessionEnd={onSessionEnd}
            disabled={busy}
          />
        )}
        {checked && !['FILE', 'DIRECTORY'].includes(item.kind) && (
          <p className="hint">
            {item.kind === 'LINK'
              ? retry
                ? '沿用原报告的所选页面范围。'
                : '只读取所选页面的 HTML 和原型说明，不执行脚本。'
              : '使用已固定提交和已选文件。'}
          </p>
        )}
      </div>
    );
  }
  const [step, setStep] = useState(0);
  // Draft hooks come last so the dialog's existing hook order is unchanged.
  const draft = useDialogDraft<typeof initialTyped>(draftKey);
  useDialogDraftSync(
    draft,
    { title, focus },
    title !== initialTyped.title || focus !== initialTyped.focus,
  );
  return (
    <CaseDialog
      iconName="stars"
      title={retry ? '重试分析会话' : '新建分析会话'}
      size={retry ? 'md' : 'lg'}
      busy={busy}
      onClose={onClose}
      footer={
        <footer>
          {error && (
            <p className="dialog-submit-alert" role="alert">
              {error}
            </p>
          )}
          <div className="row prototype-editor-footer">
            <button type="button" onClick={onClose} disabled={busy}>
              取消
            </button>
            {step > 0 && (
              <button type="button" disabled={busy} onClick={() => setStep(step - 1)}>
                上一步
              </button>
            )}
            <button
              type="submit"
              form="start-risk-analysis"
              className="primary"
              disabled={busy || (step === 2 && !retry && !options.length)}
            >
              {busy ? '正在保存…' : step < 2 ? '下一步' : '开始分析'}
            </button>
          </div>
        </footer>
      }
      wide
      className="prototype-editor-dialog risk-analysis-dialog requirement-ui"
    >
      <Form
        id="start-risk-analysis"
        className="prototype-editor-form"
        onSubmit={(event) => void submit(event)}
      >
        <div className="prototype-editor-content">
          <AnalysisSteps labels={['会话名称', '资料与版本', '确认']} step={step} />
          <fieldset
            className="analysis-step-fields"
            hidden={step !== 0}
            disabled={busy || step !== 0}
          >
            <DialogDraftNotice
              draft={draft}
              disabled={busy}
              onDiscard={() => {
                setTitle(initialTyped.title);
                setFocus(initialTyped.focus);
              }}
            />
            <label className="field-label">
              <span className="field-caption">会话名称</span>
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                required
                maxLength={200}
                disabled={busy}
              />
            </label>
          </fieldset>
          <fieldset
            className="analysis-step-fields"
            hidden={step !== 1}
            disabled={busy || step !== 1}
          >
            {retry ? (
              <section className="evidence">
                <strong>沿用原报告的所选资料快照</strong>
                <p>{retry.selections.length} 份固定资料</p>
                <p className="hint">重试将创建新报告；修改资料范围请新建分析。</p>
              </section>
            ) : (
              <div className="risk-source-picker">
                <p className="hint">至少选择一份需求或原型资料。</p>
                {(['REQUIREMENT', 'PROTOTYPE'] as const).map((purpose) => (
                  <fieldset className="risk-source-group" key={purpose}>
                    <legend>
                      {purpose === 'REQUIREMENT' ? '需求资料（可选）' : '原型资料（可选）'}
                    </legend>
                    {purpose === 'REQUIREMENT' ? (
                      options
                        .filter((item) => item.purpose === purpose)
                        .map((item) => (
                          <div className="evidence" key={item.id}>
                            {materialRow(item)}
                          </div>
                        ))
                    ) : (
                      <>
                        {options.some(
                          (item) =>
                            item.purpose === purpose && ['FILE', 'DIRECTORY'].includes(item.kind),
                        ) && (
                          <div className="evidence">
                            {options
                              .filter(
                                (item) =>
                                  item.purpose === purpose &&
                                  ['FILE', 'DIRECTORY'].includes(item.kind),
                              )
                              .map(materialRow)}
                          </div>
                        )}
                        <h4 className="mt">原型链接</h4>
                        {options
                          .filter((item) => item.purpose === purpose && item.kind === 'LINK')
                          .map((item) => (
                            <div className="evidence" key={item.id}>
                              {materialRow(item)}
                            </div>
                          ))}
                        {!options.some(
                          (item) => item.purpose === purpose && item.kind === 'LINK',
                        ) && <p className="hint">暂无原型链接。</p>}
                        <h3 className="mt">GitHub HTML · 已选文件</h3>
                        <p className="hint">沿用原型资料中已核实的提交和文件范围。</p>
                        {options
                          .filter((item) => item.purpose === purpose && item.kind === 'GITHUB')
                          .map((item) => (
                            <div className="evidence" key={item.id}>
                              {materialRow(item)}
                            </div>
                          ))}
                        {!options.some(
                          (item) => item.purpose === purpose && item.kind === 'GITHUB',
                        ) && <p className="hint">暂无GitHub原型资料。</p>}
                      </>
                    )}
                    {!options.some((item) => item.purpose === purpose) && (
                      <p className="hint">
                        暂无{purpose === 'REQUIREMENT' ? '需求' : '原型'}资料。
                      </p>
                    )}
                  </fieldset>
                ))}
              </div>
            )}
          </fieldset>
          <fieldset
            className="analysis-step-fields"
            hidden={step !== 2}
            disabled={busy || step !== 2}
          >
            <p className="evidence">
              <strong>{title}</strong> · 已选
              {retry?.selections.length ?? Object.keys(selected).length}份资料
            </p>
            <label className="field-label">
              分析目标
              <textarea
                value={focus}
                onChange={(event) => setFocus(event.target.value)}
                maxLength={3000}
                rows={3}
                disabled={busy}
                placeholder="不填写时审查全部所选资料"
              />
            </label>
            <details className="risk-analysis-service">
              <summary>本次使用：{ai}</summary>

              <p>后台执行，可离开页面。</p>
            </details>
          </fieldset>
        </div>
      </Form>
    </CaseDialog>
  );
}
