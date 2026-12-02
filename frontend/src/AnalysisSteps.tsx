import { useEffect, useRef } from 'react';

export function AnalysisSteps({ labels, step }: { labels: string[]; step: number }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(step);
  useEffect(() => {
    if (previous.current !== step) heading.current?.focus();
    previous.current = step;
  }, [step]);
  return (
    <>
      <ol className="generation-steps" aria-label="分析步骤">
        {labels.map((label, index) => (
          <li
            key={label}
            aria-current={index === step ? 'step' : undefined}
            data-done={index < step}
          >
            <span aria-hidden="true">{index < step ? '✓' : index + 1}</span>
            {label}
          </li>
        ))}
      </ol>
      <h3 ref={heading} tabIndex={-1}>
        {labels[step]}
      </h3>
    </>
  );
}
