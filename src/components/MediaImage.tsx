import React, { useState } from 'react';
import { Film } from 'lucide-react';

interface MediaImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}

export const MediaImage: React.FC<MediaImageProps> = ({
  src,
  alt,
  className = '',
  fallbackTitle,
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#17171B] via-[#111114] to-[#0C0C0E] text-[#6F6C65] ${className}`}
      >
        <Film className="w-6 h-6 mb-1.5 opacity-60" strokeWidth={1.5} />
        {fallbackTitle && (
          <span className="text-xs px-3 text-center truncate max-w-full text-[#A19E96]">
            {fallbackTitle}
          </span>
        )}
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
};
