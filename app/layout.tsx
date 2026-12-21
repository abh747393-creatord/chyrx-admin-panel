import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/lib/auth";
import { DataProvider } from "@/lib/store";
import { Shell, ToastHost } from "@/components/ui";

const inter = Inter({ subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Nexora — Admin Panel",
  description: "Admin panel for the Nexora Minecraft server (Purpur 26.3, Java + Bedrock crossplay).",
  icons: { icon: "/logo.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.className}>
      <body>
        <AuthProvider>
          <DataProvider>
            <Shell>{children}</Shell>
            <ToastHost />
          </DataProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
