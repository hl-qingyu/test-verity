import { Owl } from './Owl';

export function NotFound() {
  return (
    <main className="verity-not-found" aria-labelledby="not-found-title">
      <header>
        <strong>质序</strong>
        <span>VERITY / AI QUALITY</span>
      </header>
      <div className="not-found-content">
        <div className="not-found-art" aria-hidden="true">
          <Owl size={146} state="ask" />
          <span className="not-found-number">404</span>
        </div>
        <h1 id="not-found-title">找不到这个页面</h1>
        <p>链接可能已变更，或页面已移除。</p>
        <a className="button-link primary" href="/">
          <span aria-hidden="true">←</span> 返回
        </a>
      </div>
    </main>
  );
}
