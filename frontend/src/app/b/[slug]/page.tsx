import PublicProfile, { profileMetadata } from '../../../features/listings/PublicProfile';
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props) {
  return profileMetadata('business', (await params).slug);
}
export default async function Page({ params }: Props) {
  return <PublicProfile kind="business" slug={(await params).slug} />;
}
