import { Badge } from '@/components/ui/badge';
import { isPastDate } from './backend-types';

/** 保固中 / 已過保 badge derived from warrantyEnd vs today. */
export function WarrantyBadge({ warrantyEnd }: { warrantyEnd?: string | null }) {
  if (!warrantyEnd) return <span className="text-muted-foreground">—</span>;
  return isPastDate(warrantyEnd) ? (
    <Badge variant="warning">已過保</Badge>
  ) : (
    <Badge variant="success">保固中</Badge>
  );
}
