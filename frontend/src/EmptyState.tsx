import type { ReactNode } from 'react';
import { Owl } from './Owl';
import type { OwlState } from './owl-art';

export function EmptyState({
  title,
  description,
  owl,
  compact = false,
  className,
  children,
}: {
  title: string;
  description?: string;
  owl?: OwlState;
  compact?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={[
        'empty-state',
        compact && 'empty-state-compact',
        owl && 'empty-state-illustrated',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="empty-state-content">
        {owl && (
          <div className="empty-state-owl">
            <Owl size={compact ? 44 : 72} state={owl} follow={owl === 'idle'} />
          </div>
        )}
        <div className="empty-state-copy">
          <h3>{title}</h3>
          {description && <p>{description}</p>}
          {children && <div className="empty-state-actions">{children}</div>}
        </div>
      </div>
    </div>
  );
}
