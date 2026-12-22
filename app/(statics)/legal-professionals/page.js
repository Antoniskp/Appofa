import Invitation from '../invitations/Invitation';
import { invitationMetadata } from '../invitations/directory';

export const generateMetadata = invitationMetadata('legal-professionals');

export default function Page() {
  return <Invitation role="legal-professionals" />;
}
