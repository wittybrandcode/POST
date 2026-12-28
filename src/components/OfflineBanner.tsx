import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      dir="rtl"
      role="status"
      data-testid="offline-banner"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 px-3 py-2 bg-[#B45309] text-white text-[11px] font-bold shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>وضع دون اتصال — المسودات والأرشيف المحلي متاحان للقراءة والتحرير.</span>
    </div>
  );
}
