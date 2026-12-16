export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="url(#lg)" />
      <rect x="14" y="16" width="10" height="32" rx="4" fill="#fff" opacity=".95" />
      <rect x="27" y="16" width="10" height="22" rx="4" fill="#fff" opacity=".8" />
      <rect x="40" y="16" width="10" height="14" rx="4" fill="#fff" opacity=".65" />
      <defs><linearGradient id="lg" x1="0" y1="0" x2="64" y2="64"><stop stopColor="#3E63DD" /><stop offset="1" stopColor="#8E4EC6" /></linearGradient></defs>
    </svg>
  )
}
