import type { ButtonHTMLAttributes } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" };

const base =
  "inline-flex min-h-11 items-center justify-center rounded-md px-4 font-medium focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-60";
const variants = {
  primary: "bg-primary text-on-primary shadow-[var(--glow-primary)] hover:bg-primary-deep",
  secondary: "border border-line bg-surface text-fg hover:bg-surface-muted",
};

export function Button({ variant = "primary", className = "", type = "button", ...rest }: Props) {
  return <button type={type} className={`${base} ${variants[variant]} ${className}`} {...rest} />;
}
