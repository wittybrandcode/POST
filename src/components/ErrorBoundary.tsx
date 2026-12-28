import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'حدث خطأ غير متوقع في واجهة التطبيق.',
    };
  }

  public override componentDidCatch(error: Error): void {
    console.error('POST ErrorBoundary caught:', error);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  public override render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let friendlyMessage = 'حدث خطأ غير متوقع أثناء عرض مساحة العمل.';
    try {
      const parsed = JSON.parse(this.state.message) as { error?: string };
      if (parsed?.error) {
        friendlyMessage = parsed.error.includes('permissions')
          ? 'تعذر الوصول إلى الأرشيف السحابي بسبب صلاحيات الحساب.'
          : parsed.error;
      }
    } catch {
      if (this.state.message.length < 180) {
        friendlyMessage = this.state.message;
      }
    }

    return (
      <div
        dir="rtl"
        className="min-h-screen flex items-center justify-center bg-[#F6F6F5] dark:bg-[#18181B] p-6"
      >
        <div className="max-w-md w-full bg-[#FFFFFF] dark:bg-[#202024] border border-[#E4E4E2] dark:border-[#2A2A32] p-6 space-y-4">
          <div className="flex items-center gap-2 text-[#F40009]">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <h1 className="text-sm font-extrabold text-[#18181B] dark:text-white">
              تعذر استكمال العرض
            </h1>
          </div>
          <p className="text-xs leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
            {friendlyMessage}
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-bold bg-[#F40009] hover:bg-[#D60008] text-white border-0 rounded-none transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>إعادة تحميل التطبيق</span>
          </button>
        </div>
      </div>
    );
  }
}
