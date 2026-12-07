interface EmptyStateProps {
  message: string;
}

export function EmptyState({ message }: EmptyStateProps) {
  return <p className="py-6 text-control text-ink-2 text-pretty">{message}</p>;
}
