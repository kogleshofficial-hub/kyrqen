export type KyrqenCapability =
  | "upload_packets"
  | "propose_corrections"
  | "decide_corrections"
  | "resolve_discrepancies"
  | "approve_shipments"
  | "manage_intake_links"
  | "link_supporting_documents"
  | "flag_discrepancies"
  | "manage_workspace"
  | "read_workspace"
  | "read_audit";

type KyrqenRole =
  | "owner"
  | "admin"
  | "org_admin"
  | "ops"
  | "senior_operator"
  | "junior_clerk"
  | "finance"
  | "viewer"
  | "auditor"
  | "compliance_auditor";

const ADMIN_CAPABILITIES: readonly KyrqenCapability[] = Object.freeze([
  "upload_packets",
  "propose_corrections",
  "decide_corrections",
  "resolve_discrepancies",
  "approve_shipments",
  "manage_intake_links",
  "link_supporting_documents",
  "flag_discrepancies",
  "manage_workspace",
  "read_workspace",
  "read_audit"
]);

const OPERATOR_CAPABILITIES: readonly KyrqenCapability[] = Object.freeze([
  "upload_packets",
  "propose_corrections",
  "decide_corrections",
  "resolve_discrepancies",
  "approve_shipments",
  "manage_intake_links",
  "link_supporting_documents",
  "flag_discrepancies",
  "read_workspace"
]);

const JUNIOR_CLERK_CAPABILITIES: readonly KyrqenCapability[] = Object.freeze([
  "upload_packets",
  "propose_corrections",
  "flag_discrepancies",
  "read_workspace"
]);

const READ_ONLY_CAPABILITIES: readonly KyrqenCapability[] = Object.freeze([
  "read_workspace"
]);

const AUDITOR_CAPABILITIES: readonly KyrqenCapability[] = Object.freeze([
  "read_workspace",
  "read_audit"
]);

const ROLE_CAPABILITIES: Readonly<Record<KyrqenRole, readonly KyrqenCapability[]>> = Object.freeze({
  owner: ADMIN_CAPABILITIES,
  admin: ADMIN_CAPABILITIES,
  org_admin: ADMIN_CAPABILITIES,
  ops: OPERATOR_CAPABILITIES,
  senior_operator: OPERATOR_CAPABILITIES,
  junior_clerk: JUNIOR_CLERK_CAPABILITIES,
  finance: READ_ONLY_CAPABILITIES,
  viewer: READ_ONLY_CAPABILITIES,
  auditor: AUDITOR_CAPABILITIES,
  compliance_auditor: AUDITOR_CAPABILITIES
});

/**
 * Central capability matrix for workspace UI and route authorization.
 * Database RPCs remain the final enforcement boundary for every mutation.
 */
export function hasKyrqenCapability(
  role: string | null | undefined,
  capability: KyrqenCapability
): boolean {
  if (!role) return false;
  return ROLE_CAPABILITIES[role as KyrqenRole]?.includes(capability) ?? false;
}
