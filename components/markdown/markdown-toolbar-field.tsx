"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  insertMarkdownLink,
  prefixMarkdownLines,
  wrapMarkdownSelection,
} from "@/lib/survey/markdown";
import { MarkdownContent } from "./markdown-content";

type MarkdownToolbarFieldProps = {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  placeholder?: string;
  rows?: number;
  disabled?: boolean;
  className?: string;
  textareaClassName?: string;
};

function ToolbarButton({
  label,
  title,
  onClick,
  disabled,
}: {
  label: ReactNode;
  title: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onMouseDown={(event) => {
        // Keep textarea focus / selection for the following click handler.
        event.preventDefault();
      }}
      onClick={onClick}
      className="inline-flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-[13px] font-semibold text-gitter-ink-soft hover:bg-[#e8edf4] disabled:cursor-not-allowed disabled:opacity-50"
    >
      {label}
    </button>
  );
}

export function MarkdownToolbarField({
  value,
  onChange,
  ariaLabel,
  placeholder,
  rows = 4,
  disabled = false,
  className,
  textareaClassName,
}: MarkdownToolbarFieldProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);
  const previewId = useId();
  const pendingSelection = useRef<{ start: number; end: number } | null>(null);

  useEffect(() => {
    const pending = pendingSelection.current;
    const el = textareaRef.current;
    if (!pending || !el) return;
    el.focus();
    el.setSelectionRange(pending.start, pending.end);
    pendingSelection.current = null;
  }, [value]);

  const applyEdit = (edit: { value: string; selection: { start: number; end: number } }) => {
    pendingSelection.current = edit.selection;
    onChange(edit.value);
  };

  const withSelection = (
    mutate: (
      value: string,
      selection: { start: number; end: number },
    ) => { value: string; selection: { start: number; end: number } },
  ) => {
    const el = textareaRef.current;
    if (!el || disabled) return;
    applyEdit(
      mutate(value, {
        start: el.selectionStart,
        end: el.selectionEnd,
      }),
    );
  };

  return (
    <div className={className}>
      <div className="mb-2 flex flex-wrap items-center gap-0.5 rounded-[10px] border border-[#e2e8f0] bg-[#f8fafc] p-1">
        <ToolbarButton
          label={<span className="font-bold">B</span>}
          title="Bold"
          disabled={disabled || preview}
          onClick={() =>
            withSelection((text, selection) =>
              wrapMarkdownSelection(text, selection, "**", "**", "bold text"),
            )
          }
        />
        <ToolbarButton
          label={<span className="italic">I</span>}
          title="Italic"
          disabled={disabled || preview}
          onClick={() =>
            withSelection((text, selection) =>
              wrapMarkdownSelection(text, selection, "*", "*", "italic text"),
            )
          }
        />
        <span className="mx-1 h-5 w-px bg-[#d7e3f4]" aria-hidden />
        <ToolbarButton
          label="• List"
          title="Bullet list"
          disabled={disabled || preview}
          onClick={() =>
            withSelection((text, selection) =>
              prefixMarkdownLines(text, selection, "- "),
            )
          }
        />
        <ToolbarButton
          label="1. List"
          title="Numbered list"
          disabled={disabled || preview}
          onClick={() =>
            withSelection((text, selection) =>
              prefixMarkdownLines(text, selection, "1. "),
            )
          }
        />
        <ToolbarButton
          label="Link"
          title="Insert link"
          disabled={disabled || preview}
          onClick={() =>
            withSelection((text, selection) => insertMarkdownLink(text, selection))
          }
        />
        <span className="mx-1 h-5 w-px bg-[#d7e3f4]" aria-hidden />
        <ToolbarButton
          label={preview ? "Edit" : "Preview"}
          title={preview ? "Back to editing" : "Preview formatted text"}
          disabled={disabled}
          onClick={() => setPreview((prev) => !prev)}
        />
      </div>

      {preview ? (
        <div
          id={previewId}
          className="min-h-[5.5rem] rounded-[10px] border border-[#e2e8f0] bg-white px-3 py-2 text-[15px] leading-6 text-gitter-muted-2 [&_:where(p+p,p+ul,p+ol,ul+p,ol+p)]:mt-3"
          aria-label={`${ariaLabel} preview`}
        >
          {value.trim() ? (
            <MarkdownContent value={value} />
          ) : (
            <span className="text-gitter-muted">Nothing to preview yet.</span>
          )}
        </div>
      ) : (
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          rows={rows}
          aria-label={ariaLabel}
          placeholder={placeholder}
          disabled={disabled}
          className={
            textareaClassName ??
            "w-full resize-y rounded-[10px] border border-[#e2e8f0] bg-white px-3 py-2 text-[15px] leading-6 text-gitter-muted-2 outline-none focus:border-gitter-blue disabled:bg-transparent disabled:opacity-80"
          }
        />
      )}
      <p className="mt-1.5 mb-0 text-[12px] text-gitter-muted">
        Markdown supported: **bold**, *italic*, lists, and links.
      </p>
    </div>
  );
}
