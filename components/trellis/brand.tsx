import Link from "next/link";

type TrellisBrandProps = {
  href?: string;
  size?: "sm" | "md";
};

export function TrellisBrand({ href = "/researcher/dashboard", size = "md" }: TrellisBrandProps) {
  const mark = size === "sm" ? "h-[22px] w-[22px] rounded-[6px]" : "h-7 w-7 rounded-lg";
  const text = size === "sm" ? "text-[17px]" : "text-xl";

  const content = (
    <span className="inline-flex items-center gap-2.5">
      <span className={`${mark} bg-trellis-blue`} aria-hidden />
      <span className={`${text} font-semibold tracking-[-0.02em] text-trellis-ink`}>
        Trellis
      </span>
    </span>
  );

  if (!href) {
    return content;
  }

  return (
    <Link href={href} className="no-underline hover:opacity-90">
      {content}
    </Link>
  );
}

export function statusLabel(status: string): string {
  if (status === "open") {
    return "Published";
  }
  if (status === "draft") {
    return "Draft";
  }
  if (status === "closed") {
    return "Closed";
  }
  return status;
}

export function statusTone(status: string): {
  bg: string;
  fg: string;
  dot: string;
} {
  if (status === "open") {
    return {
      bg: "bg-trellis-ok-soft",
      fg: "text-trellis-ok",
      dot: "bg-trellis-ok",
    };
  }
  if (status === "draft") {
    return {
      bg: "bg-trellis-warn-soft",
      fg: "text-trellis-warn",
      dot: "bg-trellis-warn",
    };
  }
  return {
    bg: "bg-[#eef1f5]",
    fg: "text-trellis-muted-2",
    dot: "bg-trellis-muted-2",
  };
}
