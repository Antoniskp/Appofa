import Invitation from '../invitations/Invitation';
import { invitationMetadata } from '../invitations/directory';

export const generateMetadata = invitationMetadata('technologists');

export default function Page() {
  return <Invitation role="technologists" />;
}
