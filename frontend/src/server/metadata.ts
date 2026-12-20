import type { Metadata } from 'next';

export function publicMetadata(path: string, title: string, description: string): Metadata {
  const site = process.env.PUBLIC_URL ?? 'http://localhost:8000';
  const url = new URL(path, site);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      siteName: path === '/' ? 'deal do' : 'Охват',
      locale: 'ru_RU',
      url,
      title,
      description,
      images: [new URL('/og.png', site)],
    },
  };
}
