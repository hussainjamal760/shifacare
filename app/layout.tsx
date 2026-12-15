import type { Metadata, Viewport } from "next";
import { Readex_Pro, Reem_Kufi } from "next/font/google";
import "./globals.css";

const display = Reem_Kufi({ subsets: ["latin"], variable: "--font-display", display: "swap" });
const text = Readex_Pro({ subsets: ["latin"], variable: "--font-text", display: "swap" });

export const metadata: Metadata = {
  title: "ShifaCare Family Clinic",
  description: "Book, move or cancel a clinic visit in your own words. Nothing changes until you confirm.",
};
export const viewport: Viewport = { themeColor: "#F5B82E", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable}`}>
      <body>{children}</body>
    </html>
  );
}
