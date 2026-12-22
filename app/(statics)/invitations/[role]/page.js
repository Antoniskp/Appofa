import { notFound } from 'next/navigation';
import { invitationRoles } from '@/lib/invitationRoutes';
import Invitation from '../Invitation';
import { invitationMetadata } from '../directory';

async function getRole(params) {
  const { role } = await params;
  if (!invitationRoles.includes(role)) notFound();
  return role;
}

export async function generateMetadata({ params }) {
  return invitationMetadata(await getRole(params))();
}

export default async function InvitationPage({ params }) {
  const role = await getRole(params);
  return <Invitation key={role} role={role} />;
}
