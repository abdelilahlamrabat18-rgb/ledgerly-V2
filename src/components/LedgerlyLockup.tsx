export function LedgerlyLockup({ size = 32, className = '', alt = 'Ledgerly', variant = 'auto' }: { size?: number; className?: string; alt?: string; variant?: 'auto' | 'light' | 'dark' }) {
  const isDark = variant === 'dark' || (variant === 'auto' && typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));
  const src = isDark ? '/images/ledgerly-logo-dark-bg-2400w.png' : '/images/ledgerly-logo-light-bg-2400w.png';
  const clearSpace = Math.round(size * 0.12);

  return (
    <span
      className={`ledgerly-lockup shrink-0 ${className}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: clearSpace,
        ...(isDark ? { color: '#FBF6EF' } : { color: '#1A1714' }),
      }}
    >
      <img
        src={src}
        alt={alt}
        style={{
          width: size,
          height: 'auto',
          objectFit: 'contain',
          display: 'block',
        }}
        loading="eager"
        decoding="async"
      />
    </span>
  );
}

export default LedgerlyLockup;
