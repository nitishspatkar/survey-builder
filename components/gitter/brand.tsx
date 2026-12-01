import Link from "next/link";

type GitterBrandProps = {
  href?: string;
  size?: "sm" | "md";
};

export function GitterBrand({ href = "/researcher/dashboard", size = "md" }: GitterBrandProps) {
  const mark = size === "sm" ? "h-[22px] w-[22px] rounded-[6px]" : "h-7 w-7 rounded-lg";
  const text = size === "sm" ? "text-[17px]" : "text-xl";

  const content = (
    <span className="inline-flex items-center gap-2.5">
      {/* Same lattice mark as favicon (public/gitter-mark.svg / app/icon.svg). */}
      <img
        src="/gitter-mark.svg"
        alt=""
        aria-hidden
        className={`${mark} object-contain`}
      />
      <span className={`${text} font-semibold tracking-[-0.02em] text-gitter-ink`}>
        Gitter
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
  if (status === "pilot") {
    return "Pilot";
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
      bg: "bg-gitter-ok-soft",
      fg: "text-gitter-ok",
      dot: "bg-gitter-ok",
    };
  }
  if (status === "pilot") {
    return {
      bg: "bg-gitter-blue-soft",
      fg: "text-gitter-blue-hover",
      dot: "bg-gitter-blue",
    };
  }
  if (status === "draft") {
    return {
      bg: "bg-gitter-warn-soft",
      fg: "text-gitter-warn",
      dot: "bg-gitter-warn",
    };
  }
  return {
    bg: "bg-[#eef1f5]",
    fg: "text-gitter-muted-2",
    dot: "bg-gitter-muted-2",
  };
}
