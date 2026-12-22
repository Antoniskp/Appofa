export default function PlatformTown({ className }) {
  return (
    <svg aria-hidden="true" className={className} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 270" fill="none" stroke="#764530" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <defs>
        <g id="platform-town-cypress">
          <path d="M0 0v-31"/>
          <path fill="#819686" stroke="#486257" d="M0-12C-18-12-6-94 0-98S18-12 0-12Z"/>
          <path stroke="#486257" d="M0-12v-54m0 36-5-9m5-4 4-9"/>
        </g>
        <g id="platform-town-column" fill="#fffaf0">
          <path d="M0 0h16l-2 5H2Zm3 5h10l1 51H2ZM0 56h16v5H0Z"/>
          <path d="M6 9v43m4-43v43" stroke="#d4aa88"/>
        </g>
        <g id="platform-town-house">
          <path fill="#fff9ee" d="M0 0v-62h64V0Z"/>
          <path fill="#cf7552" d="m-4-62 12-15h48l12 15Z"/>
          <path d="M6-62l9-15m4 15 5-15m34 15-9-15m-4 15-5-15m-8 15v-15" stroke="#a75439"/>
          <path fill="#78928b" d="M10-36v-14h8v14Zm18 0v-14h8v14Zm18 0v-14h8v14ZM26 0v-18a6 6 0 0 1 12 0V0Z"/>
          <path d="M9-20h9v12H9Zm37 0h9v12h-9Z" fill="#dfb796"/>
        </g>
        <g id="platform-town-bush" stroke="#486257">
          <path fill="#b0b99a" d="M0 0Q1-24 18-21C22-47 55-40 54-19Q74-23 76 0Z"/>
          <path d="m20-5-4-6m13 4-1-18m9 12 6-10m8 16 6-5"/>
        </g>
      </defs>

      {/* Hills and water */}
      <circle cx="337" cy="106" r="77" fill="#f3c28f" stroke="none"/>
      <path fill="#e7dfce" stroke="none" d="M8 207q10-53 77-75t147 17q74 18 143-14t155 18v53Z"/>
      <path stroke="#c7ac92" d="M14 188q53-80 142-72t121 49m11 10q55-21 100-46t103-14"/>
      <path fill="#cedfdb" stroke="none" d="M282 171h250l-24 58H282Z"/>
      <path stroke="#73928c" d="M379 171h151m-52 10h42m-31 13h34m-25 16h13"/>
      <path d="m469 158 24 1-5 5h-14Z" fill="#a96c4b"/>
      <path d="M481 154v-24l-12 24Zm4-17v17h9Z" fill="#fffaf2"/>
      <path d="M84 81q8-1 13 6 4-9 13-9m-45-14q6-2 10 3 2-6 10-7m364 25q8-2 14 5 4-8 14-9M214 49q6-2 10 3 3-6 9-7"/>

      {/* Neighbourhood */}
      <use href="#platform-town-house" transform="translate(82 187) scale(.74)"/>
      <use href="#platform-town-house" transform="translate(152 192) scale(.94)"/>
      <use href="#platform-town-cypress" transform="translate(67 227) scale(1.09)"/>
      <use href="#platform-town-cypress" transform="translate(48 227) scale(.75)"/>
      <use href="#platform-town-house" transform="translate(83 227) scale(.84)"/>
      <use href="#platform-town-cypress" transform="translate(153 227) scale(1.16)"/>
      <use href="#platform-town-cypress" transform="translate(175 227) scale(.87)"/>
      <use href="#platform-town-cypress" transform="translate(372 227) scale(1.27)"/>
      <use href="#platform-town-cypress" transform="translate(396 227) scale(1.02)"/>
      <use href="#platform-town-house" transform="translate(408 227) scale(.87)"/>
      <use href="#platform-town-bush" x="96" y="227"/>
      <use href="#platform-town-bush" transform="translate(22 227) scale(.75)"/>
      <use href="#platform-town-bush" transform="translate(506 227) scale(-.84 .84)"/>

      {/* Town hall */}
      <path d="M199 145h146v69H199Z" fill="#e5bfa0"/>
      <path d="M258 214v-33a14 14 0 0 1 28 0v33Z" fill="#ac6246"/>
      <path d="M272 168v45m-6-20v6m12-6v6"/>
      <path fill="#fffaee" d="m182 133 90-43 90 43Zm8 0h164v13H190Z"/>
      <path d="m204 128 68-32 68 32Z" fill="#f1dac1"/>
      <circle cx="272" cy="115" r="7" fill="#fffaf0"/>
      <path d="M272 111v4l3 2m-85 22h164"/>
      <use href="#platform-town-column" x="195" y="146"/>
      <use href="#platform-town-column" x="218" y="146"/>
      <use href="#platform-town-column" x="241" y="146"/>
      <use href="#platform-town-column" x="287" y="146"/>
      <use href="#platform-town-column" x="310" y="146"/>
      <use href="#platform-town-column" x="333" y="146"/>
      <path fill="#fffaf0" d="M190 207h164v7h6v6h6v7H178v-7h6v-6h6Z"/>
      <path d="M190 214h164m-170 6h176M11 227h510m-460 8h121m-75 7h52m50-6h38m72-1h131m-72 7h42"/>

      {/* Discussion, votes and places */}
      <path d="M125 58a18 18 0 0 1 18-18h37a18 18 0 0 1 18 18v13a18 18 0 0 1-18 18h-7l-16 13 1-13h-15a18 18 0 0 1-18-18Z" fill="#fffaf0" strokeWidth="2.4"/>
      <path d="M146 65h.1m15.4 0h.1m15.4 0h.1" stroke="#ab5f41" strokeWidth="8"/>
      <path d="M245 42a29 29 0 1 1 39 27l-12 11-2-9a29 29 0 0 1-25-29Z" fill="#b75e3f" strokeWidth="2.4"/>
      <path d="m261 42 9 9 17-19" stroke="#fffaf0" strokeWidth="5"/>
      <path d="M398 112s-24-26-24-44a24 24 0 1 1 48 0c0 18-24 44-24 44Z" fill="#68897f" stroke="#385c54" strokeWidth="2.4"/>
      <circle cx="398" cy="68" r="9" stroke="#385c54" fill="#fffaf0"/>
    </svg>
  );
}
