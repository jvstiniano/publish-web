interface MonogramProps {
  size?: number;
}

/** Isometric MP monogram inspired by the institutional Conecta artwork. */
export function Monogram({ size = 28 }: MonogramProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M5 10L17 4L29 10L17 16L5 10Z" fill="var(--mp-primary)" />
      <path d="M5 10L17 16V30L5 24V10Z" fill="var(--mp-info)" />
      <path d="M29 10L17 16V30L29 24V10Z" fill="var(--mp-accent)" />
      <path
        d="M9.5 21V13.5L13.5 17.5L17 13.5V21"
        stroke="var(--mp-paper)"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M21 22V14H24.5C25.88 14 27 14.9 27 16.2C27 17.5 25.88 18.4 24.5 18.4H21"
        stroke="var(--mp-paper)"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
