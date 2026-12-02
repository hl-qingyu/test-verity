import { useState } from 'react';
import { Form } from './Form';
import { FormSelect } from './FormSelect';
import { allReviewFindings, taskStates, reviewText, reviewErrors } from './caseAnalysisApi';
import type { ReviewRecord } from './caseAnalysisApi';

export function ReviewChat({
  record,
  functionKey,
  setFunctionKey,
  reference,
  setReference,
  busy,
  onSend,
  onManual,
}: {
  record: ReviewRecord;
  functionKey: string;
  setFunctionKey: (v: string) => void;
  reference: string;
  setReference: (v: string) => void;
  busy: boolean;
  onSend: (v: unknown) => Promise<unknown>;
  onManual: (v: number) => void;
}) {
  const [text, setText] = useState('');
  return (
    <div className="panel-pad review-chat-panel">
      <FormSelect
        label="独立对话范围"
        value={functionKey}
        options={[
          { value: '', label: '本记录整体' },
          ...Array.from(new Set(record.input.cases.map((c) => c.module).filter(Boolean))).map(
            (v) => ({ value: v, label: v }),
          ),
        ]}
        onChange={setFunctionKey}
      />
      {reference && (
        <section className="evidence">
          引用：{allReviewFindings(record).find((f) => f.key === reference)?.title}
          <button className="link" onClick={() => setReference('')}>
            移除引用
          </button>
        </section>
      )}
      <div className="review-chat">
        {record.chat
          .filter((t) => t.function_key === functionKey)
          .map((t) => (
            <article className="evidence" key={t.id}>
              <strong>提问</strong>
              <p className="review-text">{t.question}</p>
              <strong>{taskStates[t.status]}</strong>
              <p className="review-text">
                {t.answer
                  ? reviewText(t.answer)
                  : t.error_code
                    ? reviewErrors[t.error_code] || '回复未完成，请重新核对。'
                    : '等待本人AI回复…'}
              </p>
              {t.status === 'COMPLETED' && (
                <button onClick={() => onManual(t.id)}>添加为待确认事项</button>
              )}
            </article>
          ))}
      </div>
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          void onSend({
            request_id: crypto.randomUUID(),
            question: text,
            finding_key: reference,
            function_key: functionKey,
          }).then((v) => {
            if (v) setText('');
          });
        }}
      >
        <label className="field-label">
          提问
          <textarea
            value={text}
            required
            maxLength={10000}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <button
          className="primary"
          disabled={
            busy ||
            record.chat.some(
              (t) => t.function_key === functionKey && ['RUNNING', 'QUEUED'].includes(t.status),
            )
          }
        >
          使用本人AI发送
        </button>
      </Form>
    </div>
  );
}
