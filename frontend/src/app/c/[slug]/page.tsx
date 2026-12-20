import PublicProfile, { profileMetadata } from '../../../features/listings/PublicProfile';
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props) {
  return profileMetadata('creator', (await params).slug);
}
export default async function Page({ params }: Props) {
  return <PublicProfile kind="creator" slug={(await params).slug} />;
}
