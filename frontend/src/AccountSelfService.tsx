import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { User } from './Auth';
import { CaseDialog } from './CaseDialog';
import { FilePicker } from './FilePicker';
import { Form } from './Form';
import { changePassword, updateProfile } from './accountProfileApi';
import { apiErrorMessage } from './api/http';

const avatarTypes = 'image/jpeg,image/png,image/webp';
const maxAvatarBytes = 2 * 1024 * 1024;

const accountErrors = {
  account_changed: '资料已更新，请关闭窗口后重新打开。',
  avatar_too_large: '请选择不超过 2 MB 的头像图片。',
  avatar_dimensions_too_large: '图片尺寸过大，请缩小图片后重试。',
  incorrect_current_password: '当前密码错误，请重新输入。',
  invalid_avatar: '请选择有效的 JPG、PNG 或 WebP 静态图片。',
  invalid_password_envelope: '安全校验已失效，请重新提交。',
  invalid_request: '请检查填写的内容后重试。',
  origin_not_allowed: '当前访问地址未获允许，请联系管理员。',
  service_unavailable: '服务暂不可用，请稍后重试。',
  too_many_attempts: '操作次数过多，请稍后再试。',
};

export function avatarSource(user: User): string | undefined {
  if (user.has_avatar && user.updated_at) {
    return `/api/auth/me/avatar?v=${encodeURIComponent(user.updated_at)}`;
  }
}

export function AccountAvatar({ name, src }: { name: string; src?: string }) {
  const [failedSource, setFailedSource] = useState<string>();
  return (
    <span className="avatar account-avatar" aria-hidden="true">
      {src && src !== failedSource ? (
        <img src={src} alt="" onError={() => setFailedSource(src)} />
      ) : (
        Array.from(name.trim())[0] || '质'
      )}
    </span>
  );
}

function encodeAvatar(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('invalid_avatar'));
    reader.readAsDataURL(file);
  });
}

type DialogProps = { onClose: () => void; onSessionEnd: () => void };

function AccountDialogFooter({
  form,
  busy,
  disabled,
  onClose,
}: {
  form: string;
  busy: boolean;
  disabled?: boolean;
  onClose: () => void;
}) {
  return (
    <footer className="row account-dialog-actions account-self-footer">
      <button type="button" disabled={busy} onClick={onClose}>
        取消
      </button>
      <button type="submit" className="primary" form={form} disabled={busy || disabled}>
        {busy ? '正在保存…' : '保存'}
      </button>
    </footer>
  );
}

