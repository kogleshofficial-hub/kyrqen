import Link from "next/link";

type BrandMarkProps = {
  className?: string;
  showWordmark?: boolean;
};

export function BrandMark({ className = "", showWordmark = true }: BrandMarkProps) {
  return (
    <Link href="/" className={"inline-flex items-center gap-3 " + className} aria-label="KYRQEN home">
      <svg
        aria-hidden="true"
        width="36"
        height="36"
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
      >
        <rect width="40" height="40" rx="9" fill="#0F172A" />
        <path d="M8 7.5H15V18.1L27.6 7.5H36L22.3 19.4L36 32.5H26.6L15 21.8V32.5H8V7.5Z" fill="#FFFFFF" />
        <path d="M23.2 18.6L36 7.5H27.6L18.8 15.1L23.2 18.6Z" fill="#DC2626" />
        <path d="M22.7 22.2L29.7 29H26.4L19.2 22.4L22.7 22.2Z" fill="#DC2626" />
      </svg>
      {showWordmark ? (
        <span className="text-[16px] font-bold tracking-[0.18em] text-[#0F172A]">KYRQEN</span>
      ) : null}
    </Link>
  );
}
