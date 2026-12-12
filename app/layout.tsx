import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OUTTHERE",
  description: "Whatever you're looking for, find it through real people.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
