import { PostLogo } from '../PostLogo';

interface ThreadEmptyStateProps {
  isEntryIdle: boolean;
}

export function ThreadEmptyState({ isEntryIdle }: ThreadEmptyStateProps) {
  return (
    <div
      data-testid="empty-entry-hero"
      className={
        isEntryIdle
          ? 'w-full px-4 sm:px-6 pb-6 flex items-center justify-center'
          : 'flex-1 min-h-0 overflow-y-auto studio-stage-grid px-4 sm:px-6 py-8 flex items-center justify-center'
      }
    >
      <div className="w-full max-w-xl mx-auto text-center flex flex-col items-center">
        <PostLogo size="lg" testId="entry-post-logo" className="mb-6" />
        <h1 className="sr-only">POST</h1>
        <p className="text-base sm:text-lg font-medium text-[#52525B] dark:text-[#A1A1AA] leading-relaxed text-balance">
          اسأل{' '}
          <span
            dir="ltr"
            className="font-bold text-[#18181B] dark:text-white"
          >
            POST
          </span>
          ، وحوّل فكرتك إلى مقال جاهز للنشر
        </p>
      </div>
    </div>
  );
}
