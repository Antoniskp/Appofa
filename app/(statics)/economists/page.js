import Invitation from '../invitations/Invitation';
import { invitationMetadata } from '../invitations/directory';

export const generateMetadata = invitationMetadata('economists');

export default function Page() {
  return <Invitation role="economists" />;
}
