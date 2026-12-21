# Fleet projection

The console keeps **one** fleet, projected from Shield, and every surface renders
it. No page owns a roster.

```text
local control plane ─┐
Shield enrollment ───┤
Oracle directory ────┼─→ GET /api/shield/agents ─→ FleetProvider ─→ identity hub
Cortex roster ───────┤   (xibalba-shield,               │             dashboard
userapi ownership ───┘    fleet_projection.py)         │             device roster
                                                       └─────────────→ fleet evidence table
```

The Shield backend is the only place that merges sources. It projects
`xb:FleetMembership` rows from tenant enrollment plus the ontology snapshot,
enriches them from the Oracle *by DID only*, and never returns the Oracle's
global directory. The console consumes that response; it does not re-filter or
re-invent it.

## What the console consumes

| Piece | File | Contract |
|---|---|---|
| Wire type | `src/types/shield.ts` (`ShieldFleetAgent`) | Mirrors the backend row field for field |
| Mapping | `src/services/deviceAgents.ts` (`toDeviceAgentStatus`) | Pure, unit-tested; unknown stays unknown |
| Shared state | `src/context/FleetContext.tsx` | Fetch once, dedupe by DID, union evidence, split synthetic |
| Roster | `src/components/ui/DeviceAgentsRoster.tsx` | Per-agent identity, placement, evidence, observed state |
| Overview | `src/components/fleet/FleetOverview.tsx` | Operator fleet cards, demo personas collapsed |
| Evidence table | `src/components/fleet/FleetEvidenceTable.tsx` | One row per membership with its source |
| Dashboard strip | `src/components/fleet/FleetSummaryStrip.tsx` | Same fleet, compact |

`/fleet` redirects to `/identity`; the identity hub's "Agent fleet" tab is the
evidence table, not a second roster.

## Identity axes (ontology v0.6)

- **Subject vs credential.** `agent_id` is the durable subject
  (`did:integrity:agent:<26 base32>`, `SubjectId`) or a v1 key pointer
  (`did:integrity:<64 hex>`, `LegacyKeyId`). A legacy DID is shown as
  non-rotatable; it is never promoted to a subject.
- **Instance.** Placement (`runsOn`, `deploymentScope`) belongs to an
  `AgentInstance`, not to the durable subject. `instance_label` binds a product
  name like `shield.local` to the host it actually runs on.
- **Placement.** `SharedCloud` is one agent serving many tenants;
  `DedicatedLocal` is one instance on one endpoint; `TenantSoftware` is neither
  (an operator harness, for example).
- **Evidence.** `asserted_by` names the authority that produced the row
  (`local-control-plane`, `oracle-directory`, `shield-store`,
  `cortex-roster`, `userapi-ownership`); `observed_on` names the UI surface;
  `sources` is the backend's provenance list.
- **Liveness.** `liveness_state` is observed only. Absence means `unknown` --
  the UI must never derive "active" from the existence of a registration.
- **Synthetic.** Demo personas carry `synthetic: true` and are rendered apart
  from the operator's fleet, never inside it.

## Honesty rules

1. A failed projection renders an explicit unavailable state, never an empty
   fleet.
2. Missing tier, harness, host or handle is shown as "not reported".
3. `identity_conflict` (one DID claiming two hosts) is surfaced, not collapsed.
4. Deduplication is by DID. Two rows for one DID are one agent whose evidence
   is unioned.

## Where to change what

- Projection semantics: `xibalba-shield` → `shield/backend/fleet_projection.py`.
- Vocabulary: `xibalba-ontology` → `xibalba_ontology/ontology/`.
- UI mapping: `src/services/deviceAgents.ts` (add a test beside it).
- Consumers: `src/context/FleetContext.tsx`.
