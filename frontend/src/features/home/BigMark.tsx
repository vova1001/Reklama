// Крупный знак финала: при появлении круги мягко сближаются, пересечение проявляется.
export default function BigMark() {
  return (
    <>
      <svg width="400" height="236" viewBox="2 11 44 26" aria-hidden="true">
        <path
          className="lens"
          d="M24 13.765A12.4 12.4 0 0 1 24 34.235A12.4 12.4 0 0 1 24 13.765Z"
          fill="var(--color-emerald)"
        />
        <circle
          className="c-l"
          cx="17"
          cy="24"
          r="12.4"
          fill="none"
          stroke="currentColor"
          strokeWidth=".55"
        />
        <circle
          className="c-r"
          cx="31"
          cy="24"
          r="12.4"
          fill="none"
          stroke="currentColor"
          strokeWidth=".55"
        />
      </svg>
    </>
  );
}
