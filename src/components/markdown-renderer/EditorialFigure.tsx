import React from 'react';

interface EditorialFigureProps {
  src: string;
  alt: string;
  caption?: string;
}

export function EditorialFigure({ src, alt, caption }: EditorialFigureProps) {
  const [failed, setFailed] = React.useState(false);

  if (failed) {
    return null;
  }

  return (
    <figure className="my-4 bg-[#FFFFFF] dark:bg-[#202024] rounded-none overflow-hidden">
      <img
        src={src}
        alt={alt || caption || 'صورة تحريرية للمقال'}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full max-h-[380px] object-cover bg-[#EBEBEA] dark:bg-[#27272C]"
      />
      {(alt || caption) && (
        <figcaption className="px-3 py-2 text-[11px] text-[#52525B] dark:text-[#A1A1AA] leading-relaxed flex flex-wrap items-center justify-between gap-2">
          {alt && (
            <span className="font-semibold text-[#18181B] dark:text-white">
              {alt}
            </span>
          )}
          {caption && caption !== alt && (
            <span className="text-[#52525B] dark:text-[#A1A1AA]">{caption}</span>
          )}
        </figcaption>
      )}
    </figure>
  );
}
