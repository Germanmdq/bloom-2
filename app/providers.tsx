
"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactNode, useState } from "react";
import { Toaster } from "sonner";
import PWAProvider from "@/components/PWA/PWAProvider";
import InstallPrompt from "@/components/PWA/InstallPrompt";

export default function Providers({ children }: { children: ReactNode }) {
    const [queryClient] = useState(() => new QueryClient({
        defaultOptions: {
            queries: {
                staleTime: 60 * 1000, // 1 minute
            },
        },
    }));

    return (
        <QueryClientProvider client={queryClient}>
            <PWAProvider>
                {children}
                <InstallPrompt />
            </PWAProvider>
            {/* En el celular va debajo del encabezado: si no, tapa el carrito y no se puede tocar por 4 s. */}
            <Toaster
                position="top-right"
                richColors
                toastOptions={{ className: "!rounded-xl !border-border-table !font-sans !text-base !shadow-dropdown" }}
                mobileOffset={{ top: "calc(env(safe-area-inset-top, 0px) + 76px)" }} />
        </QueryClientProvider>
    );
}
