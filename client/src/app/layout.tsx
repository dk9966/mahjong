import type { Metadata } from "next";
import { AuthProvider } from "@/lib/auth";
import { SocketProvider } from "@/context/SocketContext";
import { I18nProvider } from "@/components/I18nProvider";
import "@/app/globals.css";

export const metadata: Metadata = {
  title: "Mahjong",
  description: "Play Taiwanese Mahjong online",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <I18nProvider>
          <AuthProvider>
            <SocketProvider>{children}</SocketProvider>
          </AuthProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
