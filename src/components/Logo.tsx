/** The mark: a load gauge, a box filled most of the way with quarter marks on the side. */
export function LogoMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="6" className="fill-accent-line" />
      <path d="M0 12h32v14a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6z" className="fill-accent" />
      {/* Quarter marks down the side, like a measuring gauge. */}
      <path d="M20 7.2h8v1.6h-8z" className="fill-accent" />
      <path d="M20 15.2h8v1.6h-8zM20 23.2h8v1.6h-8z" fill="#fff" />
    </svg>
  );
}

export function Logo({ size = "md" }: { size?: "sm" | "md" }) {
  return (
    <span className="flex items-center gap-2">
      <LogoMark className={size === "sm" ? "h-6 w-6" : "h-7 w-7"} />
      <span className={`font-display font-extrabold tracking-[-0.01em] ${size === "sm" ? "text-xl" : "text-[22px]"}`}>HaulCalc</span>
    </span>
  );
}
