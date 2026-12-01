import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CaseDialog } from './CaseDialog';
import { Icon } from './Icon';
import { createGuards } from './api/guards';
import { apiRequest } from './api/http';
import { requestError } from './projectApi';

const directoryKinds = {
  BACKEND: '后端',
  WEB: '网页前端',
  FLUTTER: '移动端／小程序',
  OTHER: '其他',
} as const;
type DirectoryKind = keyof typeof directoryKinds;
export type DirectoryCodeTypes = Record<string, DirectoryKind>;
const DIRECTORY_LIMIT = 200;
const guards = createGuards('invalid_response');
export function parseDirectoryCodeTypes(data: unknown): DirectoryCodeTypes {
  return Object.fromEntries(
    Object.entries(guards.obj(data ?? {})).map(([path, kind]) => [
      path,
      guards.choice(kind, directoryKinds),
    ]),
  );
}

export function RepositoryCodeTypes({
  projectId,
  connectionId,
  githubId,
  branch,
  value,
  onChange,
  disabled,
  onSessionEnd,
}: {
  projectId: number;
  connectionId: number;
  githubId: number;
  branch: string;
  value: DirectoryCodeTypes;
  onChange: (next: DirectoryCodeTypes) => void;
  disabled: boolean;
  onSessionEnd: () => void;
}) {
  const [editing, setEditing] = useState<DirectoryKind | null>(null);
  const [directories, setDirectories] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const controller = useRef(new AbortController());
  const editButton = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const current = new AbortController();
    controller.current = current;
    return () => current.abort();
  }, []);

  async function readDirectories() {
    if (disabled || busy || !githubId || !branch.trim()) return;
    const signal = controller.current.signal;
    setBusy(true);
    setError('');
    try {
      const query = new URLSearchParams({
        github_id: String(githubId),
        connection_id: String(connectionId),
        ref: branch,
      });
      const response = await apiRequest<unknown>(
        `/api/projects/${projectId}/repositories/code-directories?${query}`,
        { signal },
      );
      const paths = guards.list(guards.obj(response).directories, guards.str);
      if (!signal.aborted) setDirectories(paths);
    } catch (reason) {
      if (!signal.aborted) setError(requestError(reason, onSessionEnd));
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  function closePicker() {
    setEditing(null);
    requestAnimationFrame(() => editButton.current?.focus());
  }

  const configured = Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
  return (
    <section className="repository-code-types stack" aria-label="代码类型">
      <div>
        <h3>代码类型</h3>
        <p className="hint">按目录配置代码类型。父子目录都配置时，采用更具体的目录。</p>
      </div>
      {(Object.entries(directoryKinds) as [DirectoryKind, string][]).map(([kind, label]) => {
        const paths = configured.filter(([, codeType]) => codeType === kind);
        return (
          <div className="repository-code-type-row" key={kind}>
            <strong>{label}</strong>
            <div className="repository-code-type-paths">
              {paths.length ? (
                paths.map(([path]) => <code key={path}>{path}</code>)
              ) : (
                <span className="hint">未配置目录</span>
              )}
            </div>
            <button
              type="button"
              className="small"
              aria-label={`编辑${label}目录`}
              aria-haspopup="dialog"
              aria-expanded={editing === kind}
              disabled={disabled || !githubId || !branch.trim()}
              onClick={(event) => {
                editButton.current = event.currentTarget;
                setEditing(kind);
                if (!directories && !busy) void readDirectories();
              }}
            >
              编辑目录
            </button>
          </div>
        );
      })}
      {editing &&
        createPortal(
          <RepositoryDirectoryPicker
            kind={editing}
            value={value}
            directories={directories}
            loading={busy}
            error={error}
            onRetry={() => void readDirectories()}
            onClose={closePicker}
            onApply={(next) => {
              onChange(next);
              closePicker();
            }}
          />,
          document.body,
        )}
    </section>
  );
}

function RepositoryDirectoryPicker({
  kind,
  value,
  directories,
  loading,
  error,
  onRetry,
  onClose,
  onApply,
}: {
  kind: DirectoryKind;
  value: DirectoryCodeTypes;
  directories: string[] | null;
  loading: boolean;
  error: string;
  onRetry: () => void;
  onClose: () => void;
  onApply: (next: DirectoryCodeTypes) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(100);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const searchField = useRef<HTMLInputElement>(null);
  useEffect(() => searchField.current?.focus(), []);
  const { available, paths, children } = useMemo(() => {
    const available = new Set(directories);
    const paths = [...new Set([...available, ...Object.keys(value)])].sort();
    const children = new Map<string, string[]>();
    const known = new Set(paths);
    for (const path of paths) {
      const prefix = path.slice(0, Math.max(0, path.lastIndexOf('/')));
      const parent = known.has(prefix) ? prefix : '';
      const siblings = children.get(parent) ?? [];
      siblings.push(path);
      children.set(parent, siblings);
    }
    return { available, paths, children };
  }, [directories, value]);
  const query = search.trim().toLowerCase();
  const matches = query ? paths.filter((path) => path.toLowerCase().includes(query)) : paths;
  const rows: { path: string; name: string; depth: number; expandable: boolean }[] = [];
  function appendRows(parent: string, depth: number) {
    for (const path of children.get(parent) ?? []) {
      rows.push({
        path,
        name: parent ? path.slice(parent.length + 1) : path,
        depth,
        expandable: children.has(path),
      });
      if (expanded.has(path)) appendRows(path, depth + 1);
    }
  }
  if (query) {
    for (const path of matches) rows.push({ path, name: path, depth: 0, expandable: false });
  } else appendRows('', 0);
  const assigned = Object.entries(draft);
  const selectedCount = assigned.filter(([, type]) => type === kind).length;
  const toSelect = matches.filter((path) => available.has(path) && !Object.hasOwn(draft, path));
  const exceedsLimit = assigned.length + toSelect.length > DIRECTORY_LIMIT;

  return (
    <CaseDialog
      title={`编辑${directoryKinds[kind]}目录`}
      iconName="folder"
      busy={false}
      size="lg"
      className="repository-directory-dialog"
      onClose={onClose}
      footer={
        <footer className="change-dialog-footer">
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button type="button" className="primary" onClick={() => onApply(draft)}>
            完成选择
          </button>
        </footer>
      }
    >
      <div className="repository-directory-content">
        <div className="repository-directory-toolbar">
          <label className="form-field">
            搜索目录路径
            <input
              ref={searchField}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setLimit(100);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.preventDefault();
              }}
            />
          </label>
          <div className="row between repository-directory-actions">
            <span className="hint" role="status">
              已选 {selectedCount} 个目录
            </span>
            <div className="row">
              <button
                type="button"
                className="small"
                disabled={loading || !toSelect.length || exceedsLimit}
                onClick={() =>
                  setDraft({
                    ...draft,
                    ...Object.fromEntries(toSelect.map((path) => [path, kind])),
                  })
                }
              >
                {query ? '全选搜索结果' : '全选'}
              </button>
              <button
                type="button"
                className="ghost small"
                disabled={!selectedCount}
                onClick={() =>
                  setDraft(Object.fromEntries(assigned.filter(([, type]) => type !== kind)))
                }
              >
                清空本类型
              </button>
            </div>
          </div>
          <p className="hint">全选适用于当前搜索范围内未分配的目录。</p>
          {exceedsLimit && (
            <p className="hint">最多配置 {DIRECTORY_LIMIT} 个目录，请缩小搜索范围后再全选。</p>
          )}
        </div>
        {loading && (
          <p className="hint" role="status">
            正在读取目录…
          </p>
        )}
        {error && (
          <div className="row">
            <p className="form-error" role="alert">
              {error}
            </p>
            <button type="button" className="small" disabled={loading} onClick={onRetry}>
              重新读取目录
            </button>
          </div>
        )}
        {directories && !rows.length && <p className="hint">没有匹配目录。</p>}
        {!!rows.length && (
          <div className="repository-directory-options">
            {rows.slice(0, limit).map(({ path, name, depth, expandable }) => {
              const current = Object.hasOwn(draft, path) ? draft[path] : undefined;
              const open = expanded.has(path);
              return (
                <div
                  className="repository-directory-row"
                  key={path}
                  style={{ paddingInlineStart: `min(${8 + depth * 16}px, 32%)` }}
                >
                  {expandable ? (
                    <button
                      type="button"
                      className="ghost small repository-directory-toggle"
                      aria-label={`${open ? '折叠' : '展开'} ${path}`}
                      aria-expanded={open}
                      onClick={() => {
                        setExpanded((previous) => {
                          const next = new Set(previous);
                          if (next.has(path)) next.delete(path);
                          else next.add(path);
                          return next;
                        });
                      }}
                    >
                      <Icon name={open ? 'chevronDown' : 'chevron'} />
                    </button>
                  ) : (
                    <span aria-hidden="true" />
                  )}
                  <label className="repository-code-type-option">
                    <input
                      type="checkbox"
                      aria-label={path}
                      checked={current === kind}
                      disabled={!current && assigned.length >= DIRECTORY_LIMIT}
                      onChange={(event) => {
                        const next = { ...draft };
                        if (event.target.checked) setDraft({ ...next, [path]: kind });
                        else {
                          delete next[path];
                          setDraft(next);
                        }
                      }}
                    />
                    <span className="repository-directory-name" title={path}>
                      <span>{name}</span>
                      {current && current !== kind && (
                        <span className="hint">当前{directoryKinds[current]} · 勾选后移动</span>
                      )}
                      {directories && !available.has(path) && (
                        <span className="hint">当前版本未找到</span>
                      )}
                    </span>
                  </label>
                </div>
              );
            })}
          </div>
        )}
        {rows.length > limit && (
          <button type="button" className="small" onClick={() => setLimit((count) => count + 100)}>
            显示更多目录
          </button>
        )}
      </div>
    </CaseDialog>
  );
}
