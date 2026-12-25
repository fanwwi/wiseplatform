import "./globals.css";
import Providers from "./providers/Providers";

export const metadata = {
  metadataBase: new URL("https://wise.example.com"),

  title: {
    default: "WISE — Your Gateway to Global Education",
    template: "%s | WISE",
  },

  description:
    "WISE — образовательная платформа для поступления в зарубежные университеты. Планируйте поступление, находите образовательные возможности, управляйте дедлайнами и получайте поддержку менторов на каждом этапе.",

  keywords: [
    "WISE",
    "University Admissions",
    "Study Abroad",
    "Global Education",
    "University Application",
    "Scholarships",
    "College Admissions",
    "International Education",
    "Admissions Platform",
    "Обучение за рубежом",
    "Поступление в зарубежные университеты",
    "Гранты и стипендии",
  ],

  authors: [{ name: "WISE" }],
  creator: "WISE",
  publisher: "WISE",

  applicationName: "WISE",

  category: "Education",

  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-32x32.png", type: "image/png", sizes: "32x32" },
      { url: "/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/assets/logo2.png", type: "image/png", sizes: "432x432" },
    ],
    shortcut: ["/favicon.ico"],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },

  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },

  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: "WISE",
    title: "WISE — Your Gateway to Global Education",
    description:
      "Your journey to global education starts here. Plan applications, discover opportunities, track deadlines and achieve your university goals with WISE.",
  },

  twitter: {
    card: "summary_large_image",
    title: "WISE — Your Gateway to Global Education",
    description:
      "Your journey to global education starts here. Plan applications, discover opportunities and achieve your university goals with WISE.",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/theme-init.js" />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
