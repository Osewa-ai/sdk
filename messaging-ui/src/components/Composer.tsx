import { useComposer } from "@osewa/messaging-react";
import { useCallback, useId, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from "react";
import { useOsewaUI } from "../context.tsx";
import { CloseIcon, IconButton, PaperclipIcon, SendIcon } from "./basics.tsx";

export interface ComposerProps {
  conversationId: string;
  disabled?: boolean;
  allowAttachments?: boolean;
}

export function useAttachmentDrafts() {
  const [files, setFiles] = useState<File[]>([]);
  const add = useCallback((list: FileList | File[] | null | undefined) => {
    if (!list) return;
    const incoming = Array.from(list);
    if (incoming.length > 0) setFiles((f) => [...f, ...incoming]);
  }, []);
  const remove = useCallback((index: number) => setFiles((f) => f.filter((_, i) => i !== index)), []);
  const clear = useCallback(() => setFiles([]), []);
  return { files, add, remove, clear };
}

export function AttachmentDrafts({ files, onRemove }: { files: File[]; onRemove: (i: number) => void }) {
  const { strings } = useOsewaUI();
  if (files.length === 0) return null;
  return (
    <ul className="osw-drafts">
      {files.map((f, i) => (
        <li key={`${f.name}-${i}`} className="osw-draft">
          <span>{f.name}</span>
          <IconButton label={strings.removeAttachment(f.name)} onClick={() => onRemove(i)}>
            <CloseIcon />
          </IconButton>
        </li>
      ))}
    </ul>
  );
}

export function Composer({ conversationId, disabled, allowAttachments = true }: ComposerProps) {
  const { client, strings } = useOsewaUI();
  const { send, notifyTyping, stopTyping } = useComposer(client, conversationId);
  const [body, setBody] = useState("");
  const [dragging, setDragging] = useState(false);
  const drafts = useAttachmentDrafts();
  const fileInput = useRef<HTMLInputElement>(null);
  const inputId = useId();

  const canSend = !disabled && (body.trim() !== "" || drafts.files.length > 0);

  const submit = () => {
    if (!canSend) return;
    const text = body;
    const files = drafts.files;
    setBody("");
    drafts.clear();
    stopTyping();
    void send({ body: text.trim(), attachments: files });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!allowAttachments) return;
    const files = Array.from(e.clipboardData?.files ?? []);
    if (files.length > 0) {
      e.preventDefault();
      drafts.add(files);
    }
  };

  const dragProps = allowAttachments
    ? {
        onDragOver: (e: DragEvent) => {
          e.preventDefault();
          setDragging(true);
        },
        onDragLeave: () => setDragging(false),
        onDrop: (e: DragEvent) => {
          e.preventDefault();
          setDragging(false);
          drafts.add(e.dataTransfer?.files);
        },
      }
    : {};

  return (
    <form
      className="osw-composer"
      data-dragging={dragging || undefined}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      {...dragProps}
    >
      {dragging && <div className="osw-dropzone">{strings.dropFiles}</div>}
      <AttachmentDrafts files={drafts.files} onRemove={drafts.remove} />
      <div className="osw-composer-row">
        {allowAttachments && (
          <>
            <IconButton label={strings.attach} onClick={() => fileInput.current?.click()} disabled={disabled}>
              <PaperclipIcon />
            </IconButton>
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              tabIndex={-1}
              aria-label={strings.attach}
              onChange={(e) => {
                drafts.add(e.target.files);
                e.target.value = "";
              }}
            />
          </>
        )}
        <label htmlFor={inputId} className="osw-visually-hidden">
          {strings.messageLabel}
        </label>
        <textarea
          id={inputId}
          className="osw-input"
          rows={1}
          value={body}
          placeholder={strings.messagePlaceholder}
          disabled={disabled}
          onChange={(e) => {
            setBody(e.target.value);
            if (e.target.value) notifyTyping();
            else stopTyping();
          }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={stopTyping}
        />
        <button type="submit" className="osw-send" aria-label={strings.send} title={strings.send} disabled={!canSend}>
          <SendIcon />
        </button>
      </div>
    </form>
  );
}
