import { cache } from 'react';
import { headers, cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { fetchMe, SESSION_COOKIE } from '../lib/auth';
import { adminGet, can, type AdminMe } from '../lib/admin';

export const visitorRequest = cache(
  async () => new Request('http://localhost/', { headers: await headers() }),
);

export const currentUser = cache(async () => {
  if (!(await cookies()).has(SESSION_COOKIE)) return null;
  return fetchMe(await visitorRequest());
});

export async function requireUser() {
  const me = await currentUser();
  if (!me) redirect('/login');
  return me;
}

const staffSession = cache(async () => {
  const me = await requireUser();
  if (!me.user.staffRole) notFound();
  const request = await visitorRequest();
  const result = await adminGet<AdminMe>(request, '/api/admin/me');
  if (!result.ok) {
    if (result.status === 503) throw new Error('Сервис администрирования недоступен');
    notFound();
  }
  return { me, adm: result.data, request };
});

export async function requireStaff(permission: string | null) {
  const session = await staffSession();
  const { twoFactor } = session.adm;
  if (permission !== null) {
    if (!twoFactor.enabled || !twoFactor.verified) redirect('/admin/2fa');
    if (!can(session.adm, permission)) notFound();
  }
  return session;
}
