import { notFound, redirect } from 'next/navigation';
import AuthFrame from '../../../features/auth/AuthFrame';
import ConfirmMode from '../../../features/auth/ConfirmMode';
import { destination, registrationMode } from '../../../lib/registration';
import { currentUser } from '../../../server/session';

export const metadata = { title: 'Выбор режима — DealDo', robots: { index: false } };

export default async function RegisterMode({ params }: { params: Promise<{ mode: string }> }) {
  const mode = registrationMode((await params).mode);
  if (!mode) notFound();
  const me = await currentUser();
  if (!me) redirect(`/login?as=${mode}`);
  if (me.user.mode === mode) redirect(destination[mode]);
  return (
    <AuthFrame>
      <ConfirmMode mode={mode} />
    </AuthFrame>
  );
}
