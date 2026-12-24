import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 rounded-md font-sans text-sm transition-colors duration-[var(--motion-quick)] disabled:opacity-40",
  {
    variants: {
      variant: {
        paper: "bg-paper text-ink hover:bg-paper-2",
        ink: "border border-bone/20 bg-ink-3 text-bone hover:bg-ink-2",
        outline: "border border-bone/25 bg-transparent text-bone hover:bg-ink-3",
        ghost: "text-muted hover:bg-ink-3 hover:text-bone",
        field: "bg-field text-bone hover:opacity-90",
      },
      size: {
        sm: "h-9 px-3",
        md: "h-11 px-4",
      },
    },
    defaultVariants: { variant: "ink", size: "sm" },
  },
);

export function Button({
  className,
  variant,
  size,
  type = "button",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>) {
  return <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
