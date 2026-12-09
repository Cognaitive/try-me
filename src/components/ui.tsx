import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function GradientText({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("gradient-text", className)}>{children}</span>;
}

export function Wordmark({ className, markOnly }: { className?: string; markOnly?: boolean }) {
  return (
    <span className={cn("inline-flex items-center", className)}>
      <Image
        src={markOnly ? "/brand/mark-dark-nav.png" : "/brand/logo-dark-nav.png"}
        alt="cogn·ai·tive"
        width={markOnly ? 36 : 168}
        height={markOnly ? 54 : 66}
        className={cn("w-auto", markOnly ? "h-9" : "h-8 sm:h-9")}
        priority
      />
    </span>
  );
}

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium tracking-wide text-white/70",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function GlassCard({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("glass neon-border rounded-2xl", className)}>{children}</div>;
}

export function Section({
  children,
  className,
  id,
  width = "wide",
}: {
  children: ReactNode;
  className?: string;
  id?: string;
  width?: "wide" | "narrow";
}) {
  return (
    <section
      id={id}
      className={cn(
        "mx-auto px-5 sm:px-6",
        width === "wide" ? "max-w-6xl" : "max-w-4xl",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  subtitle,
  center,
}: {
  eyebrow?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  center?: boolean;
}) {
  return (
    <div className={cn("max-w-2xl", center && "mx-auto text-center")}>
      {eyebrow && <Badge className="mb-4">{eyebrow}</Badge>}
      <h2 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl md:text-5xl">{title}</h2>
      {subtitle && <p className="mt-4 text-base text-white/60 sm:text-lg">{subtitle}</p>}
    </div>
  );
}

type ButtonProps = {
  children: ReactNode;
  href?: string;
  variant?: "primary" | "ghost";
  className?: string;
  external?: boolean;
} & React.ButtonHTMLAttributes<HTMLButtonElement>;

export function NeonButton({ children, href, variant = "primary", className, external, ...rest }: ButtonProps) {
  const styles = cn(
    "group inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-medium transition-all duration-300",
    variant === "primary"
      ? "bg-gradient-to-r from-magenta to-cyan text-white hover:shadow-[0_0_35px_-4px_rgba(36,79,208,0.85)] hover:brightness-110"
      : "border border-white/15 bg-white/5 text-white/80 hover:border-white/40 hover:text-white",
    className,
  );
  if (href) {
    return external ? (
      <a href={href} target="_blank" rel="noreferrer" className={styles}>
        {children}
      </a>
    ) : (
      <Link href={href} className={styles}>
        {children}
      </Link>
    );
  }
  return (
    <button className={styles} {...rest}>
      {children}
    </button>
  );
}
