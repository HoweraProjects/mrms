import { Badge } from '@/components/ui/badge';
import {
  ACTIVE_STATUS_LABELS,
  USER_STATUS_LABELS,
  labelOf,
  toneOf,
  type ActiveStatus,
  type LabelDict,
  type ToneDict,
  type UserStatus,
} from '@/lib/enums';

export function ActiveStatusBadge({ status }: { status: ActiveStatus }) {
  return (
    <Badge variant={status === 'ACTIVE' ? 'success' : 'muted'}>
      {ACTIVE_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}

export function UserStatusBadge({ status }: { status: UserStatus }) {
  const variant = status === 'ACTIVE' ? 'success' : status === 'LOCKED' ? 'destructive' : 'muted';
  return <Badge variant={variant}>{USER_STATUS_LABELS[status] ?? status}</Badge>;
}

/**
 * Generic enum badge driven by the label + tone dictionaries in lib/enums.
 * Renders an em dash for null/undefined values.
 */
export function EnumBadge<T extends string>({
  value,
  labels,
  tones,
}: {
  value: T | string | null | undefined;
  labels: LabelDict<T>;
  tones: ToneDict<T>;
}) {
  if (value == null || value === '') return <span className="text-muted-foreground">—</span>;
  return <Badge variant={toneOf(tones, value)}>{labelOf(labels, value)}</Badge>;
}

/**
 * Red 逾期 tag rendered NEXT TO a status badge, never replacing it (SRS §21.7).
 */
export function OverdueTag({ show = true }: { show?: boolean }) {
  if (!show) return null;
  return <Badge variant="destructive">逾期</Badge>;
}
