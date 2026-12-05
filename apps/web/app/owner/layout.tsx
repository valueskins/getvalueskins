import type { Metadata } from 'next';
import '../home.css';
import './owner.css';

/**
 * The owner page (SPEC 12a): private, so never indexed, never in a sitemap and never linked from
 * the app. It wears the home page's look (DESIGN.md sections 2, 4 and 5); the display cut is on the
 * root element already (lib/fonts.ts).
 */
export const metadata: Metadata = {
  title: 'Owner',
  robots: { index: false, follow: false },
};

export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  return <div className="hm min-h-screen">{children}</div>;
}
