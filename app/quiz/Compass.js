export default function Compass({ size }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 200 200" fill="none">
      <circle cx="100" cy="100" r="95" stroke="#955438" />
      <circle cx="100" cy="100" r="78" fill="#49352C" stroke="#C3B5A8" strokeWidth="5" strokeDasharray="2 7.8" />
      <path d="M100 1v29m0 140v29M1 100h29m140 0h29" stroke="#F7F5F0" strokeWidth="3" />
      <path d="M100 43l9 48 48 9-48 9-9 48-9-48-48-9 48-9z" fill="#955438" />
      <path d="M46 164l38-78 32 28z" fill="#EAE4DA" />
      <path d="M154 36l-38 78-32-28z" fill="#A77A63" />
      <circle cx="100" cy="100" r="10" fill="#252627" stroke="#F7F5F0" strokeWidth="4" />
    </svg>
  );
}
