import React from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Lock,
  LockOpen,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  ENCRYPTED_VAULT_STORAGE_KEY,
  clearEncryptedVault,
  decryptSecretWithPassphrase,
  encryptSecretWithPassphrase,
  loadEncryptedVault,
  parseVaultPayload,
  serializeVaultPayload,
  type EncryptedSecretEnvelope,
  type VaultSecretPayload,
} from '../../utils/byokCrypto';

interface ByokCryptoVaultSectionProps {
  currentApiKey: string;
  currentMeta?: {
    provider: string;
    baseUrl: string;
    model: string;
  };
  onUnlockKey?: (decryptedKey: string) => void;
  onUnlockPayload?: (payload: VaultSecretPayload) => void;
  onClearPlainKey: () => void;
}

export function ByokCryptoVaultSection({
  currentApiKey,
  currentMeta,
  onUnlockKey,
  onUnlockPayload,
  onClearPlainKey,
}: ByokCryptoVaultSectionProps) {
  const [open, setOpen] = React.useState(false);
  const [vault, setVault] = React.useState<EncryptedSecretEnvelope | null>(() =>
    loadEncryptedVault(),
  );
  const [passphrase, setPassphrase] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const handleLockKey = async () => {
    setStatus(null);
    if (!currentApiKey.trim()) {
      setStatus({ ok: false, message: 'ألصق مفتاح API أولاً قبل التشفير.' });
      return;
    }
    if (passphrase.length < 6) {
      setStatus({
        ok: false,
        message: 'كلمة المرور يجب أن تتكون من 6 أحرف على الأقل.',
      });
      return;
    }
    setBusy(true);
    try {
      const secretPayload = currentMeta
        ? serializeVaultPayload({
            apiKey: currentApiKey.trim(),
            provider: currentMeta.provider,
            baseUrl: currentMeta.baseUrl,
            model: currentMeta.model,
          })
        : currentApiKey.trim();
      const envelope = await encryptSecretWithPassphrase(
        secretPayload,
        passphrase,
      );
      window.localStorage.setItem(
        ENCRYPTED_VAULT_STORAGE_KEY,
        JSON.stringify(envelope),
      );
      setVault(envelope);
      setPassphrase('');
      onClearPlainKey();
      setStatus({
        ok: true,
        message:
          'تم تشفير المفتاح محلياً (AES-GCM) وحذف النسخة المكشوفة من المتصفح.',
      });
    } catch (err) {
      setStatus({
        ok: false,
        message:
          err instanceof Error ? err.message : 'تعذر تشفير المفتاح محلياً.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleUnlockKey = async () => {
    if (!vault) return;
    setStatus(null);
    if (!passphrase) {
      setStatus({ ok: false, message: 'أدخل كلمة المرور لفك قفل الخزنة.' });
      return;
    }
    setBusy(true);
    try {
      const decrypted = await decryptSecretWithPassphrase(vault, passphrase);
      const parsed = parseVaultPayload(decrypted);
      if (onUnlockPayload) {
        onUnlockPayload(parsed);
      } else {
        onUnlockKey?.(parsed.apiKey);
      }
      setPassphrase('');
      setStatus({
        ok: true,
        message: 'تم فك القفل وتحميل المفتاح للجلسة الحالية.',
      });
    } catch (err) {
      setStatus({
        ok: false,
        message:
          err instanceof Error ? err.message : 'كلمة المرور غير صحيحة.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveVault = () => {
    clearEncryptedVault();
    setVault(null);
    setPassphrase('');
    setStatus({ ok: true, message: 'تم حذف الخزنة المشفّرة من هذا المتصفح.' });
  };

  return (
    <div
      data-testid="byok-crypto-vault"
      className="bg-white dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2C2C33]"
    >
      <button
        type="button"
        data-testid="byok-crypto-toggle"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-bold text-[#18181B] dark:text-white bg-transparent border-0 hover:bg-[#F6F6F5] dark:hover:bg-[#27272C] transition-colors"
      >
        <span className="inline-flex items-center gap-1.5">
          {vault ? (
            <Lock className="w-3.5 h-3.5 text-[#047857] dark:text-[#34D399]" />
          ) : (
            <LockOpen className="w-3.5 h-3.5 text-[#52525B] dark:text-[#A1A1AA]" />
          )}
          <span>
            تشفير المفتاح بكلمة مرور محلية (اختياري للأجهزة المشتركة)
            {vault ? ' · مقفّل' : ''}
          </span>
        </span>
        <ChevronDown
          data-open={open}
          className="post-chevron w-3.5 h-3.5 text-[#52525B] dark:text-[#A1A1AA]"
        />
      </button>

      <div data-open={open} className="post-accordion">
        <div className="post-accordion-inner">
          <div className="px-3 pb-3 pt-2 space-y-2 border-t border-[#E4E4E2] dark:border-[#2C2C33]">
            <p className="text-[10.5px] leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
              يُحفَظ المفتاح مشفراً محلياً عبر Web Crypto (AES-GCM + PBKDF2) ولا
              تغادر كلمة المرور جهازك أبداً.
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="password"
                data-testid="byok-crypto-passphrase"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder={
                  vault ? 'أدخل كلمة المرور لفك القفل' : 'كلمة مرور (6 أحرف+)'
                }
                autoComplete="new-password"
                className="flex-1 min-w-[160px] h-8 px-2.5 text-[11px] bg-[#F6F6F5] dark:bg-[#18181B] border border-[#D4D4D2] dark:border-[#3F3F46] text-[#18181B] dark:text-white focus:outline-none focus:border-[#18181B] dark:focus:border-white"
              />
              {currentApiKey.trim() && (
                <button
                  type="button"
                  data-testid="byok-crypto-lock-btn"
                  disabled={busy}
                  onClick={() => void handleLockKey()}
                  className="post-press h-8 px-3 inline-flex items-center gap-1 bg-[#18181B] dark:bg-white text-white dark:text-[#18181B] text-[10.5px] font-bold border-0 disabled:opacity-50"
                >
                  <Lock className="w-3 h-3" />
                  <span>تشفير وقفل</span>
                </button>
              )}
              {vault && (
                <>
                  <button
                    type="button"
                    data-testid="byok-crypto-unlock-btn"
                    disabled={busy}
                    onClick={() => void handleUnlockKey()}
                    className="post-press h-8 px-3 inline-flex items-center gap-1 bg-[#047857] hover:bg-[#065F46] text-white text-[10.5px] font-bold border-0 disabled:opacity-50"
                  >
                    <LockOpen className="w-3 h-3" />
                    <span>فك القفل</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRemoveVault}
                    aria-label="حذف الخزنة المشفّرة"
                    className="post-press h-8 w-8 inline-flex items-center justify-center bg-[#EBEBEA] dark:bg-[#313138] text-[#991B1B] dark:text-[#FCA5A5] border-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </>
              )}
            </div>
            {status && (
              <div
                className={`px-2 py-1.5 text-[10.5px] flex items-center gap-1.5 border ${
                  status.ok
                    ? 'bg-[#ECFDF5] dark:bg-[#12261F] text-[#047857] dark:text-[#34D399] border-[#A7F3D0] dark:border-[#1E4738]'
                    : 'bg-[#FEF2F2] dark:bg-[#261618] text-[#991B1B] dark:text-[#FCA5A5] border-[#FECACA] dark:border-[#522328]'
                }`}
              >
                {status.ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{status.message}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
