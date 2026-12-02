export function AquaMark({ className = '' }: { className?: string }) {
  return (
    <span className={`aqua-mark ${className}`} aria-hidden="true">
      <img src="/aqua-plus-logo.png" alt="" />
    </span>
  );
}
