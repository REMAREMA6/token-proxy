import "./globals.css";

export const metadata = {
  title: "token proxy",
  description: "Use API tokens without ever seeing them.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
