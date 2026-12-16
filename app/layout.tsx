import type { Metadata, Viewport } from "next";
import { DeviceStage } from "@/components/nav/DeviceStage";
import { OutthereProvider } from "@/components/providers/OutthereProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "OUTTHERE",
  description: "Whatever you're looking for, find it through real people.",
};
export const viewport: Viewport = { viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <OutthereProvider>
          <DeviceStage>{children}</DeviceStage>
        </OutthereProvider>
      </body>
    </html>
  );
}
