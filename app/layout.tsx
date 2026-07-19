import type { Metadata } from "next";
import "./globals.css";
import "./controls.css";
import "./deals.css";

export const metadata: Metadata = {
  title: "Flippy — najnowsze iPhone’y z OLX",
  description: "Najnowsze ogłoszenia iPhone z OLX w jednym miejscu.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pl"
      className="h-full antialiased"
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
