import type { RoleOption } from "@/lib/users/types";

export type RoleSelectProps = {
  roles: RoleOption[];
  defaultValue?: string;
  invalid?: boolean;
};

export function RoleSelect({ roles, defaultValue = "", invalid }: RoleSelectProps) {
  return (
    <select
      id="roleId"
      name="roleId"
      defaultValue={defaultValue}
      required
      aria-invalid={invalid ? true : undefined}
      aria-describedby={invalid ? "roleId-error" : undefined}
    >
      <option value="" disabled>
        Elige un rol
      </option>
      {roles.map((role) => (
        <option key={role.id} value={role.id}>
          {role.name}
        </option>
      ))}
    </select>
  );
}
