import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import './prototype-directory.css';
import './analysis-acceptance.css';
import '@xterm/xterm/css/xterm.css';
import './cli-workspace.css';
import './prototype-link-pages.css';
import './risk-reports.css';
import './requirement-ui.css';
import './code-analysis.css';
import './change-analysis.css';
import './case-generation.css';
import './case-analysis.css';
import './skills.css';
import './project-overview.css';
import './requirement-chat.css';
import './style.css';
import './dialog-scroll.css';
import './soft-theme.css';
import './owl.css';
import { App } from './App';

const router = createBrowserRouter([
  {
    path: '*',
    element: <App />,
    errorElement: (
      <main className="panel empty" role="alert">
        <h1>页面加载失败</h1>
        <button className="primary" type="button" onClick={() => window.location.reload()}>
          重新加载页面
        </button>
      </main>
    ),
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
