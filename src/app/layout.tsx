import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SME Anchor — WhatsApp-First MSME Operations",
  description:
    "Standalone WhatsApp-first sales, planning, inventory, procurement & approval platform for Indian manufacturing MSMEs.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
