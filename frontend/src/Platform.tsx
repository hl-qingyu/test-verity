import { useState } from 'react';
import { Icon } from './Icon';
import { useCachedView } from './pageViewCache';
import type { PageViewCache } from './pageViewCache';
import type { User } from './Auth';
import { Accounts } from './Accounts';
import { AIService } from './AIService';
import { GitHubConnections } from './GitHubConnections';
import { CaseDialog } from './CaseDialog';
import { EmptyState } from './EmptyState';

export function Platform({
  user,
  onSessionEnd,
  onUserChange,
  pageCache,
}: {
  pageCache?: PageViewCache;
  user: User;
  onSessionEnd: () => void;
  onUserChange: (user: User) => void;
}) {
  const [tab, setTab] = useCachedView(pageCache, 'tab', 'general');
  const [aiDirty, setAiDirty] = useState(false);
  const [pendingTab, setPendingTab] = useState<string | null>(null);
  const sections = [
    ['general', 'AI 服务', 'stars'],
    ['github', 'GitHub 连接', 'git'],
    ['accounts', '账号管理', 'user'],
  ];
  return (
    <>
      <div className="page-head">
        <div>
          <h1>平台设置</h1>
        </div>
      </div>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="平台设置分类">
          {sections.map(([key, name, icon]) => (
            <button
              key={key}
              className={tab === key ? 'active' : ''}
              onClick={() => {
                if (key !== tab && aiDirty) setPendingTab(key);
                else setTab(key);
              }}
              aria-current={tab === key ? 'page' : undefined}
            >
              <Icon name={icon} />
              {name}
            </button>
          ))}
        </nav>
        {tab === 'general' ? (
          <AIService
            isAdmin={user.platform_role === 'ADMIN'}
            onSessionEnd={onSessionEnd}
            onDirtyChange={setAiDirty}
          />
        ) : tab === 'github' ? (
          <GitHubConnections onSessionEnd={onSessionEnd} />
        ) : user.platform_role !== 'ADMIN' ? (
          <section className="panel">
            <EmptyState
              owl="ask"
              title="仅平台管理员可配置"
              description="当前账号没有此项管理权限。"
            />
          </section>
        ) : (
          <Accounts user={user} onSessionEnd={onSessionEnd} onUserChange={onUserChange} />
        )}
      </div>
      {pendingTab && (
        <CaseDialog
          title="放弃未保存内容？"
          confirmation="ask"
          busy={false}
          onClose={() => setPendingTab(null)}
        >
          <p>AI 配置表单有未保存内容，切换设置分类将放弃本次修改。</p>
          <div className="row mt">
            <button onClick={() => setPendingTab(null)}>继续编辑</button>
            <button
              className="primary"
              onClick={() => {
                setTab(pendingTab);
                setPendingTab(null);
                setAiDirty(false);
              }}
            >
              放弃并继续
            </button>
          </div>
        </CaseDialog>
      )}
    </>
  );
}
