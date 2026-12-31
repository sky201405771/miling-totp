import { useCallback, useEffect, useRef, useState } from 'react';

/** 调用复制并维持约 1.6 秒的“已复制”反馈 */
export function useCopyAction(onCopy: () => Promise<boolean>): { copied: boolean; trigger: () => Promise<void> } {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const trigger = useCallback(async () => {
    const ok = await onCopy();
    if (!ok) return;
    setCopied(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 1600);
  }, [onCopy]);

  return { copied, trigger };
}
