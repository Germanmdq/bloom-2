"use client";

import dynamic from "next/dynamic";

const MenuPage = dynamic(() => import("./menu/page"), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen flex items-center justify-center bg-page">
      <div className="w-10 h-10 border-4 border-line border-t-brand rounded-full animate-spin" />
    </div>
  ),
});

export default function HomePage() {
  return <MenuPage />;
}
