import { useEffect, useState } from 'react';

const idleMessages = [
  '你好，我是小序。',
  '从一份需求资料开始吧。',
  '有疑问，可以打开历史对话继续问我。',
  '看完分析结果，记得做人工确认。',
];

export function OwlBubble({
  taskMessage,
  completion,
}: {
  taskMessage: string;
  completion?: { message: string; time: number };
}) {
  const [index, setIndex] = useState(() => Math.floor(Math.random() * idleMessages.length));
  const [expired, setExpired] = useState<number | null>(null);
  const completed =
    completion && completion.time !== expired && Date.now() - completion.time < 120000
      ? completion.message
      : '';
  const current = taskMessage || completed;
  useEffect(() => {
    if (taskMessage || !completion) return;
    const remaining = completion.time + 120000 - Date.now();
    if (remaining <= 0) return;
    const timer = window.setTimeout(() => setExpired(completion.time), remaining);
    return () => window.clearTimeout(timer);
  }, [completion, taskMessage]);
  useEffect(() => {
    if (current) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      const offset = 1 + Math.floor(Math.random() * (idleMessages.length - 1));
      setIndex((previous) => (previous + offset) % idleMessages.length);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [current]);
  return (
    <p className="ov-peek-tip" aria-live={current ? 'polite' : 'off'}>
      {current || idleMessages[index]}
    </p>
  );
}
