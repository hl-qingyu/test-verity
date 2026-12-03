import { Fragment, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Link, NavLink, Navigate, Route, Routes, matchPath, useLocation } from 'react-router-dom';
import { NotFound } from './NotFound';
import { AuthStatus, Login, useAuth } from './Auth';
import type { User } from './Auth';
import { platformRoleLabels } from './accountRoles';
import {
  AccountAvatar,
  avatarSource,
  ChangePasswordDialog,
  ProfileDialog,
} from './AccountSelfService';
import { Icon } from './Icon';
import { CaseDialog } from './CaseDialog';
import { Owl } from './Owl';
import { CreateProjectDialog, ProjectSettings, useProjects } from './Projects';
import type { GenerationPageCache } from './CaseGeneration';
import { ProjectOverview } from './ProjectOverview';
import { OverviewEntry } from './OverviewEntry';
import { OverviewTaskLink } from './OverviewTaskLink';
import { Notifications } from './Notifications';
import { notificationStates } from './notificationApi';

const AIResultsAcceptance = lazy(() =>
  import('./AIResultsAcceptance').then((m) => ({ default: m.AIResultsAcceptance })),
);
const CaseAnalysis = lazy(() =>
  import('./CaseAnalysis').then((m) => ({ default: m.CaseAnalysis })),
);
const CaseGeneration = lazy(() =>
  import('./CaseGeneration').then((m) => ({ default: m.CaseGeneration })),
);
const Cases = lazy(() => import('./Cases').then((m) => ({ default: m.Cases })));
const ChangeAnalysis = lazy(() =>
  import('./ChangeAnalysis').then((m) => ({ default: m.ChangeAnalysis })),
);
const CodeAnalysis = lazy(() =>
  import('./CodeAnalysis').then((m) => ({ default: m.CodeAnalysis })),
);
const Documents = lazy(() => import('./Documents').then((m) => ({ default: m.Documents })));
const Platform = lazy(() => import('./Platform').then((m) => ({ default: m.Platform })));
const Prototypes = lazy(() => import('./Prototypes').then((m) => ({ default: m.Prototypes })));
const RequirementChat = lazy(() =>
  import('./RequirementChat').then((m) => ({ default: m.RequirementChat })),
);
const RiskReports = lazy(() => import('./RiskReports').then((m) => ({ default: m.RiskReports })));
const Skills = lazy(() => import('./Skills').then((m) => ({ default: m.Skills })));

type SidebarLayout = { width: number; collapsed: boolean };
const DEFAULT_SIDEBAR_WIDTH = 236;
const SIDEBAR_STORAGE = 'verity-sidebar-layout';
const clampSidebarWidth = (value: number) =>
  Math.max(200, Math.min(360, Number.isFinite(value) ? value : DEFAULT_SIDEBAR_WIDTH));
function readSidebarLayout(): SidebarLayout {
  try {
    const value = JSON.parse(localStorage.getItem(SIDEBAR_STORAGE) || 'null');
    return {
      width: clampSidebarWidth(
        typeof value?.width === 'number' ? value.width : DEFAULT_SIDEBAR_WIDTH,
      ),
      collapsed: value?.collapsed === true,
    };
  } catch {
    return { width: DEFAULT_SIDEBAR_WIDTH, collapsed: false };
  }
}

const groups = [
  { title: '', items: [['/', '项目概览', 'grid']] },
  {
    title: '项目资料',
    items: [
      ['/documents', '需求资料', 'file'],
      ['/prototypes', '原型资料', 'image'],
      ['/cases', '用例管理', 'list'],
    ],
  },
  {
    title: 'AI 分析工作台',
    items: [
      ['/requirements', '需求分析', 'stars'],
      ['/generate', '用例生成', 'layers'],
      ['/coverage', '用例分析', 'chart'],
      ['/code', '代码分析', 'git'],
      ['/changes', '变更分析', 'zap'],
    ],
  },
  {
    title: '配置与管理',
    items: [
      ['/skills', 'Skill 管理', 'spark'],
      ['/ai-acceptance', 'AI结果验收', 'shield'],
      ['/project', '项目设置', 'settings'],
      ['/platform', '平台设置', 'user'],
    ],
  },
];
const modules = groups.flatMap((group) => group.items);

