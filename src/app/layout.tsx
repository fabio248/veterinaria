import type { Metadata } from "next";
import "./globals.scss";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "Veterinaria",
  description: "Veterinary clinic management system",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
