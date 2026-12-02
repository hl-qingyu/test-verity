import type { ReactNode } from 'react';
import { CaseDialog } from './CaseDialog';
import { FilePicker } from './FilePicker';

export type ImportPart = 'input' | 'report';

export function PairedImportFiles({
  notice,
  disabled,
  status,
  onPick,
}: {
  notice: string;
  disabled: boolean;
  status: Record<ImportPart, string>;
  onPick: (kind: ImportPart, file: File) => void;
}) {
  return (
    <>
      <p className="paired-import-notice">{notice}</p>
      <div className="form-grid paired-import-files">
        {(['input', 'report'] as const).map((kind) => (
          <section key={kind} className="evidence" aria-label={kind + '.json'}>
            <h3>{kind}.json</h3>
            <FilePicker
              accept=".json"
              label={`选择 ${kind}.json 文件`}
              disabled={disabled}
              onChange={(files) => onPick(kind, files[0])}
            />
            <p className="hint" role="status">
              {status[kind] || '尚未选择'}
            </p>
          </section>
        ))}
      </div>
    </>
  );
}

export function AnalysisImportDialog({
  menu,
  busy,
  onClose,
  action,
  children,
}: {
  menu: '需求分析' | '用例生成' | '用例分析' | '代码分析' | '变更分析';
  busy: boolean;
  onClose: () => void;
  action: ReactNode;
  children: ReactNode;
}) {
  return (
    <CaseDialog
      title={`导入${menu}结果`}
      iconName="upload"
      size="md"
      wide
      busy={busy}
      onClose={onClose}
      className="code-analysis-dialog change-analysis-dialog analysis-import-dialog"
      footer={
        <footer className="change-dialog-footer">
          <button type="button" disabled={busy} onClick={onClose}>
            取消
          </button>
          {action}
        </footer>
      }
    >
      {children}
    </CaseDialog>
  );
}
