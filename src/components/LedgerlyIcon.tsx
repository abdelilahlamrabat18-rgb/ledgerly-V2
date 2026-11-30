export function LedgerlyIcon({ size = 32, className = '', alt = 'Ledgerly', ...rest }: { size?: number; className?: string; alt?: string } & React.ImgHTMLAttributes<HTMLImageElement>) {
  return (
    <img
      src="/icons/ledgerly-icon-192.png"
      alt={alt}
      width={size}
      height={size}
      style={{ width: size, height: size, objectFit: 'contain', display: 'block' }}
      className={`shrink-0 ${className}`}
      loading="eager"
      decoding="async"
      {...rest}
    />
  );
}

export default LedgerlyIcon;
