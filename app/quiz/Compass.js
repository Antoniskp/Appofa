export default function Compass({ size }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 200 200" fill="none">
      <circle cx="100" cy="100" r="95" stroke="#548484" />
      <circle cx="100" cy="100" r="78" fill="#184e50" stroke="#84beb5" strokeWidth="5" strokeDasharray="2 7.8" />
      <path d="M100 1v29m0 140v29M1 100h29m140 0h29" stroke="#fff4dd" strokeWidth="3" />
      <path d="M100 43l9 48 48 9-48 9-9 48-9-48-48-9 48-9z" fill="#548484" />
      <path d="M46 164l38-78 32 28z" fill="#ffefdb" />
      <path d="M154 36l-38 78-32-28z" fill="#ffb871" />
      <circle cx="100" cy="100" r="10" fill="#103e40" stroke="#fff4dd" strokeWidth="4" />
    </svg>
  );
}
