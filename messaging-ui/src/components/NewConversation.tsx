import type { Conversation } from "@osewa/messaging";
import { useStartConversation } from "@osewa/messaging-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { useOsewaUI } from "../context.tsx";
import { AttachmentDrafts, useAttachmentDrafts } from "./Composer.tsx";
import { IconButton, PaperclipIcon } from "./basics.tsx";

export interface NewConversationProps {
  onStarted: (conversation: Conversation) => void;
  context?: Record<string, string>;
  defaultSubject?: string;
  allowAttachments?: boolean;
}

export function NewConversation({ onStarted, context, defaultSubject = "", allowAttachments = true }: NewConversationProps) {
  const { client, strings } = useOsewaUI();
  const { start, starting, error } = useStartConversation(client);
  const [subject, setSubject] = useState(defaultSubject);
  const [body, setBody] = useState("");
  const drafts = useAttachmentDrafts();
  const fileInput = useRef<HTMLInputElement>(null);
  const subjectId = useId();
  const bodyId = useId();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !body.trim() || starting) return;
    const input = {
      subject: subject.trim(),
      body: body.trim(),
      attachments: drafts.files,
      ...(context ? { context } : {}),
    };
    const started = await start(input);
    if (started) onStarted(started.conversation);
  };

  return (
    <form className="osw-new" onSubmit={(e) => void submit(e)}>
      <label htmlFor={subjectId}>{strings.subjectLabel}</label>
      <input
        id={subjectId}
        className="osw-field"
        value={subject}
        placeholder={strings.subjectPlaceholder}
        onChange={(e) => setSubject(e.target.value)}
        maxLength={500}
        required
        autoFocus
      />
      <label htmlFor={bodyId}>{strings.messageLabel}</label>
      <textarea
        id={bodyId}
        className="osw-field"
        rows={5}
        value={body}
        placeholder={strings.messagePlaceholder}
        onChange={(e) => setBody(e.target.value)}
        required
      />
      <AttachmentDrafts files={drafts.files} onRemove={drafts.remove} />
      {error && (
        <p className="osw-error" role="alert">
          {strings.errorGeneric}
        </p>
      )}
      <div className="osw-new-actions">
        {allowAttachments && (
          <>
            <IconButton label={strings.attach} onClick={() => fileInput.current?.click()}>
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
        <button type="submit" className="osw-button osw-button-primary" disabled={starting || !subject.trim() || !body.trim()}>
          {starting ? strings.starting : strings.start}
        </button>
      </div>
    </form>
  );
}
