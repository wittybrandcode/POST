import React from 'react';
import type { ActiveSessionJob } from '../../utils/sessionJob';

/**
 * Tracks elapsed seconds for the active background job and keeps the
 * browser document title in sync with job progress / unread completions.
 */
export function useJobElapsedAndTitle(
  activeJob: ActiveSessionJob | null,
  unreadCompletedCount: number,
): number {
  const [elapsedSeconds, setElapsedSeconds] = React.useState(0);

  React.useEffect(() => {
    if (!activeJob) {
      setElapsedSeconds(0);
      return;
    }
    const updateElapsed = () => {
      setElapsedSeconds(
        Math.max(0, Math.floor((Date.now() - activeJob.startedAt) / 1000)),
      );
    };
    updateElapsed();
    const timer = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(timer);
  }, [activeJob]);

  React.useEffect(() => {
    if (activeJob) {
      document.title = `جارٍ التحليل: ${activeJob.sessionTitle} — POST`;
    } else if (unreadCompletedCount > 0) {
      document.title = 'اكتمل التحليل — POST';
    } else {
      document.title = 'POST — غرفة التحرير الصحفي';
    }
  }, [activeJob, unreadCompletedCount]);

  return elapsedSeconds;
}
