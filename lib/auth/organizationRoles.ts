export const ORGANIZATION_ROLES = [
  "owner",
  "admin",
  "org_admin",
  "ops",
  "senior_operator",
  "junior_clerk",
  "finance",
  "viewer",
  "auditor",
  "compliance_auditor"
] as const;

export type OrganizationRole = typeof ORGANIZATION_ROLES[number];

export const ORGANIZATION_ROLE_GROUPS = {
  administrators: ["owner", "admin", "org_admin"],
  operationalWriters: ["owner", "admin", "org_admin", "ops", "senior_operator"],
  financialWriters: ["owner", "admin", "org_admin", "ops", "senior_operator", "finance"],
  tradeRiskManagers: ["owner", "admin", "org_admin", "ops", "senior_operator"],
  freeTimeManagers: ["owner", "admin", "org_admin", "ops", "senior_operator", "finance"],
  letterOfCreditReviewers: ["owner", "admin", "org_admin", "ops", "senior_operator", "finance"],
  readOnlyMembers: ["owner", "admin", "org_admin", "ops", "senior_operator", "junior_clerk", "finance", "viewer", "auditor", "compliance_auditor"]
} as const satisfies Record<string, readonly OrganizationRole[]>;

export type OrganizationRoleGroup = keyof typeof ORGANIZATION_ROLE_GROUPS;

/** Fail-closed role-group check shared by authenticated API routes. */
export function hasOrganizationRole(
  role: string | null | undefined,
  group: OrganizationRoleGroup
): boolean {
  return typeof role === "string"
    && (ORGANIZATION_ROLE_GROUPS[group] as readonly string[]).includes(role);
}
