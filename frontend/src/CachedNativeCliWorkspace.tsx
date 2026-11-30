import { lazy, Suspense, useEffect, useState } from 'react';
import type { ComponentProps } from 'react';
import type { NativeCliWorkspace } from './NativeCliWorkspace';

const TerminalWorkspace = lazy(() =>
  import('./NativeCliWorkspace').then((module) => ({ default: module.NativeCliWorkspace })),
);

export function CachedNativeCliWorkspace(props: ComponentProps<typeof NativeCliWorkspace>) {
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (props.open) setOpened(true);
  }, [props.open]);
  if (!opened && !props.open) return null;
  return (
    <Suspense
      fallback={
        props.open ? (
          <p className="panel-pad muted" role="status">
            正在加载 CLI 终端…
          </p>
        ) : null
      }
    >
      <TerminalWorkspace {...props} />
    </Suspense>
  );
}
