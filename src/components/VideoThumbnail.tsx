import { useEffect, useState } from 'react';
import { Film } from 'lucide-react';

interface VideoThumbnailProps {
  src: string;
  alt: string;
  className?: string;
}

export function VideoThumbnail({ src, alt, className = '' }: VideoThumbnailProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#181B20] text-[#9CA3AF] select-none ${className}`}
      >
        <Film className="w-7 h-7 opacity-70" />
        <span className="mt-2 px-4 text-xs text-center line-clamp-1 opacity-80">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
