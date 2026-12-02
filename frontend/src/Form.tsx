import { useEffect, useId, useLayoutEffect, useState } from 'react';
import type { ComponentProps } from 'react';
import { createPortal } from 'react-dom';

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLButtonElement;

function invalidField(control: Element): control is Field {
  if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement)
    return control.willValidate && !control.validity.valid;
  return (
    control instanceof HTMLButtonElement &&
    control.matches('[data-select-required][data-select-empty]:not(:disabled)')
  );
}

function FieldError({ field }: { field: Field }) {
  const id = useId();
  const host = field.closest('label, .form-field') ?? field.parentElement;
  const title =
    host?.querySelector('.field-caption')?.textContent?.trim() ||
    field.getAttribute('aria-label') ||
    '此项';
  const existing = field
    .getAttribute('aria-describedby')
    ?.split(/\s+/)
    .some((token) => {
      const hint = document.getElementById(token);
      return token !== id && hint?.classList.contains('form-error');
    });
  useLayoutEffect(() => {
    if (existing || !host) return;
    const previous = field.getAttribute('aria-invalid');
    field.setAttribute('aria-invalid', 'true');
    const describedBy = field.getAttribute('aria-describedby');
    field.setAttribute('aria-describedby', [describedBy, id].filter(Boolean).join(' '));
    return () => {
      if (previous === null) field.removeAttribute('aria-invalid');
      else field.setAttribute('aria-invalid', previous);
      const remaining = (field.getAttribute('aria-describedby') || '')
        .split(/\s+/)
        .filter((token) => token && token !== id);
      if (remaining.length) field.setAttribute('aria-describedby', remaining.join(' '));
      else field.removeAttribute('aria-describedby');
    };
  }, [field, host, existing, id]);
  if (!host || existing) return null;
  let message;
  if (field instanceof HTMLButtonElement) message = `请选择${title}。`;
  else if (field.validity.valueMissing) message = `请填写${title}。`;
  else if (field.validity.tooShort) message = `${title}至少需要 ${field.minLength} 个字符。`;
  else if (field.type === 'url') message = '请输入完整的网址。';
  else message = `请检查${title}的格式或长度。`;
  return createPortal(
    <span className="dialog-field-error" id={id}>
      {message}
    </span>,
    host,
  );
}

function DialogErrors({ form, fields }: { form: HTMLFormElement; fields: Field[] }) {
  const [, update] = useState(0);
  useLayoutEffect(() => {
    fields[0]?.focus();
  }, [fields]);
  useEffect(() => {
    // Controlled dropdowns and conditional requirements can change without a native input event.
    const refresh = () => update((n) => n + 1);
    const observer = new MutationObserver(refresh);
    observer.observe(form, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        'required',
        'readonly',
        'disabled',
        'data-select-empty',
        'data-select-required',
        'value',
      ],
    });
    form.addEventListener('input', refresh);
    return () => {
      observer.disconnect();
      form.removeEventListener('input', refresh);
    };
  }, [form]);
  return fields.map((field, index) =>
    field.form === form && invalidField(field) ? <FieldError key={index} field={field} /> : null,
  );
}

export function Form({
  children,
  onSubmit,
  validationMessage,
  ...props
}: ComponentProps<'form'> & { validationMessage?: string }) {
  const [error, setError] = useState('');
  const [dialogErrors, setDialogErrors] = useState<{
    form: HTMLFormElement;
    fields: Field[];
  } | null>(null);
  return (
    <form
      {...props}
      noValidate
      onSubmit={(event) => {
        const form = event.currentTarget;
        const fields = Array.from(form.elements).filter(invalidField);
        const first = fields[0];
        if (first) {
          event.preventDefault();
          if (form.closest('dialog')) setDialogErrors({ form, fields });
          else {
            setError(
              validationMessage ??
                (first instanceof HTMLInputElement || first instanceof HTMLTextAreaElement
                  ? first.validity.valueMissing
                    ? '请填写必填项。'
                    : '输入格式或长度不符合要求，请检查当前聚焦的字段。'
                  : '请选择必填选项。'),
            );
            first.focus();
          }
          return;
        }
        setDialogErrors(null);
        setError('');
        onSubmit?.(event);
      }}
    >
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {dialogErrors && <DialogErrors {...dialogErrors} />}
      {children}
    </form>
  );
}
