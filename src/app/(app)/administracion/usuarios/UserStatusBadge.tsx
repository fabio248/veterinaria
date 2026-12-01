import { Badge } from "@/components/ui";

/** «Activo» / «Inactivo»: the text says it, the icon and tone reinforce it. */
export function UserStatusBadge({ active }: { active: boolean }) {
  return active ? (
    <Badge shape="square" tone="success" icon="check">
      Activo
    </Badge>
  ) : (
    <Badge shape="square">Inactivo</Badge>
  );
}