function Pending({ name }: { name: string }) {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{name}</h1>
        </div>
      </div>
      <section className="panel panel-pad">
        <span className="badge">尚未实现</span>
        <h2 className="mt">功能待接入</h2>
      </section>
    </>
  );
}
export function App() {
  const { pathname } = useLocation();
  const paths = [
    ...modules.map(([path]) => path),
    '/login',
    '/requirements/chat/:reportId',
    '/interfaces',
    '/projects',
    '/settings',
  ];
  return paths.some((path) => matchPath(path, pathname)) ? <AuthenticatedApp /> : <NotFound />;
}

function AuthenticatedApp() {
  const { pathname } = useLocation();
  const auth = useAuth(pathname);
  const [passwordChanged, setPasswordChanged] = useState(false);
  if (auth.loading || auth.error) return <AuthStatus error={auth.error} onRetry={auth.refresh} />;
  if (!auth.user) {
    return pathname === '/login' ? (
      <Login
        notice={passwordChanged ? '密码已修改，请使用新密码登录。' : undefined}
        onLogin={(user) => {
          setPasswordChanged(false);
          auth.updateUser(user);
        }}
      />
    ) : (
      <Navigate to="/login" replace />
    );
  }
  if (pathname === '/login') return <Navigate to="/" replace />;
  return (
    <Workspace
      key={auth.user.id}
      user={auth.user}
      onUserChange={auth.updateUser}
      onPasswordChanged={() => {
        setPasswordChanged(true);
        auth.updateUser(null);
      }}
    />
  );
}

