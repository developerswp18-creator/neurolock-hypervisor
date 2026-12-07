import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "NeuroLock · Autonomous Neural Immune System",
  description: "Zero-trust AI hypervisor: detect sleeper weights, contain them, self-heal the model.",
};

export const viewport: Viewport = { themeColor: "#050507", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-obsidian font-swiss text-platinum antialiased">{children}</body>
    </html>
  );
}
