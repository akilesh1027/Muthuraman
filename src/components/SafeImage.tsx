import { useState } from 'react';
import { Box } from 'lucide-react';

interface SafeImageProps {
  src?: string;
  alt: string;
  className?: string;
}

export function SafeImage({ src, alt, className = '' }: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gray-100 text-gray-400 p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Box className="w-8 h-8 mb-2 text-gray-400" strokeWidth={1.5} />
        <span className="text-xs font-medium text-gray-500 line-clamp-2 max-w-[160px]">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
