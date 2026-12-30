import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  ORGANIZATION_ROLES,
  ORGANIZATION_ROLE_GROUPS,
  hasOrganizationRole
} from "./organizationRoles.ts";

const migrationDirectory = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));
const roleSet = new Set(ORGANIZATION_ROLES);

test("keeps canonical roles and generated Supabase enum types synchronized", () => {
  const types = readFileSync(new URL("../../types/database.types.ts", import.meta.url), "utf8");
  const union = types.match(/organization_role:\s*((?:"[a-z_]+"\s*\|?\s*)+)(?=\n)/)?.[1] ?? "";
  const unionRoles = [...union.matchAll(/"([a-z_]+)"/g)].map((match) => match[1]);
  assert.deepEqual(unionRoles, [...ORGANIZATION_ROLES]);

  const constantsLine = types.split("\n").find((line) => line.includes("organization_role: ["));
  assert.ok(constantsLine, "Generated enum constants must exist");
  const constantsRoles = [...constantsLine.matchAll(/"([a-z_]+)"/g)].map((match) => match[1]);
  assert.deepEqual(constantsRoles, [...ORGANIZATION_ROLES]);
});

test("defines roles for both fresh installs and existing databases", () => {
  const core = readFileSync(new URL("../../supabase/migrations/20261114000100_kyrqen_core.sql", import.meta.url), "utf8");
  const match = core.match(/create type public\.organization_role as enum \(([^;]+)\);/i);
  assert.ok(match, "Core schema must define organization_role");
  const coreRoles = [...match[1].matchAll(/'([a-z_]+)'/g)].map((item) => item[1]);
  assert.deepEqual(coreRoles, [...ORGANIZATION_ROLES]);

  const upgrade = readFileSync(new URL("../../supabase/migrations/20261129180000_kyrqen_complete_organization_roles.sql", import.meta.url), "utf8");
  for (const role of ORGANIZATION_ROLES) {
    if (coreRoles.includes(role)) continue;
    assert.match(upgrade, new RegExp("ADD VALUE IF NOT EXISTS '" + role + "'"));
  }
});

test("all SQL organization-role array casts use canonical enum values", () => {
  const files = readdirSync(migrationDirectory).filter((name) => name.endsWith(".sql"));
  const unknown = [];
  for (const file of files) {
    const content = readFileSync(new URL("../../supabase/migrations/" + file, import.meta.url), "utf8");
    for (const [lineIndex, line] of content.split("\n").entries()) {
      if (!line.includes("public.organization_role") || !/(?:array\s*\[|any\s*\()/i.test(line)) continue;
      for (const match of line.matchAll(/'([a-z_]+)'/g)) {
        if (!roleSet.has(match[1])) unknown.push(file + ":" + (lineIndex + 1) + " -> " + match[1]);
      }
    }
  }
  assert.deepEqual(unknown, []);
});

test("role groups fail closed and contain only canonical roles", () => {
  for (const [name, members] of Object.entries(ORGANIZATION_ROLE_GROUPS)) {
    for (const role of members) assert.ok(roleSet.has(role), name + " contains unknown role " + role);
  }
  assert.equal(hasOrganizationRole("finance", "financialWriters"), true);
  assert.equal(hasOrganizationRole("finance", "tradeRiskManagers"), false);
  assert.equal(hasOrganizationRole("auditor", "financialWriters"), false);
  assert.equal(hasOrganizationRole("auditor", "readOnlyMembers"), true);
  assert.equal(hasOrganizationRole("made_up_role", "administrators"), false);
  assert.equal(hasOrganizationRole(null, "administrators"), false);
});


test("financial and operations API routes use the intended shared role groups", () => {
  const routes = [
    ["app/api/intelligence/charge-ledger/route.ts", "financialWriters"],
    ["app/api/intelligence/pass-through-recovery/route.ts", "financialWriters"],
    ["app/api/intelligence/trade-risk-rules/route.ts", "tradeRiskManagers"],
    ["app/api/intelligence/free-time-watches/route.ts", "freeTimeManagers"],
    ["app/api/intelligence/letter-of-credit/route.ts", "letterOfCreditReviewers"]
  ];
  for (const [path, group] of routes) {
    const source = readFileSync(new URL("../../" + path, import.meta.url), "utf8");
    assert.match(
      source,
      new RegExp('hasOrganizationRole\\(String\\(membership\\.role\\), "' + group + '"\\)')
    );
  }
});
