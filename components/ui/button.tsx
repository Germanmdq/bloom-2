import * as React from "react";
import { Slot, Slottable } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { IconLoader2 } from "@tabler/icons-react";
import { cn } from "@/lib/utils";

/* Basado en shadcn/ui (MIT). Todos los botones del sitio salen de acá. */
export const buttonVariants = cva(
  "inline-flex select-none items-center justify-center gap-2 rounded-control text-center font-bold leading-tight transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-55 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-brand text-cream hover:bg-brand-hover",
        gold: "bg-gold text-brand hover:brightness-105",
        outline: "border-2 border-brand bg-surface text-brand hover:bg-brand-soft",
        soft: "bg-sunken text-ink hover:bg-line",
        ok: "bg-ok text-white hover:brightness-110",
        danger: "bg-bad text-white hover:brightness-110",
        "danger-soft": "bg-bad-soft text-bad hover:brightness-95",
        ghost: "text-ink hover:bg-sunken",
        link: "text-brand underline underline-offset-4 active:scale-100",
      },
      size: {
        sm: "min-h-11 px-4 py-2 text-base",
        md: "min-h-[52px] px-5 py-3 text-lg",
        lg: "min-h-16 px-6 py-3 text-xl",
        icon: "size-12 p-0",
      },
      block: { true: "w-full", false: "" },
    },
    defaultVariants: { variant: "primary", size: "md", block: false },
  },
);

export interface ButtonProps extends React.ComponentProps<"button">, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export function Button({ className, variant, size, block, asChild, loading, disabled, type, children, ...props }: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size, block }), className);
  if (asChild) {
    return <Slot className={classes} {...props}><Slottable>{children}</Slottable></Slot>;
  }
  return (
    <button type={type ?? "button"} className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading && <IconLoader2 className="animate-spin" size={22} aria-hidden />}
      {children}
    </button>
  );
}
