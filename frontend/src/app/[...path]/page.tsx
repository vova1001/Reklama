import { notFound } from 'next/navigation';
import PublicNotice from '../../shared/ui/PublicNotice';
import { SOON } from '../../lib/routes';

type Props = { params: Promise<{ path: string[] }> };
async function titleFor({ params }: Props) {
  const path = (await params).path.join('/');
  if (!Object.hasOwn(SOON, path)) notFound();
  return SOON[path];
}
export async function generateMetadata(props: Props) {
  return { title: (await titleFor(props)) + ' — Охват', robots: { index: false } };
}
export default async function PendingPage(props: Props) {
  return <PublicNotice title={await titleFor(props)} />;
}
