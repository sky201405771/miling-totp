import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

export interface ToastMessage {
  id: number;
  message: string;
  kind: 'success' | 'error' | 'info';
}

export function Toast({ toast }: { toast: ToastMessage | null }) {
  return (
    <div className="toast-wrap" aria-live="polite" aria-atomic="true">
      {toast && (
        <div key={toast.id} className={`toast toast--${toast.kind}`} role="status">
          {toast.kind === 'success' && <CheckCircle2 size={17} aria-hidden="true" />}
          {toast.kind === 'error' && <AlertCircle size={17} aria-hidden="true" />}
          {toast.kind === 'info' && <Info size={17} aria-hidden="true" />}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
