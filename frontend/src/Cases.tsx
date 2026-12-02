import { downloadBlob } from './downloadBlob';
import { EmptyState } from './EmptyState';
import { Owl } from './Owl';
import { PageJump } from './PageJump';
import { useCachedView } from './pageViewCache';
import type { PageViewCache } from './pageViewCache';
import { Form } from './Form';
import { Select } from './FormSelect';
import { useEffect, useRef, useState } from 'react';
import type { Project } from './Projects';
import { apiDownload, apiRequest } from './api/http';
import { Icon } from './Icon';
import { CaseDialog } from './CaseDialog';
import { CaseTableEditor } from './CaseTableEditor';
import { CaseEditor } from './CaseEditor';
import { CaseImportDialog } from './CaseImportDialog';
import {
  CASE_COLUMNS,
  caseError,
  caseListRequest,
  parseCaseList,
  parseCaseMetadata,
} from './caseApi';
import type {
  CaseCategory,
  CaseList,
  CaseSearch,
  CaseEditScope,
  CaseRow,
  Condition,
} from './caseApi';

const emptyCondition: Condition = { field: 'title', operator: 'contains', value: '' };
export function Cases({
  project,
  onSessionEnd,
  pageCache,
}: {
  pageCache?: PageViewCache;
  project: Project | null;
  onSessionEnd: () => void;
}) {
  const base = `/api/projects/${project?.id}/cases`;
  const [data, setData] = useState<CaseList | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [revision, setRevision] = useState(0);
  const [search, setSearch] = useCachedView<CaseSearch>(pageCache, 'search', {
    page: 1,
    page_size: 10,
    category_id: null,
    conditions: [],
  });
  const nextConditionId = useRef(Math.max(1, search.conditions.length));
  const [draft, setDraft] = useState(() =>
      (search.conditions.length ? search.conditions : [emptyCondition]).map((row, id) => ({
        ...row,
        id,
      })),
    ),
    [selected, setSelected] = useState<number[]>([]);
  const [keyword, setKeyword] = useState(search.keyword || '');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const activeConditions = search.conditions.filter((condition) => condition.value.trim()).length;
  const [modal, setModal] = useState<
      | 'manage'
      | 'category'
      | 'delete'
      | 'assign'
      | 'case'
      | 'import'
      | 'batch'
      | 'delete-case'
      | null
    >(null),
    [category, setCategory] = useState<CaseCategory | null>(null),
    [name, setName] = useState(''),
    [target, setTarget] = useState<number | null>(null),
    [caseId, setCaseId] = useState<number | null>(null),
    [modalError, setModalError] = useState('');
  const [editSession, setEditSession] = useState<{
    snapshot: CaseList;
    search: CaseEditScope;
    singleId: number | null;
    label: string;
  } | null>(null);
  const [editScope, setEditScope] = useState<'selected' | 'filtered' | 'project'>('filtered');
  const [deleting, setDeleting] = useState<CaseRow | null>(null);
  function openBatch(scope: 'selected' | 'filtered') {
    setEditScope(scope);
    setModalError('');
    setModal('batch');
  }
  async function startBatch() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setModalError('');
    const scope: CaseEditScope =
      editScope !== 'filtered'
        ? { page: 1, page_size: 100, category_id: null, conditions: [] }
        : { ...search, page: 1, page_size: 100 };
    if (editScope === 'selected') {
      scope.lifecycle = 'ALL';
      scope.case_ids = [...selected];
    }
    try {
      const snapshot = parseCaseList(
        await apiRequest<unknown>(`${base}/edit-scope`, {
          method: 'POST',
          body: JSON.stringify(scope),
          timeoutMs: 180000,
        }),
      );
      if (!alive.current) return;
      if (!snapshot.items.length) {
        setModalError('此范围没有用例。');
        return;
      }
      setEditSession({
        snapshot,
        search: scope,
        singleId: null,
        label:
          editScope === 'selected'
            ? `已勾选 ${selected.length} 条（跨页）`
            : editScope === 'project'
              ? '整个项目（全部分页）'
              : '当前筛选结果（全部分页）',
      });
      setModal(null);
    } catch (e) {
      if (alive.current) setModalError(caseError(e, onSessionEnd));
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  const pending = useRef(false),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!project) {
      setLoading(false);
      return;
    }
    const c = new AbortController();
    setLoading(true);
    setError('');
    caseListRequest(base, search, c.signal)
      .then((value) => {
        if (!c.signal.aborted) {
          setData(value);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(caseError(e, onSessionEnd));
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [base, project, search, revision, onSessionEnd]);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  function reload(message = '') {
    setRevision((n) => n + 1);
    if (message) setNotice(message);
  }
  function openCategory(value: CaseCategory | null) {
    setCategory(value);
    setName(value?.name || '');
    setModalError('');
    setModal('category');
  }
  async function mutate(path: string, payload: Record<string, unknown>, method = 'POST') {
    if (!data || pending.current) return;
    pending.current = true;
    setBusy(true);
    setModalError('');
    try {
      const result = parseCaseMetadata(
        await apiRequest<unknown>(`${base}/${path}`, {
          method,
          body: JSON.stringify({ ...payload, revision: data.revision }),
        }),
      );
      if (alive.current) {
        setData({ ...data, ...result });
        setModal(null);
        setSelected([]);
        if (modal === 'delete' && search.category_id === category?.id)
          setSearch((q) => ({ ...q, page: 1, category_id: target }));
        reload('操作已保存。');
      }
    } catch (e) {
      if (alive.current) {
        const message = caseError(e, onSessionEnd);
        setError(message);
        setModalError(message);
      }
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function exportFile(selectedOnly = false) {
    if (pending.current || (selectedOnly && !selected.length)) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      let blob: Blob;
      if (selectedOnly) {
        const scope: CaseEditScope = {
          page: 1,
          page_size: 100,
          category_id: null,
          conditions: [],
          lifecycle: 'ALL',
          case_ids: [...selected],
        };
        const snapshot = parseCaseList(
          await apiRequest<unknown>(`${base}/edit-scope`, {
            method: 'POST',
            body: JSON.stringify(scope),
            timeoutMs: 180000,
          }),
        );
        const { caseRowsXlsx } = await import('./generationExport');
        if (!alive.current) return;
        blob = caseRowsXlsx(snapshot.items);
      } else {
        blob = await apiDownload(`${base}/export`, {
          method: 'POST',
          body: JSON.stringify(search),
          timeoutMs: 180000,
        });
      }
      downloadBlob(selectedOnly ? '所选测试用例.xlsx' : '测试用例.xlsx', blob);
    } catch (e) {
      if (alive.current) setError(caseError(e, onSessionEnd));
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  const categoryName = (id: number | null) =>
    data?.categories.find((c) => c.id === id)?.name || '未分类';
  if (editSession)
    return (
      <CaseTableEditor
        base={base}
        snapshot={editSession.snapshot}
        search={editSession.search}
        singleId={editSession.singleId}
        scopeLabel={editSession.label}
        onClose={() => {
          setEditSession(null);
          reload();
        }}
        onSaved={(message) => {
          setEditSession(null);
          setSelected([]);
          reload(message);
        }}
        onSessionEnd={onSessionEnd}
      />
    );
  if (!project)
    return <EmptyState className="panel" title="请选择项目" description="选择项目后管理用例。" />;
  return (
    <section className="cases-page">
      <header className="page-head">
        <div>
          <h1>用例管理</h1>
          <p>有项目权限即可查看、编辑、导入、审核和记录测试结果，审核不等于测试通过。</p>
        </div>
        <div className="row">
          <button disabled={busy || loading || !data} onClick={() => setModal('import')}>
            <Icon name="upload" />
            导入用例
          </button>
          <button disabled={busy || loading || !data} onClick={() => void exportFile()}>
            <Icon name="external" />
            导出 Excel
          </button>
          <button
            className="primary"
            disabled={busy || loading || !data}
            onClick={() => {
              setCaseId(null);
              setModal('case');
            }}
          >
            <Icon name="plus" />
            新建用例
          </button>
        </div>
      </header>

      {notice && (
        <p role="status" className="account-notice">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="doc-error">
          {error}
          <button disabled={busy || loading} onClick={() => reload()}>
            重新加载
          </button>
        </p>
      )}
      <section className="panel">
        <div className="case-category-toolbar">
          <label className="case-inline-label">
            分类
            <Select
              value={search.category_id ?? '*'}
              disabled={busy}
              onChange={(e) =>
                setSearch((q) => ({
                  ...q,
                  page: 1,
                  category_id: e === '*' ? null : Number(e),
                }))
              }
            >
              <option value="*">全部分类</option>
              <option value="0">未分类</option>
              {data?.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </label>
          <button
            className="ghost small case-category-create"
            disabled={!data || busy || loading}
            onClick={() => openCategory(null)}
            aria-label="创建分类"
            title="创建分类"
          >
            <Icon name="plus" />
          </button>
          <button
            className="ghost small"
            disabled={!data || busy || loading}
            onClick={() => {
              setModalError('');
              setModal('manage');
            }}
          >
            管理分类
          </button>
          <div className="case-lifecycle-control">
            <span>状态</span>
            <div className="case-lifecycle-options" role="group" aria-label="用例状态">
              {(
                [
                  ['ACTIVE', '活动'],
                  ['RETIRED', '已停用'],
                  ['ALL', '全部'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  disabled={busy}
                  aria-pressed={(search.lifecycle || 'ACTIVE') === value}
                  onClick={() => setSearch((query) => ({ ...query, page: 1, lifecycle: value }))}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {!selected.length && (
            <button
              className="small"
              disabled={busy || loading || !data}
              onClick={() => openBatch('filtered')}
            >
              <Icon name="list" />
              批量编辑
            </button>
          )}
          <Form
            className="case-keyword-search"
            onSubmit={(event) => {
              event.preventDefault();
              setSearch((query) => ({ ...query, page: 1, keyword: keyword.trim() || undefined }));
            }}
          >
            <button type="submit" aria-label="搜索用例" title="搜索用例" className="ghost small">
              <Icon name="search" />
            </button>
            <input
              type="search"
              aria-label="用例编号、描述或子项"
              placeholder="用例编号、描述或子项"
              maxLength={1000}
              value={keyword}
              onChange={(event) => {
                const value = event.currentTarget.value;
                setKeyword(value);
                if (!value && search.keyword) {
                  setSearch((query) => ({ ...query, page: 1, keyword: undefined }));
                }
              }}
            />
          </Form>
          <button
            type="button"
            className="small case-advanced-toggle"
            aria-controls="case-advanced-filters"
            aria-expanded={advancedOpen}
            onClick={() => setAdvancedOpen((open) => !open)}
          >
            高级筛选{activeConditions > 0 && ` · ${activeConditions}`}
          </button>
        </div>
        <Form
          id="case-advanced-filters"
          hidden={!advancedOpen}
          className="case-search-panel"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch((q) => ({
              ...q,
              page: 1,
              conditions: draft.map(({ field, operator, value }) => ({ field, operator, value })),
            }));
          }}
        >
          <div className="between">
            <strong>按表头字段搜索</strong>
            <span className="hint">多个条件同时满足</span>
          </div>
          {draft.map((q, i) => (
            <div className="case-query-row" key={q.id}>
              <Select
                aria-label={`搜索字段 ${i + 1}`}
                value={q.field}
                onChange={(e) =>
                  setDraft((rows) =>
                    rows.map((r, n) => (n === i ? { ...r, field: e as Condition['field'] } : r)),
                  )
                }
              >
                {CASE_COLUMNS.map(([k, n]) => (
                  <option key={k} value={k}>
                    {n}
                  </option>
                ))}
              </Select>
              <Select
                aria-label={`匹配方式 ${i + 1}`}
                value={q.operator}
                onChange={(e) =>
                  setDraft((rows) =>
                    rows.map((r, n) =>
                      n === i ? { ...r, operator: e as Condition['operator'] } : r,
                    ),
                  )
                }
              >
                <option value="contains">包含</option>
                <option value="equals">等于</option>
                <option value="notContains">不包含</option>
              </Select>
              <input
                aria-label={`搜索内容 ${i + 1}`}
                placeholder="输入搜索内容"
                value={q.value}
                onChange={(e) =>
                  setDraft((rows) =>
                    rows.map((r, n) => (n === i ? { ...r, value: e.target.value } : r)),
                  )
                }
              />
              <button
                type="button"
                className="ghost small"
                aria-label={`删除搜索条件 ${i + 1}`}
                onClick={() =>
                  setDraft((rows) =>
                    rows.length === 1
                      ? [{ ...emptyCondition, id: q.id }]
                      : rows.filter((row) => row.id !== q.id),
                  )
                }
              >
                <Icon name="trash" />
              </button>
            </div>
          ))}
          <div className="row">
            <button
              type="button"
              className="small"
              disabled={draft.length >= 20}
              onClick={() => {
                const id = nextConditionId.current++;
                setDraft((rows) => [...rows, { ...emptyCondition, id, field: 'module' }]);
              }}
            >
              <Icon name="plus" />
              添加条件
            </button>
            <button className="primary small" disabled={loading}>
              搜索
            </button>
            <button
              type="button"
              className="small"
              onClick={() => {
                setDraft([{ ...emptyCondition, id: nextConditionId.current++ }]);
                setSearch((q) => ({ ...q, page: 1, category_id: null, conditions: [] }));
              }}
            >
              重置
            </button>
          </div>
        </Form>
        {selected.length > 0 && (
          <div className="case-selection-toolbar" role="group" aria-label="已选用例操作">
            <Owl size={32} follow />
            <span role="status">
              已选 <strong>{selected.length}</strong> 条用例
            </span>
            <button
              type="button"
              className="ghost small"
              disabled={busy}
              onClick={() => setSelected([])}
            >
              清空选择
            </button>
            <div className="row case-selection-actions">
              <button
                type="button"
                className="small"
                disabled={busy || loading}
                onClick={() => {
                  setTarget(null);
                  setModalError('');
                  setModal('assign');
                }}
              >
                批量修改分类
              </button>
              <button
                type="button"
                className="small"
                disabled={busy || loading}
                onClick={() => openBatch('selected')}
              >
                <Icon name="list" />
                批量编辑
              </button>
              <button
                type="button"
                className="small"
                disabled={busy || loading}
                onClick={() => void exportFile(true)}
              >
                <Icon name="external" />
                导出所选
              </button>
            </div>
          </div>
        )}
        <div className="case-list-viewport" data-empty={!data?.items.length || undefined}>
          <div
            className="case-table-scroll"
            tabIndex={0}
            aria-label="用例表格，可横向滚动查看14列"
            aria-busy={loading}
          >
            <table className="case-table">
              <thead>
                <tr>
                  {CASE_COLUMNS.map(([key, name]) => (
                    <th key={key} scope="col">
                      {key === 'serial' ? (
                        <label className="case-check">
                          <input
                            type="checkbox"
                            aria-label="选择本页用例"
                            disabled={loading || busy || !data?.items.length}
                            checked={
                              !!data?.items.length &&
                              data.items.every((c) => selected.includes(c.id))
                            }
                            onChange={(e) => {
                              const ids = data?.items.map((c) => c.id) || [];
                              setSelected((old) =>
                                e.target.checked
                                  ? [...new Set([...old, ...ids])]
                                  : old.filter((id) => !ids.includes(id)),
                              );
                            }}
                          />
                          {name}
                        </label>
                      ) : (
                        name
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data?.items.map((row) => (
                  <tr key={row.id} data-selected={selected.includes(row.id)}>
                    {CASE_COLUMNS.map(([key]) => (
                      <td key={key}>
                        {key === 'serial' ? (
                          <label className="case-check">
                            <input
                              type="checkbox"
                              disabled={busy || loading}
                              checked={selected.includes(row.id)}
                              aria-label={`选择用例 ${row.number}`}
                              onChange={(e) =>
                                setSelected((ids) =>
                                  e.target.checked
                                    ? [...ids, row.id]
                                    : ids.filter((id) => id !== row.id),
                                )
                              }
                            />
                            <span className="case-serial">{row.serial}</span>
                          </label>
                        ) : key === 'number' ? (
                          <>
                            <button
                              className="case-number"
                              disabled={loading}
                              onClick={() => {
                                setCaseId(row.id);
                                setModal('case');
                              }}
                            >
                              {row.number}
                            </button>
                            <div className="row case-row-actions">
                              <span className="hint">
                                {categoryName(row.category_id)}
                                {row.lifecycle === 'RETIRED' ? ' · 停用' : ''}
                              </span>
                              <button
                                className="ghost small"
                                disabled={busy || loading}
                                aria-label={`编辑用例 ${row.number}`}
                                title="编辑用例"
                                onClick={() => {
                                  setCaseId(row.id);
                                  setModal('case');
                                }}
                              >
                                <Icon name="file" />
                              </button>
                              <button
                                className="ghost small danger"
                                disabled={busy || loading}
                                aria-label={`删除用例 ${row.number}`}
                                title="删除用例"
                                onClick={() => {
                                  setDeleting(row);
                                  setModalError('');
                                  setModal('delete-case');
                                }}
                              >
                                <Icon name="close" />
                              </button>
                            </div>
                          </>
                        ) : key === 'case_type' ? (
                          row.case_type && <span className="badge">{row.case_type}</span>
                        ) : key === 'priority' ? (
                          row.priority && (
                            <span className={`badge ${row.priority === 'P0' ? 'red' : ''}`}>
                              {row.priority}
                            </span>
                          )
                        ) : key === 'result' ? (
                          <>
                            {row.result && (
                              <span
                                className={`badge case-result ${row.result === '通过' ? 'green' : row.result === '失败' ? 'red' : row.result === '阻塞' ? 'orange' : ''}`}
                              >
                                {row.result}
                              </span>
                            )}
                            <div className="hint">
                              {row.result_origin === 'IMPORT'
                                ? '导入记录'
                                : row.result_origin === 'MANUAL'
                                  ? '人工记录'
                                  : ''}
                            </div>
                          </>
                        ) : (
                          <div className={`case-cell${key === 'title' ? ' case-cell-title' : ''}`}>
                            {row[key]}
                          </div>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data?.items.length && (
            <div className="case-list-empty">
              {loading ? (
                <p className="panel-pad" role="status">
                  正在加载用例…
                </p>
              ) : !data && error ? null : !search.conditions.length &&
                !search.keyword &&
                search.category_id === null &&
                data?.total === 0 ? (
                search.lifecycle === 'RETIRED' ? (
                  <EmptyState
                    owl="sleep"
                    title="没有已停用的用例"
                    description="停用后的用例会出现在这里，可以随时恢复。"
                  />
                ) : (
                  <EmptyState
                    owl="idle"
                    title="添加第一条用例"
                    description="可以手动新建，也可以批量导入已有用例。"
                  >
                    <button
                      type="button"
                      className="primary"
                      disabled={busy}
                      onClick={() => {
                        setCaseId(null);
                        setModal('case');
                      }}
                    >
                      新建用例
                    </button>
                    <button type="button" disabled={busy} onClick={() => setModal('import')}>
                      导入用例
                    </button>
                  </EmptyState>
                )
              ) : (
                <EmptyState
                  compact
                  title="没有符合条件的用例"
                  description="可以调整分类或搜索条件。"
                />
              )}
            </div>
          )}
        </div>
        <div className="case-pagination">
          <span>
            共 {data?.total ?? 0} 条 · 第 {data?.page ?? 1} / {pages} 页
          </span>
          <div className="row">
            <button
              className="small"
              disabled={loading || (data?.page ?? 1) <= 1}
              onClick={() => setSearch((q) => ({ ...q, page: (data?.page || 1) - 1 }))}
            >
              上一页
            </button>
            <button
              className="small"
              disabled={loading || (data?.page ?? 1) >= pages}
              onClick={() => setSearch((q) => ({ ...q, page: (data?.page || 1) + 1 }))}
            >
              下一页
            </button>
            <PageJump
              size={search.page_size}
              onSizeChange={(page_size) => setSearch((q) => ({ ...q, page: 1, page_size }))}
              page={data?.page ?? 1}
              pages={pages}
              disabled={loading}
              onChange={(page) => setSearch((q) => ({ ...q, page }))}
            />
          </div>
        </div>
      </section>
      <p className="hint">用例编号可重复；导出包含当前筛选的全部用例。</p>
      {modal === 'case' && data && (
        <CaseEditor
          key={caseId ?? 'new'}
          base={base}
          id={caseId}
          metadata={data}
          categoryId={search.category_id || null}
          onSessionEnd={onSessionEnd}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            reload('用例已保存。');
          }}
        />
      )}
      {modal === 'import' && data && (
        <CaseImportDialog
          base={base}
          metadata={data}
          categoryId={search.category_id || null}
          onSessionEnd={onSessionEnd}
          onClose={() => setModal(null)}
          onSaved={(count) => {
            setModal(null);
            setSelected([]);
            reload(`已导入${count}条用例，已保留原文件编号；缺少编号时由平台分配。`);
          }}
        />
      )}
      {modal === 'batch' && (
        <CaseDialog
          iconName="list"
          title="批量编辑用例"
          size="md"
          busy={busy}
          onClose={() => setModal(null)}
          footer={
            <footer className="change-dialog-footer">
              <button type="button" disabled={busy} onClick={() => setModal(null)}>
                取消
              </button>
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() => void startBatch()}
              >
                {busy ? '正在加载全部用例…' : '进入批量编辑'}
              </button>
            </footer>
          }
        >
          <p className="doc-note">逐行编辑或统一修改所选字段。</p>
          <label className="form-field">
            编辑范围
            <Select
              disabled={busy}
              value={editScope}
              onChange={(e) =>
                setEditScope(
                  e === 'selected' ? 'selected' : e === 'project' ? 'project' : 'filtered',
                )
              }
            >
              <option value="selected" disabled={!selected.length}>
                已勾选用例（{selected.length}条，包含其他分页）
              </option>
              <option value="filtered">当前筛选结果（包含其他分页）</option>
              <option value="project">整个项目所有用例（忽略筛选，包含其他分页）</option>
            </Select>
          </label>
          {modalError && (
            <p role="alert" className="form-error">
              {modalError}
            </p>
          )}
        </CaseDialog>
      )}
      {modal === 'delete-case' && deleting && (
        <CaseDialog
          title="确认删除用例"
          confirmation="alert"
          busy={busy}
          onClose={() => setModal(null)}
        >
          <p>
            确定删除用例 {deleting.number}「{deleting.title || '未填写标题'}」吗？
          </p>
          <p className="hint">
            删除后不再显示在列表、导出和重复检查中。内部编号不复用，设计版本、测试记录及导入来源保留；本期不提供恢复入口。
          </p>
          {modalError && (
            <p role="alert" className="form-error">
              {modalError}
            </p>
          )}
          <div className="row">
            <button disabled={busy} onClick={() => setModal(null)}>
              取消
            </button>
            <button
              className="danger"
              disabled={busy}
              onClick={() => void mutate(`${deleting.id}/delete`, { confirmed: true })}
            >
              {busy ? '正在删除…' : '确认删除'}
            </button>
          </div>
        </CaseDialog>
      )}
      {modal && ['manage', 'category', 'delete', 'assign'].includes(modal) && data && (
        <CaseDialog
          iconName="folder"
          title={
            modal === 'manage'
              ? '管理用例分类'
              : modal === 'category'
                ? category
                  ? '编辑分类名称'
                  : '创建用例分类'
                : modal === 'assign'
                  ? '批量修改用例分类'
                  : category?.count
                    ? '迁移用例并删除分类'
                    : '确认删除分类'
          }
          busy={busy}
          onClose={() => setModal(null)}
          footer={
            <footer className="change-dialog-footer">
              <button
                type="button"
                disabled={busy}
                onClick={() => setModal(modal === 'delete' ? 'manage' : null)}
              >
                {modal === 'manage' ? '关闭' : '取消'}
              </button>
              {modal === 'manage' && (
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => openCategory(null)}
                >
                  创建分类
                </button>
              )}
              {modal === 'category' && (
                <button
                  type="submit"
                  form="case-category-form"
                  className="primary"
                  disabled={busy || !name.trim()}
                >
                  保存分类
                </button>
              )}
              {modal === 'assign' && (
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    void mutate('assign-category', { case_ids: selected, category_id: target })
                  }
                >
                  保存分类
                </button>
              )}
              {modal === 'delete' && category && (
                <button
                  type="button"
                  className="danger"
                  disabled={busy || (category.count > 0 && !target)}
                  onClick={() =>
                    void mutate(`categories/${category.id}/delete`, {
                      target_id: target,
                      confirmed: true,
                    })
                  }
                >
                  {category.count ? '迁移并删除分类' : '确认删除'}
                </button>
              )}
            </footer>
          }
        >
          {modal === 'manage' && (
            <>
              <p className="hint">有关联用例的分类需迁移后删除。</p>
              {data.categories.map((c) => (
                <div className="case-category-row" key={c.id}>
                  <span>
                    {c.name} <small>{c.count} 条用例</small>
                  </span>
                  <div className="row">
                    <button
                      className="ghost small"
                      aria-label={`编辑分类：${c.name}`}
                      onClick={() => openCategory(c)}
                    >
                      <Icon name="edit" />
                    </button>
                    <button
                      className="ghost small danger"
                      aria-label={`删除分类：${c.name}`}
                      onClick={() => {
                        setCategory(c);
                        setTarget(null);
                        setModalError('');
                        setModal('delete');
                      }}
                    >
                      <Icon name="trash" />
                    </button>
                  </div>
                </div>
              ))}
              {!data.categories.length && <p className="muted">尚未创建分类。</p>}
            </>
          )}
          {modal === 'category' && (
            <Form
              id="case-category-form"
              onSubmit={(e) => {
                e.preventDefault();
                void mutate(
                  category ? `categories/${category.id}` : 'categories',
                  { name: name.trim() },
                  category ? 'PATCH' : 'POST',
                );
              }}
            >
              <label className="form-field">
                <span className="field-caption">分类名称</span>
                <input
                  required
                  maxLength={80}
                  value={name}
                  disabled={busy}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如：用户端、Web端"
                />
              </label>
              <p className="hint">同项目名称不能重复；未分类为保留项。</p>
            </Form>
          )}
          {modal === 'assign' && (
            <>
              <p>已选{selected.length}条用例，包含其他分页选中的用例。</p>
              <label className="form-field">
                目标分类
                <Select
                  value={target ?? ''}
                  disabled={busy}
                  onChange={(e) => setTarget(e ? Number(e) : null)}
                >
                  <option value="">未分类</option>
                  {data.categories.map((c) => (
                    <option value={c.id} key={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </label>
            </>
          )}
          {modal === 'delete' && category && (
            <>
              <p className="doc-note">
                {category.count
                  ? `“${category.name}”关联了${category.count}条用例，请选择其他分类，确认迁移后删除。`
                  : `确定删除空分类“${category.name}”吗？`}
              </p>
              {category.count > 0 &&
                (data.categories.length > 1 ? (
                  <label className="form-field">
                    迁移到其他分类
                    <Select
                      value={target ?? ''}
                      disabled={busy}
                      onChange={(e) => setTarget(e ? Number(e) : null)}
                    >
                      <option value="">请选择目标分类</option>
                      {data.categories
                        .filter((c) => c.id !== category.id)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                    </Select>
                  </label>
                ) : (
                  <p>没有其他分类，请先取消并创建目标分类。</p>
                ))}
              <p className="hint">用例本身不会删除，编号、内容和历史记录保留。</p>
            </>
          )}
          {modalError && (
            <p role="alert" className="form-error">
              {modalError}
              <button
                disabled={busy}
                onClick={() => {
                  setModal(null);
                  reload();
                }}
              >
                关闭并刷新
              </button>
            </p>
          )}
        </CaseDialog>
      )}
    </section>
  );
}