export function ProfileDialog({
  user,
  onClose,
  onSessionEnd,
  onSaved,
}: DialogProps & { user: User; onSaved: (user: User) => void }) {
  const [initial] = useState(user);
  const [displayName, setDisplayName] = useState(initial.display_name);
  const [avatar, setAvatar] = useState<File | null>();
  const [preview, setPreview] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fileError, setFileError] = useState('');
  const changed = displayName.trim() !== initial.display_name || avatar !== undefined;

  useEffect(() => {
    if (!avatar) return;
    const url = URL.createObjectURL(avatar);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [avatar]);

  function chooseAvatar([file]: File[]) {
    setFileError('');
    if (!file) return;
    if (file.size > maxAvatarBytes) return setFileError(accountErrors.avatar_too_large);
    if (file.type && !avatarTypes.split(',').includes(file.type)) {
      return setFileError(accountErrors.invalid_avatar);
    }
    setAvatar(file);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !changed || !initial.updated_at) return;
    if (!displayName.trim()) {
      setError('请输入显示名。');
      event.currentTarget.querySelector<HTMLInputElement>('[name="display_name"]')?.focus();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const saved = await updateProfile(initial.id, {
        display_name: displayName.trim(),
        updated_at: initial.updated_at,
        ...(avatar !== undefined
          ? { avatar_base64: avatar ? await encodeAvatar(avatar) : null }
          : {}),
      });
      onSaved(saved);
    } catch (problem) {
      setError(apiErrorMessage(problem, onSessionEnd, accountErrors));
    } finally {
      setBusy(false);
    }
  }

  return (
    <CaseDialog
      title="个人资料"
      iconName="user"
      size="sm"
      busy={busy}
      onClose={onClose}
      footer={
        <AccountDialogFooter
          form="edit-my-profile"
          busy={busy}
          disabled={!changed || !initial.updated_at}
          onClose={onClose}
        />
      }
    >
      <Form
        id="edit-my-profile"
        className="stack account-self-form"
        onSubmit={submit}
        onSubmitCapture={() => setError('')}
      >
        <div className="account-avatar-editor">
          <AccountAvatar
            name={displayName}
            src={avatar === undefined ? avatarSource(initial) : avatar ? preview : undefined}
          />
          <div className="account-avatar-options">
            <strong>头像</strong>
            <div className="row">
              <FilePicker accept={avatarTypes} disabled={busy} onChange={chooseAvatar} />
              {(avatar || (avatar === undefined && initial.has_avatar)) && (
                <button
                  type="button"
                  className="ghost"
                  disabled={busy}
                  onClick={() => {
                    setFileError('');
                    setAvatar(initial.has_avatar ? null : undefined);
                  }}
                >
                  使用默认头像
                </button>
              )}
            </div>
            <p className="hint">JPG、PNG 或 WebP 静态图片，最大 2 MB</p>
          </div>
        </div>
        {fileError && (
          <p role="alert" className="form-error">
            {fileError}
          </p>
        )}
        <label className="form-field">
          <span className="field-caption">账号</span>
          <input
            name="login_name"
            value={initial.login_name}
            disabled
            aria-describedby="my-login-name-hint"
            autoComplete="username"
          />
          <span id="my-login-name-hint" className="hint">
            登录账号不可自行修改，如需变更请联系管理员。
          </span>
        </label>
        <label className="form-field">
          <span className="field-caption">显示名</span>
          <input
            name="display_name"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            autoComplete="nickname"
            required
            maxLength={80}
            disabled={busy}
          />
        </label>
        {(error || !initial.updated_at) && (
          <p role="alert" className="form-error">
            {error || '当前服务尚未提供个人资料编辑。'}
          </p>
        )}
      </Form>
    </CaseDialog>
  );
}

export function ChangePasswordDialog({
  onClose,
  onSessionEnd,
  onChanged,
}: DialogProps & { onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get('password'));
    const confirmPassword = String(data.get('confirm_password'));
    if (password !== confirmPassword) {
      setError('两次输入的新密码不一致。');
      form.querySelector<HTMLInputElement>('[name="confirm_password"]')?.focus();
      return;
    }
    if (!password.trim()) {
      setError('新密码不能全为空格。');
      form.querySelector<HTMLInputElement>('[name="password"]')?.focus();
      return;
    }
    if (!globalThis.crypto?.subtle) {
      setError('当前浏览器无法安全提交密码，请使用 HTTPS 或本机地址。');
      return;
    }
    setBusy(true);
    try {
      await changePassword({
        current_password: String(data.get('current_password')),
        password,
        confirm_password: confirmPassword,
      });
      form.reset();
      onChanged();
    } catch (problem) {
      const message = apiErrorMessage(problem, onSessionEnd, accountErrors);
      setError(message);
      if (message === accountErrors.incorrect_current_password) {
        form.querySelector<HTMLInputElement>('[name="current_password"]')?.focus();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <CaseDialog
      title="修改密码"
      iconName="lock"
      size="sm"
      busy={busy}
      onClose={onClose}
      footer={<AccountDialogFooter form="change-my-password" busy={busy} onClose={onClose} />}
    >
      <Form
        id="change-my-password"
        className="stack account-self-form"
        onSubmit={submit}
        onSubmitCapture={() => setError('')}
      >
        <label className="form-field">
          <span className="field-caption">当前密码</span>
          <input
            name="current_password"
            type="password"
            autoComplete="current-password"
            maxLength={128}
            required
            readOnly={busy}
          />
        </label>
        <label className="form-field">
          <span className="field-caption">新密码</span>
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
            readOnly={busy}
          />
        </label>
        <label className="form-field">
          <span className="field-caption">确认新密码</span>
          <input
            name="confirm_password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
            readOnly={busy}
          />
        </label>
        <p className="hint">新密码为 8–128 个字符。保存后请重新登录。</p>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
      </Form>
    </CaseDialog>
  );
}
