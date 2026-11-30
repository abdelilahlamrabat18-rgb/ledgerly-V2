export function LedgerlyLogo({ variant = 'light', width, height, className = '', alt = 'Ledgerly' }: { variant?: 'dark' | 'light'; width?: number | string; height?: number | string; className?: string; alt?: string }) {
  const src = variant === 'dark' ? '/images/ledgerly-logo-dark-bg-1200w.png' : '/images/ledgerly-logo-light-bg-1200w.png';
  const style: React.CSSProperties = { objectFit: 'contain', display: 'block' };
  if (width !== undefined) style.width = typeof width === 'number' ? `${width}px` : width;
  if (height !== undefined) style.height = typeof height === 'number' ? `${height}px` : height;

  return (
    <img
      src={src}
      alt={alt}
      style={style}
      className={`shrink-0 ${className}`}
      loading="eager"
      decoding="async"
    />
  );
}

export default LedgerlyLogo;
