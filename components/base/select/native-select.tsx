import type { SelectHTMLAttributes } from "react";
import { RiArrowDownSLine } from "@remixicon/react";
import { cx } from "@/utils/cx";

/** Campo de BoardUI con el selector propio del teléfono, más cómodo para listas largas (Bloom). */
/** `className` va en el contenedor (ancho, márgenes); `selectClassName`, en el campo (por ejemplo, lugar para un ícono). */
export function NativeSelect({ className, selectClassName, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { selectClassName?: string }) {
  return (
    <span className={cx("relative inline-flex w-full items-center", className)}>
      <select
        {...props}
        className={cx("min-h-12 w-full cursor-pointer appearance-none rounded-xl border-0 bg-background-tertiary-default py-2 ps-3 pe-10 text-base text-text-primary outline-none ring-2 ring-inset ring-transparent transition-[box-shadow] hover:ring-border-button-hover focus:ring-border-button-active disabled:cursor-not-allowed disabled:bg-input-disabled-background disabled:text-input-disabled-text", selectClassName)}
      >
        {children}
      </select>
      <RiArrowDownSLine className="pointer-events-none absolute end-3 size-5 text-foreground-icon-secondary" aria-hidden />
    </span>
  );
}
