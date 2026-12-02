"use client";

import { useState, type Ref } from "react";
import { RiEyeLine, RiEyeOffLine } from "@remixicon/react";
import { InputBase, type InputBaseProps } from "./input";

/**
 * Contraseña con botón de ojo para ver lo escrito (Bloom). Sin mayúscula ni corrección automática del teclado:
 * en el celular cambiaban la contraseña sin que se viera.
 */
export function PasswordInput({ ref, ...props }: Omit<InputBaseProps, "type" | "trailingAddon"> & { ref?: Ref<HTMLInputElement> }) {
  const [visible, setVisible] = useState(false);
  return (
    <InputBase
      size="large"
      {...props}
      ref={ref}
      type={visible ? "text" : "password"}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      trailingAddon={
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
          aria-pressed={visible}
          className="-my-2 -me-3 grid size-12 shrink-0 cursor-pointer place-items-center rounded-xl text-foreground-icon-secondary outline-none hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring"
        >
          {visible ? <RiEyeOffLine className="size-6" aria-hidden /> : <RiEyeLine className="size-6" aria-hidden />}
        </button>
      }
    />
  );
}