function Workspace({
  user,
  onUserChange,
  onPasswordChanged,
}: {
  user: User;
  onUserChange: (user: User | null) => void;
  onPasswordChanged: () => void;
}) {
  const { pathname, search } = useLocation();
  const sourceId = Number(new URLSearchParams(search).get('document'));
  const documentId = Number.isSafeInteger(sourceId) && sourceId > 0 ? sourceId : undefined;
  const [menuOpen, setMenuOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [taskCounts, setTaskCounts] = useState<{
    projectId: number;
    queued: number;
    running: number;
  }>();
  const receiveTaskCounts = useCallback(
    (projectId: number, counts: { queued: number; running: number } | null) => {
      setTaskCounts((previous) => {
        if (!counts) return previous?.projectId === projectId ? undefined : previous;
        if (
          previous?.projectId === projectId &&
          previous.queued === counts.queued &&
          previous.running === counts.running
        )
          return previous;
        return { projectId, ...counts };
      });
    },
    [],
  );
  const [completions, setCompletions] = useState(
    new Map<number, { message: string; time: number }>(),
  );
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const current = modules.find((m) => m[0] === pathname)?.[1] || '页面不存在';
  const endSession = useCallback(() => onUserChange(null), [onUserChange]);
  const projects = useProjects(user.id, endSession);
  const projectId = projects.current?.id;
  const mainPanel = useRef<HTMLElement>(null);
  useEffect(() => {
    const panel = mainPanel.current;
    if (!panel) return;
    // Keep enough document height for the current viewport while details change.
    // Release spare space as the reader scrolls back up.
    function releaseSpace() {
      if (!panel?.style.minHeight) return;
      const minimum = Math.ceil(window.innerHeight - panel.getBoundingClientRect().top);
      if (minimum < parseFloat(panel.style.minHeight))
        panel.style.minHeight = window.scrollY ? `${minimum}px` : '';
    }
    window.addEventListener('scroll', releaseSpace, { passive: true });
    return () => {
      window.removeEventListener('scroll', releaseSpace);
      panel.style.minHeight = '';
      panel.style.overflowAnchor = '';
    };
  }, [pathname, projectId]);

  const [accountViews] = useState(() => ({
    acceptance: new Map<string, unknown>(),
    platform: new Map<string, unknown>(),
    skills: new Map<string, unknown>(),
  }));
  const projectViews = useMemo(
    () => ({
      projectId,
      overview: new Map<string, unknown>(),
      prototypes: new Map<string, unknown>(),
      documents: new Map<string, unknown>(),
      settings: new Map<string, unknown>(),
      cases: new Map<string, unknown>(),
      requirements: new Map<string, unknown>(),
      requirementChat: new Map<string, unknown>(),
      code: new Map<string, unknown>(),
      changes: new Map<string, unknown>(),
      coverage: new Map<string, unknown>(),
    }),
    [projectId],
  );
  const generationPageCache = useMemo<GenerationPageCache>(() => ({ projectId }), [projectId]);
  const [creatingProject, setCreatingProject] = useState(false);
  const projectPicker = useRef<HTMLDetailsElement>(null);
  const accountMenu = useRef<HTMLDetailsElement>(null);
  const [accountDialog, setAccountDialog] = useState<'profile' | 'password' | null>(null);
  const [profileNotice, setProfileNotice] = useState('');
  const [sidebar, setSidebar] = useState<SidebarLayout>(readSidebarLayout);
  const sidebarValue = useRef(sidebar);
  const resizeHandle = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ id: number; width: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  function updateSidebar(value: SidebarLayout, persist = true) {
    sidebarValue.current = value;
    setSidebar(value);
    if (persist) {
      try {
        localStorage.setItem(SIDEBAR_STORAGE, JSON.stringify(value));
      } catch {
        /* Keep usable when storage is blocked. */
      }
    }
  }
  const finishResize = useCallback((cancel = false) => {
    const start = dragStart.current;
    if (!start) return;
    dragStart.current = null;
    const value = {
      ...sidebarValue.current,
      width: cancel ? start.width : sidebarValue.current.width,
    };
    sidebarValue.current = value;
    setSidebar(value);
    setDragging(false);
    if (resizeHandle.current?.hasPointerCapture(start.id))
      resizeHandle.current.releasePointerCapture(start.id);
    try {
      localStorage.setItem(SIDEBAR_STORAGE, JSON.stringify(value));
    } catch {
      /* In-memory fallback. */
    }
  }, []);

  useEffect(() => {
    function outside(event: PointerEvent) {
      for (const menu of [projectPicker.current, accountMenu.current]) {
        if (event.target instanceof Node && menu && !menu.contains(event.target)) menu.open = false;
      }
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (dragStart.current) {
        finishResize(true);
        resizeHandle.current?.focus();
      }
      for (const menu of [projectPicker.current, accountMenu.current]) {
        if (menu?.open) {
          menu.open = false;
          menu.querySelector('summary')?.focus();
        }
      }
    }
    function resize() {
      finishResize(true);
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', resize);
    };
  }, [finishResize]);

  function chooseProject(id: number) {
    projects.setSelected(id);
    if (projectPicker.current) {
      projectPicker.current.open = false;
      projectPicker.current.querySelector('summary')?.focus();
    }
  }

  async function logout() {
    setLoggingOut(true);
    setLogoutError('');
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error('logout_failed');
      endSession();
    } catch {
      setLogoutError('退出未完成，请重试。');
      if (accountMenu.current) accountMenu.current.open = true;
    } finally {
      setLoggingOut(false);
    }
  }

  function openAccountDialog(dialog: 'profile' | 'password') {
    setProfileNotice('');
    if (accountMenu.current) accountMenu.current.open = false;
    accountMenu.current?.querySelector('summary')?.focus();
    setAccountDialog(dialog);
  }

  function closeAccountDialog() {
    setAccountDialog(null);
    requestAnimationFrame(() => accountMenu.current?.querySelector('summary')?.focus());
  }
  return (
    <div
      className={`app${menuOpen ? ' menu-open' : ''}${sidebar.collapsed ? ' sidebar-collapsed' : ''}${dragging ? ' sidebar-dragging' : ''}`}
      style={{ '--sidebar-expanded': `${sidebar.width}px` } as CSSProperties}
    >
      <aside className="sidebar" aria-label="侧边栏">
        <button
          className="sidebar-toggle"
          type="button"
          aria-controls="workspace-navigation"
          aria-label={sidebar.collapsed ? '展开侧栏' : '收起侧栏'}
          aria-expanded={!sidebar.collapsed}
          title={sidebar.collapsed ? '展开侧栏' : '收起侧栏'}
          onClick={() => {
            if (projectPicker.current) projectPicker.current.open = false;
            if (window.innerWidth <= 900) setMenuOpen(false);
            else
              updateSidebar({
                ...sidebarValue.current,
                collapsed: !sidebarValue.current.collapsed,
              });
          }}
        >
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="m10 4-4 4 4 4"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <div
          ref={resizeHandle}
          className="sidebar-resize"
          role="separator"
          aria-label="调整侧栏宽度"
          aria-orientation="vertical"
          aria-valuemin={200}
          aria-valuemax={360}
          aria-valuenow={sidebar.width}
          tabIndex={0}
          title="拖动调整宽度；双击恢复默认；方向键微调"
          onPointerDown={(event) => {
            if (event.button !== 0 || window.innerWidth <= 900 || sidebar.collapsed) return;
            event.preventDefault();
            dragStart.current = { id: event.pointerId, width: sidebar.width };
            event.currentTarget.setPointerCapture(event.pointerId);
            setDragging(true);
            if (projectPicker.current) projectPicker.current.open = false;
          }}
          onPointerMove={(event) => {
            if (dragStart.current?.id === event.pointerId)
              updateSidebar(
                { ...sidebarValue.current, width: clampSidebarWidth(event.clientX) },
                false,
              );
          }}
          onPointerUp={() => finishResize()}
          onPointerCancel={() => finishResize(true)}
          onLostPointerCapture={() => finishResize()}
          onDoubleClick={() =>
            updateSidebar({ ...sidebarValue.current, width: DEFAULT_SIDEBAR_WIDTH })
          }
          onKeyDown={(event) => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const width =
              event.key === 'Home'
                ? 200
                : event.key === 'End'
                  ? 360
                  : clampSidebarWidth(sidebar.width + (event.key === 'ArrowRight' ? 8 : -8));
            updateSidebar({ ...sidebarValue.current, width });
          }}
        />
        <Link to="/" className="brand" aria-label="质序首页">
          <Owl follow wave />
          <div>
            <strong>质序</strong>
            <small>软件质量分析平台</small>
          </div>
        </Link>
        <div className="project-pick">
          <details className="project-switch" ref={projectPicker}>
            <summary
              aria-label={`切换项目：${projects.current?.name || '未选择项目'}`}
              aria-disabled={projects.loading}
              onClick={(event) => {
                if (projects.loading) event.preventDefault();
              }}
            >
              <span className="project-icon" aria-hidden="true">
                <Icon name="box" />
              </span>
              <span className="project-current">
                <span className="project-caption">当前项目</span>
                <strong title={projects.current?.name}>
                  {projects.loading ? '正在加载项目…' : projects.current?.name || '选择项目'}
                </strong>
              </span>
              <svg className="project-chevron" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="m4 6 4 4 4-4"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </summary>
            <div className="project-dropdown">
              <div className="project-dropdown-heading">切换项目</div>
              <div className="project-options" aria-label="可选项目">
                {projects.projects.map((project) => (
                  <button
                    type="button"
                    key={project.id}
                    className={`project-option${projects.selected === project.id ? ' selected' : ''}`}
                    aria-current={projects.selected === project.id ? 'true' : undefined}
                    title={project.name}
                    disabled={projects.loading}
                    onClick={() => chooseProject(project.id)}
                  >
                    <span>{project.name}</span>
                    <span className="project-selected-mark" aria-hidden="true">
                      {projects.selected === project.id ? '✓' : ''}
                    </span>
                  </button>
                ))}
                {!projects.projects.length && (
                  <p className="hint" role="status">
                    {projects.error ? '项目加载失败，请重试。' : '暂无可访问的项目。'}
                  </p>
                )}
              </div>
              <button
                className="collapsed-project-create"
                onClick={() => {
                  if (projectPicker.current) projectPicker.current.open = false;
                  setCreatingProject(true);
                }}
              >
                ＋ 创建项目
              </button>
            </div>
          </details>
          <button
            className="project-create"
            aria-label="创建项目"
            title="创建项目"
            onClick={() => {
              if (projectPicker.current) projectPicker.current.open = false;
              setCreatingProject(true);
            }}
          >
            +
          </button>
        </div>
        <nav className="nav-scroll" id="workspace-navigation" aria-label="主导航">
          {groups.map((group) => (
            <Fragment key={group.title}>
              {group.title && <div className="nav-label">{group.title}</div>}
              {group.items
                .filter(([path]) => path !== '/ai-acceptance' || user.platform_role === 'ADMIN')
                .map(([path, name, icon]) => (
                  <NavLink
                    key={path}
                    to={path}
                    end={path === '/'}
                    title={name}
                    aria-label={name}
                    onClick={() => setMenuOpen(false)}
                    className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}
                  >
                    <Icon name={icon} />
                    <span className="nav-text">{name}</span>
                  </NavLink>
                ))}
            </Fragment>
          ))}
        </nav>
        {projectId && (
          <OverviewTaskLink key={projectId} projectId={projectId} onCounts={receiveTaskCounts} />
        )}
        <details className="account-menu sidebar-account" ref={accountMenu}>
          <summary
            className="account-trigger"
            aria-label={`账号菜单：${user.display_name}`}
            title="账号菜单"
          >
            <AccountAvatar name={user.display_name} src={avatarSource(user)} />
            <span className="sidebar-account-label">
              <strong>{user.display_name}</strong>
              <small>{platformRoleLabels[user.platform_role]}</small>
            </span>
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="m4 6 4 4 4-4"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </summary>
          <div className="account-dropdown">
            <div className="account-menu-info">
              <strong>{user.display_name}</strong>
              <span>账号：{user.login_name}</span>
              <span>{platformRoleLabels[user.platform_role]}</span>
            </div>
            {profileNotice && (
              <p className="account-notice account-profile-notice" role="status">
                {profileNotice}
              </p>
            )}
            <button
              type="button"
              className="account-menu-action"
              aria-haspopup="dialog"
              disabled={loggingOut}
              onClick={() => openAccountDialog('profile')}
            >
              <Icon name="user" />
              个人资料
            </button>
            <button
              type="button"
              className="account-menu-action"
              aria-haspopup="dialog"
              disabled={loggingOut}
              onClick={() => openAccountDialog('password')}
            >
              <Icon name="lock" />
              修改密码
            </button>
            <button type="button" className="account-logout" disabled={loggingOut} onClick={logout}>
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path
                  d="M8 4H4v12h4m4-10 4 4-4 4m-4-4h8"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              {loggingOut ? '正在退出…' : '退出登录'}
            </button>
            {logoutError && (
              <p className="form-error" role="alert">
                {logoutError}
              </p>
            )}
          </div>
        </details>
      </aside>
      {accountDialog === 'profile' && (
        <ProfileDialog
          user={user}
          onClose={closeAccountDialog}
          onSessionEnd={endSession}
          onSaved={(updated) => {
            onUserChange(updated);
            closeAccountDialog();
            setProfileNotice('个人资料已保存。');
            if (accountMenu.current) accountMenu.current.open = true;
          }}
        />
      )}
      {accountDialog === 'password' && (
        <ChangePasswordDialog
          onClose={closeAccountDialog}
          onSessionEnd={endSession}
          onChanged={onPasswordChanged}
        />
      )}
      <div className="shell">
        <header className="topbar">
          <div className="row">
            <button
              className="mobile-toggle ghost small"
              aria-label="展开导航"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(!menuOpen)}
            >
              ☰
            </button>
            <div className="breadcrumb">
              <span>工作空间</span>
              <Icon name="chevron" />
              <span>{projects.current?.name || '未选择项目'}</span>
              <Icon name="chevron" />
              <strong>{current}</strong>
            </div>
          </div>
          <div className="topbar-right">
            <button className="ghost small" aria-haspopup="dialog" onClick={() => setHelp(true)}>
              <Icon name="file" />
              业务说明
            </button>
            <Notifications
              selectProject={chooseProject}
              onSessionEnd={endSession}
              reportCompletion={(items) => {
                const recent = new Map<number, { message: string; time: number }>();
                const cutoff = Date.now() - 120000;
                for (const item of items) {
                  const time = Date.parse(item.createdAt);
                  if (!Number.isFinite(time) || time <= cutoff || recent.has(item.projectId))
                    continue;
                  recent.set(item.projectId, {
                    message: `${item.title} · ${notificationStates[item.status]}`,
                    time,
                  });
                }
                setCompletions(recent);
              }}
            />
          </div>
        </header>
        <main
          ref={mainPanel}
          className="main"
          tabIndex={-1}
          onClickCapture={(event) => {
            if (
              !(event.target instanceof Element) ||
              !event.target.closest('[data-select-analysis-record]')
            )
              return;
            const panel = event.currentTarget;
            panel.style.overflowAnchor = 'none';
            if (window.scrollY > 0)
              panel.style.minHeight = `${Math.ceil(window.innerHeight - panel.getBoundingClientRect().top)}px`;
          }}
        >
          {projects.error && (
            <div className="panel panel-pad mb" role="alert">
              {projects.error}
              <button className="small" onClick={projects.reload}>
                重新加载项目
              </button>
            </div>
          )}
          {creatingProject && (
            <CreateProjectDialog
              user={user}
              onSessionEnd={endSession}
              onClose={() => setCreatingProject(false)}
              onCreated={(project) => {
                setCreatingProject(false);
                projects.setSelected(project.id);
                projects.reload();
              }}
            />
          )}
          {help && (
            <CaseDialog
              title={`业务说明 · ${current}`}
              size="md"
              busy={false}
              onClose={() => setHelp(false)}
              footer={
                <footer className="change-dialog-footer">
                  <button type="button" onClick={() => setHelp(false)}>
                    收起说明
                  </button>
                </footer>
              }
            >
              <section>
                <h3>填写要求</h3>
                <ul>
                  <li>资料按固定版本参与分析，后续上传会保留已发起任务的输入。</li>
                  <li>AI 调用使用当前用户本人的配置。</li>
                </ul>
              </section>
              <section className="mt">
                <h3>操作说明</h3>
                <ul>
                  <li>Git 来源仅支持读取。</li>
                  <li>分析结果由人工核对，测试通过以实际测试记录为准。</li>
                </ul>
              </section>
            </CaseDialog>
          )}
          <Suspense
            fallback={
              <p className="panel-pad muted" role="status">
                正在加载页面…
              </p>
            }
          >
            <Routes>
              <Route
                path="/ai-acceptance"
                element={
                  <AIResultsAcceptance
                    user={user}
                    pageCache={accountViews.acceptance}
                    projects={projects.projects}
                    projectsLoading={projects.loading}
                    onSelectProject={projects.setSelected}
                    onSessionEnd={endSession}
                  />
                }
              />
              <Route
                path="/skills"
                element={
                  <Skills user={user} onSessionEnd={endSession} pageCache={accountViews.skills} />
                }
              />
              <Route
                path="/"
                element={
                  <ProjectOverview
                    displayName={user.display_name}
                    taskCounts={taskCounts?.projectId === projectId ? taskCounts : undefined}
                    completion={projectId === undefined ? undefined : completions.get(projectId)}
                    key={`${user.id}:${projects.current?.id}`}
                    project={projects.current}
                    pageCache={projectViews.overview}
                    onSessionEnd={endSession}
                  />
                }
              />
              <Route
                path="/prototypes"
                element={
                  <Prototypes
                    key={`${projectId}:${documentId}`}
                    project={projects.current}
                    documentId={documentId}
                    pageCache={projectViews.prototypes}
                    onSessionEnd={endSession}
                  />
                }
              />
              <Route
                path="/project"
                element={
                  <ProjectSettings
                    key={projects.current?.id || 0}
                    project={projects.current}
                    pageCache={projectViews.settings}
                    user={user}
                    onChanged={projects.reload}
                    onSessionEnd={endSession}
                  />
                }
              />
              <Route
                path="/documents"
                element={
                  <Documents
                    key={`${projectId}:${documentId}`}
                    project={projects.current}
                    documentId={documentId}
                    pageCache={projectViews.documents}
                    onSessionEnd={endSession}
                  />
                }
              />
              <Route
                path="/cases"
                element={
                  <Cases
                    key={projects.current?.id || 0}
                    project={projects.current}
                    pageCache={projectViews.cases}
                    onSessionEnd={endSession}
                  />
                }
              />
              <Route
                path="/requirements"
                element={
                  <OverviewEntry
                    projectId={projects.current?.id}
                    projectLoading={projects.loading}
                    module="requirements"
                  >
                    {(target) => (
                      <RiskReports
                        key={`${projects.current?.id}:${target?.recordType}:${target?.id}:${target?.state}`}
                        project={projects.current}
                        onSessionEnd={endSession}
                        overviewTarget={target}
                        pageCache={target ? undefined : projectViews.requirements}
                      />
                    )}
                  </OverviewEntry>
                }
              />
              <Route
                path="/requirements/chat/:reportId"
                element={
                  <RequirementChat
                    project={projects.current}
                    onSessionEnd={endSession}
                    pageCache={projectViews.requirementChat}
                  />
                }
              />
              <Route
                path="/code"
                element={
                  <OverviewEntry
                    projectId={projects.current?.id}
                    projectLoading={projects.loading}
                    module="code"
                  >
                    {(target) => (
                      <CodeAnalysis
                        key={`${projects.current?.id}:${target?.recordType}:${target?.id}:${target?.group}:${target?.state}`}
                        project={projects.current}
                        user={user}
                        onSessionEnd={endSession}
                        overviewTarget={target}
                        pageCache={target ? undefined : projectViews.code}
                      />
                    )}
                  </OverviewEntry>
                }
              />
              <Route
                path="/changes"
                element={
                  <OverviewEntry
                    projectId={projects.current?.id}
                    projectLoading={projects.loading}
                    module="changes"
                  >
                    {(target) => (
                      <ChangeAnalysis
                        key={`${projects.current?.id}:${target?.recordType}:${target?.id}:${target?.group}:${target?.state}`}
                        project={projects.current}
                        user={user}
                        onSessionEnd={endSession}
                        overviewTarget={target}
                        pageCache={target ? undefined : projectViews.changes}
                      />
                    )}
                  </OverviewEntry>
                }
              />
              <Route
                path="/generate"
                element={
                  <OverviewEntry
                    projectId={projects.current?.id}
                    projectLoading={projects.loading}
                    module="generate"
                  >
                    {(target) => (
                      <CaseGeneration
                        key={`${projects.current?.id}:${target?.recordType}:${target?.id}:${target?.group}:${target?.state}`}
                        project={projects.current}
                        user={user}
                        onSessionEnd={endSession}
                        overviewTarget={target}
                        pageCache={target ? undefined : generationPageCache}
                      />
                    )}
                  </OverviewEntry>
                }
              />
              <Route
                path="/coverage"
                element={
                  <OverviewEntry
                    projectId={projects.current?.id}
                    projectLoading={projects.loading}
                    module="coverage"
                  >
                    {(target) => (
                      <CaseAnalysis
                        key={`${projects.current?.id}:${target?.recordType}:${target?.id}:${target?.group}:${target?.state}`}
                        project={projects.current}
                        user={user}
                        onSessionEnd={endSession}
                        overviewTarget={target}
                        pageCache={target ? undefined : projectViews.coverage}
                      />
                    )}
                  </OverviewEntry>
                }
              />
              {modules
                .filter(
                  (m) =>
                    m[0] !== '/skills' &&
                    m[0] !== '/ai-acceptance' &&
                    m[0] !== '/' &&
                    m[0] !== '/platform' &&
                    m[0] !== '/project' &&
                    m[0] !== '/documents' &&
                    m[0] !== '/prototypes' &&
                    m[0] !== '/cases' &&
                    m[0] !== '/code' &&
                    m[0] !== '/changes' &&
                    m[0] !== '/generate' &&
                    m[0] !== '/coverage' &&
                    m[0] !== '/requirements',
                )
                .map(([path, name]) => (
                  <Route key={path} path={path} element={<Pending name={name} />} />
                ))}
              <Route
                path="/platform"
                element={
                  <Platform
                    user={user}
                    onSessionEnd={endSession}
                    onUserChange={(updated) => onUserChange({ ...user, ...updated })}
                    pageCache={accountViews.platform}
                  />
                }
              />
              <Route path="/interfaces" element={<Navigate to="/documents" replace />} />
              <Route path="/projects" element={<Navigate to="/project" replace />} />
              <Route path="/settings" element={<Navigate to="/platform" replace />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </main>
      </div>
    </div>
  );
}
