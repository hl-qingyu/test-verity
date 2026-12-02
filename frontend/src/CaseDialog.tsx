import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Owl } from './Owl';
import { Icon } from './Icon';
export function CaseDialog({
  title,
  busy,
  onClose,
  children,
  wide = false,
  className = '',
  footer,
  sideControls,
  icon,
  iconName = 'file',
  size,
  confirmation,
  scrollBody = true,
}: {
  title: string;
  busy: boolean;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  className?: string;
  footer?: ReactNode;
  sideControls?: ReactNode;
  icon?: ReactNode;
  iconName?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  confirmation?: 'alert' | 'ask' | 'happy';
  scrollBody?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const content = (
    <>
      <header className="doc-dialog-head">
        <div className="dialog-title">
          {confirmation ? (
            <Owl size={72} state={confirmation} />
          ) : (
            icon || (
              <span className="dialog-icon">
                <Icon name={iconName} />
              </span>
            )
          )}
          <h2>{title}</h2>
        </div>
        <button
          className="ghost small dialog-close"
          type="button"
          aria-label="关闭对话框"
          disabled={busy}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </header>
      <div className="panel-pad">{children}</div>
      {footer}
    </>
  );
  return (
    <dialog
      {...{ closedby: 'any' }}
      ref={ref}
      className={`account-dialog case-dialog${wide ? ' wide' : ''} ${className}${confirmation ? ' owl-confirmation' : ''}`}
      aria-label={title}
      aria-busy={busy}
      role={confirmation ? 'alertdialog' : undefined}
      data-confirmation={confirmation}
      data-dialog-size={size ?? (confirmation ? 'sm' : undefined)}
      data-scroll-body={scrollBody && !sideControls ? '' : undefined}
      onCancel={(e) => {
        e.preventDefault();
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      {sideControls}
      {sideControls ? <div className="case-dialog-surface">{content}</div> : content}
    </dialog>
  );
}
