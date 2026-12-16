import { fetchPublicMetadata } from '@/lib/route-metadata';
import UserAvatar from '@/components/user/UserAvatar';

export const repository = 'https://github.com/Antoniskp/Appofa';

function githubUser(username, id) {
  return { username, avatar: `https://avatars.githubusercontent.com/u/${id}?v=4`, avatarColor: '#80462F' };
}

// Verified public accounts, also shown if GitHub is slow or rate-limited.
export const creator = githubUser('Antoniskp', 8067719);
const knownContributors = [creator, githubUser('MakisMpak', 265327277)];

export function ContributorList({ users = knownContributors }) {
  return (
    <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
      {users.map(user => (
        <li key={user.username} className="min-w-0">
          <a href={`https://github.com/${user.username}`} className="inline-flex min-h-11 items-center gap-2 break-all text-sm font-semibold hover:underline">
            <UserAvatar user={user} size="h-8 w-8" />
            @{user.username}
          </a>
        </li>
      ))}
    </ul>
  );
}

export async function Contributors() {
  const data = await fetchPublicMetadata('https://api.github.com/repos/Antoniskp/Appofa/contributors?per_page=100', {
    next: { revalidate: 86400 },
    signal: AbortSignal.timeout(2500),
  });
  const users = (Array.isArray(data) ? data : [])
    .filter(user => user?.type === 'User' && typeof user.login === 'string' && user.login && Number.isInteger(user.id))
    .slice(0, 6)
    .map(user => githubUser(user.login, user.id));

  return <ContributorList users={users.length ? users : knownContributors} />;
}
