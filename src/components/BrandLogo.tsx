interface BrandLogoProps {
  variant?: 'lockup' | 'circle';
  className?: string;
}

export function BrandLogo({ variant = 'lockup', className = '' }: BrandLogoProps) {
  if (variant === 'circle') {
    return (
      <img
        src="/logo.svg"
        alt="Printoo.3D_27 logo"
        className={`rounded-full object-contain select-none ${className}`}
      />
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 360 122"
      role="img"
      aria-label="Printoo.3D_27"
      className={`select-none ${className}`}
    >
      {/* Horizontal gantry rail */}
      <line x1="83" y1="36" x2="344" y2="36" stroke="#0F0F0F" strokeWidth="4.4" strokeLinecap="round" />

      {/* Top red filament inlet ribbon */}
      <path
        d="M259 24 L259 17 C259 11, 286 15, 312 10 C320 8, 324 5, 326 2"
        fill="none"
        stroke="#DC1D1D"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M300 11.8 C310 10, 315 7, 318 2.5"
        fill="none"
        stroke="#DC1D1D"
        strokeWidth="2.3"
        strokeLinecap="round"
      />

      {/* Extruder carriage & rollers */}
      <circle cx="246" cy="36" r="4.5" fill="#0F0F0F" />
      <circle cx="272" cy="36" r="4.5" fill="#0F0F0F" />
      <rect x="246" y="24" width="26" height="24" rx="4.5" fill="#0F0F0F" />
      <path d="M253 48 L265 48 L261 54 L257 54 Z" fill="#0F0F0F" />

      {/* Extruded red filament squiggle */}
      <path
        d="M259 54 C259 56.5, 242 56, 242 58.8 C242 61.5, 279 58.5, 279 62 C279 64.2, 271 64.8, 271 66.5"
        fill="none"
        stroke="#DC1D1D"
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      {/* printoo. */}
      <g fill="none" stroke="#0F0F0F" strokeWidth="5.2" strokeLinecap="butt" strokeLinejoin="round">
        <line x1="14" y1="53" x2="14" y2="114" />
        <ellipse cx="28.5" cy="74" rx="14.5" ry="18.5" />
        <line x1="51" y1="53" x2="51" y2="95" />
        <path d="M51 67 C51 58, 57 55.6, 65 55.6" />
        <line x1="73" y1="53" x2="73" y2="95" />
        <line x1="86" y1="53" x2="86" y2="95" />
        <path d="M86 68 C86 55.6, 110 55.6, 110 68 L110 95" />
        <line x1="125" y1="44" x2="125" y2="95" />
        <line x1="117" y1="56" x2="134" y2="56" strokeWidth="4.6" />
        <ellipse cx="151" cy="74" rx="14.5" ry="18.5" />
        <ellipse cx="187" cy="74" rx="14.5" ry="18.5" />
      </g>
      <circle cx="73" cy="36" r="3.6" fill="#0F0F0F" />
      <circle cx="212" cy="91.5" r="3.5" fill="#0F0F0F" />

      {/* Bold red 3D */}
      <g fill="none" stroke="#DC1D1D" strokeWidth="6.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M225 68 C229 63.5, 246 63.5, 246 70.5 C246 76, 239 78.2, 233 78.2 C241 78.2, 247 80.8, 247 86.5 C247 93.8, 229 94.5, 224 89.5" />
        <path d="M260 65 L272 65 C283 65, 288 70.5, 288 78.8 C288 87.2, 283 92.8, 272 92.8 L260 92.8 Z" />
      </g>

      {/* _27 */}
      <g fill="none" stroke="#0F0F0F" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        <line x1="297" y1="95" x2="311" y2="95" strokeLinecap="butt" />
        <path d="M315 78 C315 72.5, 327 72.5, 327 78 C327 83, 319 88, 315 94 L328 94" />
        <path d="M333 74.5 L346 74.5 L336.5 94" />
      </g>
    </svg>
  );
}
