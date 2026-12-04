import type { DialogDraft } from './dialogDrafts';

/** Shown when a dialog reopened with unsubmitted input from the previous attempt. */
export function DialogDraftNotice({
  draft,
  onDiscard,
  disabled = false,
}: {
  draft: Pick<DialogDraft<unknown>, 'restored' | 'discard'>;
  onDiscard: () => void;
  disabled?: boolean;
}) {
  if (!draft.restored) return null;
  return (
    <p className="dialog-draft-notice" role="status">
      <span>已恢复上次未提交的内容。</span>
      <button
        type="button"
        className="ghost small"
        disabled={disabled}
        onClick={() => {
          draft.discard();
          onDiscard();
        }}
      >
        放弃草稿
      </button>
    </p>
  );
}
