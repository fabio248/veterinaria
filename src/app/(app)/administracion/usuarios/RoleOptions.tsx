import type { RoleOption } from "@/lib/users/types";

/** Options of the role <Select>: a disabled prompt, then each role. */
export function RoleOptions({ roles }: { roles: RoleOption[] }) {
  return (
    <>
      <option value="" disabled>
        Elige un rol
      </option>
      {roles.map((role) => (
        <option key={role.id} value={role.id}>
          {role.name}
        </option>
      ))}
    </>
  );
}
