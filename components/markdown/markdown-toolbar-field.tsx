"use client";

import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, type ReactNode } from "react";
import { Markdown } from "tiptap-markdown";

type MarkdownToolbarFieldProps = {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  placeholder?: string;
  rows?: number;
  disabled?: boolean;
  className?: string;
  /** Kept for call-site compatibility; TipTap uses min-height from rows. */
  textareaClassName?: string;
};

function ToolbarButton({
  label,
  title,
  onClick,
  disabled,
  active,
}: {
  label: ReactNode;
  title: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-[13px] font-semibold hover:bg-[#e8edf4] disabled:cursor-not-allowed disabled:opacity-50 ${
        active ? "bg-[#e8edf4] text-gitter-blue-hover" : "text-gitter-ink-soft"
      }`}
    >
      {label}
    </button>
  );
}

function normalizeMarkdown(value: string): string {
  return value.replace(/\r\n/g, "\n").trimEnd();
}

function getEditorMarkdown(editor: {
  storage: Record<string, unknown>;
}): string {
  const markdown = editor.storage.markdown as
    | { getMarkdown?: () => string }
    | undefined;
  return normalizeMarkdown(markdown?.getMarkdown?.() ?? "");
}

export function MarkdownToolbarField({
  value,
  onChange,
  ariaLabel,
  placeholder = "Write here…",
  rows = 4,
  disabled = false,
  className,
}: MarkdownToolbarFieldProps) {
  const minHeight = Math.max(rows * 28, 88);

  const editor = useEditor({
    immediatelyRender: false,
    editable: !disabled,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: {
          rel: "noopener noreferrer",
          target: "_blank",
        },
      }),
      Placeholder.configure({
        placeholder,
      }),
      Markdown.configure({
        html: false,
        transformPastedText: true,
        transformCopiedText: true,
      }),
    ],
    editorProps: {
      attributes: {
        "aria-label": ariaLabel,
        class:
          "max-w-none outline-none [&_p]:m-0 [&_p+p]:mt-2.5 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_a]:text-gitter-blue [&_a]:underline [&_strong]:font-semibold [&_em]:italic",
      },
    },
    content: value || "",
    onUpdate: ({ editor: current }) => {
      const markdown = getEditorMarkdown(
        current as unknown as { storage: Record<string, unknown> },
      );
      if (markdown !== normalizeMarkdown(value)) {
        onChange(markdown);
      }
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!disabled);
  }, [editor, disabled]);

  useEffect(() => {
    if (!editor) return;
    const current = getEditorMarkdown(
      editor as unknown as { storage: Record<string, unknown> },
    );
    const incoming = normalizeMarkdown(value);
    if (current === incoming) return;
    editor.commands.setContent(value || "", { emitUpdate: false });
  }, [editor, value]);

  const setLink = () => {
    if (!editor || disabled) return;
    const previous = editor.getAttributes("link").href as string | undefined;
    const next = window.prompt("Link URL", previous || "https://");
    if (next === null) return;
    const trimmed = next.trim();
    if (trimmed === "") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: trimmed }).run();
  };

  return (
    <div className={className}>
      <div className="mb-2 flex flex-wrap items-center gap-0.5 rounded-[10px] border border-[#e2e8f0] bg-[#f8fafc] p-1">
        <ToolbarButton
          label={<span className="font-bold">B</span>}
          title="Bold"
          disabled={disabled || !editor}
          active={editor?.isActive("bold")}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        />
        <ToolbarButton
          label={<span className="italic">I</span>}
          title="Italic"
          disabled={disabled || !editor}
          active={editor?.isActive("italic")}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        />
        <span className="mx-1 h-5 w-px bg-[#d7e3f4]" aria-hidden />
        <ToolbarButton
          label="• List"
          title="Bullet list"
          disabled={disabled || !editor}
          active={editor?.isActive("bulletList")}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        />
        <ToolbarButton
          label="1. List"
          title="Numbered list"
          disabled={disabled || !editor}
          active={editor?.isActive("orderedList")}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        />
        <ToolbarButton
          label="Link"
          title="Insert link"
          disabled={disabled || !editor}
          active={editor?.isActive("link")}
          onClick={setLink}
        />
      </div>

      <div
        className={`rounded-[10px] border border-[#e2e8f0] bg-white px-3 py-2 text-[15px] leading-6 text-gitter-muted-2 focus-within:border-gitter-blue ${
          disabled ? "opacity-80" : ""
        }`}
        style={{ minHeight }}
      >
        <EditorContent editor={editor} />
      </div>
      <p className="mt-1.5 mb-0 text-[12px] text-gitter-muted">
        Formatted text is saved as Markdown for participants.
      </p>
    </div>
  );
}
