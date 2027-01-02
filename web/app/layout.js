import "./globals.css";

export const metadata = { title: "NEXUS Research Engine" };

export default function RootLayout({ children }) {
  return (
    <html lang="en"suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
