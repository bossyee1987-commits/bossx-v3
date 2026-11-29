import {useState} from 'react';

export const BOSSX_LOGO_URL =
  'https://i.ibb.co/qYBkPDH3/Picsart-25-04-01-16-25-47-054.png';

interface BossXLogoMarkProps {
  className?: string;
  roundedClassName?: string;
}

export function BossXLogoMark({
  className = 'h-9 w-9',
  roundedClassName = 'rounded-xl',
}: BossXLogoMarkProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden border border-[#C9A24D]/40 bg-[#0B0F19] shadow-sm dark:border-[#E2BC5E]/35 ${roundedClassName} ${className}`}
    >
      {!imgError ? (
        <img
          src={BOSSX_LOGO_URL}
          alt="Logo BossX"
          onError={() => setImgError(true)}
          className="h-full w-full object-contain p-0.5"
        />
      ) : (
        <span className="font-display text-xs font-bold tracking-tight text-[#E8C76A]">
          BX
        </span>
      )}
    </div>
  );
}

interface BossXLogoProps {
  collapsed?: boolean;
}

export function BossXLogo({collapsed = false}: BossXLogoProps) {
  return (
    <div className="flex items-center gap-3 min-w-0">
      <BossXLogoMark className="h-9 w-9" />

      {!collapsed && (
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-[#F5F6F8] whitespace-nowrap shrink-0">
          BossX
        </span>
      )}
    </div>
  );
}
