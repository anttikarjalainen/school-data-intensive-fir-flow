import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Fonts are bundled with the app (app/fonts/, SIL Open Font License), so the
// Docker build works without access to Google Fonts.
const plex = localFont({ src: "./fonts/IBMPlexSans-latin.woff2", variable: "--font-plex", weight: "100 700" });
const jetbrains = localFont({ src: "./fonts/JetBrainsMono-latin.woff2", variable: "--font-jetbrains", weight: "100 800" });

export const metadata: Metadata = {
  title: "FIR Flow",
  description: "Air traffic management for the Finland FIR (EFIN)",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${plex.variable} ${jetbrains.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
