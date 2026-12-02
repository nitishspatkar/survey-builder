import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";

type MarkdownContentProps = {
  value: string;
  className?: string;
};

const ALLOWED_ELEMENTS = [
  "p",
  "strong",
  "em",
  "ul",
  "ol",
  "li",
  "a",
  "br",
  "blockquote",
  "code",
  "pre",
  "h1",
  "h2",
  "h3",
  "h4",
  "hr",
];

/**
 * Safe Markdown renderer for survey/section copy.
 * Raw HTML in the source is not executed (react-markdown default).
 */
export function MarkdownContent({ value, className }: MarkdownContentProps) {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  return (
    <div className={className}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        allowedElements={ALLOWED_ELEMENTS}
        unwrapDisallowed
        components={{
          a: ({ href, children }) => {
            const safe =
              typeof href === "string" &&
              (href.startsWith("https://") ||
                href.startsWith("http://") ||
                href.startsWith("mailto:"));
            if (!safe) {
              return <span>{children}</span>;
            }
            return (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            );
          },
          p: ({ children }) => <p className="m-0">{children}</p>,
          ul: ({ children }) => (
            <ul className="m-0 list-disc space-y-1 pl-5">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="m-0 list-decimal space-y-1 pl-5">{children}</ol>
          ),
          li: ({ children }) => <li className="leading-[inherit]">{children}</li>,
          strong: ({ children }) => (
            <strong className="font-semibold text-inherit">{children}</strong>
          ),
          em: ({ children }) => <em className="italic">{children}</em>,
          blockquote: ({ children }) => (
            <blockquote className="m-0 border-l-2 border-[#cbd5e1] pl-3 text-inherit opacity-90">
              {children}
            </blockquote>
          ),
          code: ({ children }) => (
            <code className="rounded bg-[#eef2f7] px-1 py-0.5 font-mono text-[0.92em]">
              {children}
            </code>
          ),
          h1: ({ children }) => (
            <h3 className="m-0 text-[1.15em] font-semibold tracking-[-0.02em]">{children}</h3>
          ),
          h2: ({ children }) => (
            <h3 className="m-0 text-[1.1em] font-semibold tracking-[-0.02em]">{children}</h3>
          ),
          h3: ({ children }) => (
            <h3 className="m-0 text-[1.05em] font-semibold tracking-[-0.02em]">{children}</h3>
          ),
          h4: ({ children }) => (
            <h4 className="m-0 text-[1em] font-semibold">{children}</h4>
          ),
          hr: () => <hr className="my-3 border-0 border-t border-[#d7e3f4]" />,
        }}
      >
        {value}
      </ReactMarkdown>
    </div>
  );
}
