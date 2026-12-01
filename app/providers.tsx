
"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactNode, useState } from "react";
import { MotionConfig } from "framer-motion";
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
            <MotionConfig reducedMotion="user">
                <PWAProvider>
                    {children}
                    <InstallPrompt />
                </PWAProvider>
            </MotionConfig>
            <Toaster position="top-center" toastOptions={{ className: "!rounded-control !border-line !bg-surface !text-base !text-ink !font-sans", descriptionClassName: "!text-ink-soft" }} />
        </QueryClientProvider>
    );
}
