import { useEffect, useMemo, useRef } from 'react';
import { animateOwl, owl } from './owl-art';
import type { OwlState } from './owl-art';

export function Owl({
  size = 40,
  state = 'idle',
  follow = false,
  wave = false,
}: {
  size?: number;
  state?: OwlState;
  follow?: boolean;
  wave?: boolean;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const markup = useMemo(() => ({ __html: owl(size, state) }), [size, state]);

  useEffect(() => {
    if (host.current) return animateOwl(host.current, state, { follow, wave });
  }, [follow, markup, state, wave]);

  return (
    <span className="owl-host" ref={host} aria-hidden="true" dangerouslySetInnerHTML={markup} />
  );
}
