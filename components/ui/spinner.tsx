import { LoaderCircle } from "lucide-react";

interface SpinnerProps {
  size?: number;
  label?: string;
}

export function Spinner({ size = 16, label }: SpinnerProps) {
  const icon = (
    <LoaderCircle
      className="spin"
      size={size}
      strokeWidth={2.2}
      aria-hidden="true"
    />
  );

  if (!label) return icon;

  return (
    <span className="spinner-status" role="status">
      {icon}
      <span className="sr-only">{label}</span>
    </span>
  );
}
