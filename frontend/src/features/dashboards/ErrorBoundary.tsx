import { Component, type ReactNode } from 'react';

import { Button } from '../../components/Button';
import { t } from '../../i18n';

interface ErrorBoundaryProps {
  /** Shown in place of the children after they throw while rendering; `reset` renders them again. */
  fallback: (reset: () => void) => ReactNode;
  children: ReactNode;
}

/**
 * Keeps a render error inside its own part of the page: one widget that
 * cannot draw must not take the dashboard down with it.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  reset = () => {
    this.setState({ failed: false });
  };

  override render() {
    return this.state.failed ? this.props.fallback(this.reset) : this.props.children;
  }
}

interface FailureNoticeProps {
  message: string;
  onRetry: () => void;
}

export function FailureNotice({ message, onRetry }: FailureNoticeProps) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 py-4">
      <span className="text-control text-ink-2">{message}</span>
      <Button onClick={onRetry}>{t('action.retry')}</Button>
    </div>
  );
}
