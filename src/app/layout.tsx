import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/shared/auth/auth-context";
import { GlobalAiAssistant } from "@/features/assistant/global-ai-assistant";
import { GlobalVoiceControl } from "@/features/voice/global-voice-control";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Home-Made Food & Grocery Marketplace",
  description: "Discover home-cooked food and grocery products from local Chefs.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col"><AuthProvider>{children}<GlobalAiAssistant /><GlobalVoiceControl /></AuthProvider></body>
    </html>
  );
}
