import { useId, useState } from 'react';
import { FormSelect } from './FormSelect';

const pageSizes = [10, 20, 50, 100] as const;
type Props = {
  page: number;
  pages?: number;
  hasNext?: boolean;
  size?: number;
  onSizeChange?: (size: (typeof pageSizes)[number]) => void;
  disabled?: boolean;
  onChange: (page: number) => void;
};

export function PageJump(props: Props) {
  return <PageJumpInput {...props} />;
}

function PageJumpInput({
  page,
  pages,
  hasNext = false,
  size,
  onSizeChange,
  disabled = false,
  onChange,
}: Props) {
  const [draft, setDraft] = useState({ page, pages, size, value: String(page), error: '' }),
    id = useId();
  if (draft.page !== page || draft.pages !== pages || draft.size !== size) {
    setDraft({ page, pages, size, value: String(page), error: '' });
  }
  const { value, error } =
    draft.page === page && draft.pages === pages && draft.size === size
      ? draft
      : { value: String(page), error: '' };
  const locked = disabled || (pages !== undefined && pages <= 1);
  const last = pages ?? page + Number(hasNext);
  const numbers =
    last <= 7
      ? Array.from({ length: last }, (_, index) => index + 1)
      : Array.from(new Set([1, page - 1, page, page + 1, last]))
          .filter((number) => number >= 1 && number <= last)
          .sort((a, b) => a - b);
  function jump() {
    if (locked) return;
    const target = Number(value);
    if (
      !/^\d+$/.test(value.trim()) ||
      !Number.isSafeInteger(target) ||
      target < 1 ||
      (pages !== undefined && target > pages)
    ) {
      setDraft({
        page,
        pages,
        size,
        value,
        error:
          pages !== undefined ? `请输入1至${pages}之间的整数页码。` : '请输入有效的正整数页码。',
      });
      return;
    }
    setDraft({ page, pages, size, value, error: '' });
    if (target !== page) onChange(target);
  }
  return (
    <div className="page-jump">
      {size !== undefined && onSizeChange && (
        <div className="row page-jump-options">
          <FormSelect
            label="每页条数"
            hideLabel
            value={String(size)}
            disabled={disabled}
            options={pageSizes.map((count) => ({
              value: String(count),
              label: `每页 ${count} 条`,
            }))}
            onChange={(choice) => {
              const count = pageSizes.find((option) => String(option) === choice);
              if (count !== undefined && count !== size) onSizeChange(count);
            }}
          />
          <div className="row page-jump-numbers" role="group" aria-label="页码">
            {numbers.map((number, index) => (
              <span key={number}>
                {index > 0 && number - numbers[index - 1] > 1 && <span aria-hidden="true">…</span>}
                <button
                  type="button"
                  className={number === page ? 'small primary' : 'small'}
                  aria-label={`第 ${number} 页`}
                  aria-current={number === page ? 'page' : undefined}
                  disabled={disabled}
                  onClick={() => {
                    if (number !== page) onChange(number);
                  }}
                >
                  {number}
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="row page-jump-controls">
        <label htmlFor={id}>跳至</label>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          aria-label="跳转页码"
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          disabled={locked}
          value={value}
          onChange={(event) => {
            setDraft({ page, pages, size, value: event.target.value, error: '' });
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              event.stopPropagation();
              jump();
            }
          }}
        />
        <span>页</span>
        <button type="button" className="small" disabled={locked} onClick={jump}>
          确定
        </button>
      </div>
      {error && (
        <span id={`${id}-error`} className="form-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
