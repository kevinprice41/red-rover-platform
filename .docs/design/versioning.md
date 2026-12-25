# Versioning structure

Red Rover versions several independent objects. A run, a knowledge read, and an evaluation are comparable only when every pin those objects used is recorded together. This page is the contract for those pins: what each version names, who writes it, how it joins the others, and what a later reader must still be able to reconstruct.

The evaluation design that consumes this contract is [evaluations.md](evaluations.md).

## 1. Why the pins stay separate

A factory release, a platform revision, a hub generation, a harness capability version, and a container image digest answer different questions. Collapsing them into one number would hide which object actually changed.

| Pin | Question it answers | Writer |
| --- | --- | --- |
| Environment | Which customer install is this? | Deployment record |
| Factory release | Which opinionated platform knowledge does every product in this install share? | Platform publisher |
| Platform revision | Which solutions did this environment install? | Platform publisher, after the deployment record |
| Product pin | Which factory release and platform revision does this product follow? | `product.md` |
| Document object version | Which bytes did a generation cite? | Document lake, S3 version id |
| Hub generation | Which immutable set of object versions is published for this product? | Projector, `current.json` |
| Graph named graph | Which view of that generation is a reader walking? | Projector and semantic runtime |
| Hub registry entry | Which design record names an agent, skill, tool, workflow, script, or component? | Hub document, then projector |
| Harness capability | Which executable object may a run dispatch? | Registry publisher |
| Registry digest | Which published working set was live when the run planned? | Registry process |
| Execution plan revision | Which pinned steps did this run execute? | Planner, through the session service |
| Model alias and guardrail version | Which inference profile and content filter ran? | LiteLLM, from the Bedrock stack |
| Image digest | Which process binary ran? | GitOps pin, after GitHub Actions |

A later reader who wants the requirement opens the hub id at the generation. A later reader who wants the executable recipe opens `{id}@{version}` at the registry digest. A later reader who wants the cluster process opens the image digest. Those three reads stay distinct.

## 2. Environment, factory release, and platform revision

One customer environment is one AWS account and one cluster. `EnvironmentId` is the environment name. It is never `production` or `nonproduction`. The deployment record lists the solutions that environment installed.

The hub keeps two foundation corpora:

| Corpus | Path | Version token | True when |
| --- | --- | --- | --- |
| Factory | `documentation/foundation/{factoryRelease}/` | `factoryRelease`, for example `2026.12` | Every client at that release receives the same bytes |
| Installed platform | `documentation/foundation/platform/{platformRevision}/` | `platformRevision`, for example `env-184` | This environment installed that slice of the architecture |

A factory release carries ontology, platform decisions, stack contracts, SDLC workflows, design-system primitives, and the factory `registry/` band. A platform revision carries the installed contracts and the installed `registry/` band. An environment without Bedrock has no `TOL-BEDROCK-INVOKE`. An environment without EKS has no `PLAT-EKS`.

`product.md` pins both:

```yaml
id: product-a
type: Product
factoryRelease: "2026.12"
platformRevision: "env-184"
```

A product link of the form `foundation:ADR-OWNERSHIP` resolves in the pinned factory release. A product link of the form `foundation:PLAT-EKS` resolves in the pinned platform revision. Moving either pin is a change to `product.md`. That change re-resolves every foundation link and publishes a new product generation.

Foundation documents stay free of product ids. The product always points at the platform.

## 3. Documents

A hub document has four layers. The path supplies the address. The file supplies the envelope and the body. Object storage supplies the anchor.

```text
documentation/{corpus}/{scope}/{collection}/{localId}.md
documentation/{corpus}/{scope}/registry/{kind}/{localId}.md
```

| Layer | Version it carries | What a generation cites |
| --- | --- | --- |
| Address | Corpus, scope, collection, local id | The hub id `doc:{corpus}:{scope}:{localId}` |
| Envelope | `schemaVersion`, `status` | The class contract that parsed the file |
| Body | Markdown at that write | The bytes a reader quotes |
| Anchor | Bucket, S3 version id, content hash | Which object version the generation named |

`schemaVersion` names the section contract for that class. It is not the document’s content version. Content version is the object version id on the lake. `status` is `draft`, `in-review`, `approved`, or `superseded`. A superseded document stays addressable. A generation that still cites it still serves those bytes.

The hub id is stable across writes. `doc:product:product-a:REQ-01` is the same document after an edit. The generation is what changed. A child id such as `REQ-01.AC-1` has no file. Its fields are the parent table row at that generation.

Authors write the short form. The projector expands it. Two products may both have `REQ-01`. The full hub id keeps them distinct.

## 4. Generations

A generation is an immutable set of object version ids. Asserted graph rows are keyed by generation, so generation 41 stays readable while generation 42 is written. Publishing moves the pointer.

```text
documentation/projections/product/{productId}/current.json
```

The generation directory holds the manifest of source version ids and hashes, plus the projection cache. Rebuilding `loom` reads the source versions named in the manifest. The S3 version is the one that wins.

| Event | Pointer |
| --- | --- |
| Product document created or updated, and foundation targets resolve | Moves to the new generation |
| `product.md` pin changed | Reconciles the product against the new foundation generation, then moves |
| Factory prefix written | Projects that release, then products pinned to it |
| Platform revision written | Projects that revision. A dropped `runsOn` contract holds the product generation |
| `reference.foundation` or `conformance.*` | Holds. The previous generation stays current |
| Projector retrying | Stays |

A gateway call names one product and one generation. When the caller omits generation, the service uses `current.json`. A row whose generation is newer than the pointer is invisible. A future generation is invisible. An older named generation remains readable for as long as hub retention keeps it.

The harness pins that same number as `scope.generation` and as `projectionVersion` on the plan. A later pointer move does not rewrite a plan already dispatched. A run that continues on a new generation needs a new plan revision.

Derived findings are conclusions about a generation. They live in ClickHouse `knowledge`. They are ready when the validation row’s `recorded_at` is at or after the pointer’s `publishedAt`. `get_validation` may return `derived: pending`. A missing finding list is not a clean generation.

## 5. Graph nodes

The graph stores the hub id. JSON-LD `@id` is the same string. SPARQL uses it as a URN:

```text
doc:product:product-a:REQ-01
urn:red-rover:doc:product:product-a:REQ-01
```

Display names live on the record. They are not entity keys. Alias folding stays out of the traceability graph.

Named graphs separate the layers. The generation is part of the product graphs. The factory release and the platform revision are part of the platform graphs.

| Named graph | Contents | Version in the name |
| --- | --- | --- |
| `platform:{factoryRelease}` | Foundation documents and the ontology | Factory release |
| `platform:{platformRevision}` | Installed contracts | Platform revision |
| `world:{productId}:{generation}` | Client, industry, and world-constraint documents | Product generation |
| `design:{productId}:{generation}` | Design-class documents | Product generation |
| `runtime:{productId}:{generation}` | Runtime-class documents | Product generation |
| `observed:{environmentId}` | Cluster and audit observations | Environment |
| `derived:{productId}:{generation}` | Inferred and reconciliation triples | Product generation |

Row keys for one document include the generation:

```text
{hubId}#record#{generation}
{hubId}#edge#{predicate}#{objectId}#{generation}
{hubId}#child#{childId}#{generation}
{hubId}#knowledge#{generation}
```

A product edge that cites `foundation:ADR-OWNERSHIP` stores the object as `doc:foundation:2026.12:ADR-OWNERSHIP` inside the product namespace, and stores `targetNamespace: foundation-2026.12`. The gateway walks the product namespace. When an edge carries `targetNamespace`, it continues in the factory or platform namespace for the pin that generation used.

Namespaces follow the corpora:

| Namespace | Holds |
| --- | --- |
| `foundation-{factoryRelease}` | Factory documents, ontology types, relation verbs |
| `platform-{platformRevision}` | Installed contracts |
| `product-{productId}` | That product’s documents and every edge it asserts |

The harness maps `scope.namespace` onto the gateway field `productId`. The two names are the same product identity on two contracts.

## 6. Two registries

The hub `registry/` section is the design authority for components, agents, skills, tools, workflows, scripts, and solutions. Each file is a hub document. The projector writes the graph. The harness JSON registry is the executable copy a run pins.

| Object | Identity | Version | Join |
| --- | --- | --- | --- |
| Hub registry document | `AGT-RESEARCH`, `SKL-CITE-GENERATION`, `TOL-GET-DOCUMENT` | The generation that published those bytes | `harnessId` on the record |
| Harness capability | `research.agent`, `cite-generation`, `get_document` | `{id}@{version}`, for example `research.agent@1.0.0` | Same `harnessId` |
| Factory SDLC workflow | `WF-DISCOVERY` | Hub generation | `implements` on the harness workflow |
| Harness workflow | `factory.discovery` | `factory.discovery@1` | The recipe a run may pin |

`AGT-RESEARCH` carries `harnessId: research.agent`. The gateway returns that field. The planner still pins `research.agent@1.0.0` from the harness registry before dispatch. A search hit on the graph registry is discovery. A run does not execute a search hit.

The registry is organized in three bands:

| Band | Layer | Path | Queryable when |
| --- | --- | --- | --- |
| Factory | `platform` | `foundation/{factoryRelease}/registry/` | The product pins that factory release |
| Installed | `platform` | `foundation/platform/{platformRevision}/registry/` | This environment installed that solution |
| Solution | `customer` | `products/{productId}/registry/` | The call names that product |

A capability in the harness registry is visible when its `scope` is empty (platform) or equals the run’s namespace. Graph-registry filters such as `kind`, `band`, `layer`, and `stage` belong on `query_registry` after the planner has dialed the namespace. They are knowledge-read arguments. They are not the run’s planning scope.

Publication of a harness capability version is immutable. A change is a new version. A run that started on `@1` finishes on `@1`. The registry stores a digest of each capability document:

```text
sha256 of the canonical JSON, excluding digest fields
```

The registry digest of the working set is the SHA-256 of the published capability list. `GET /v1/status` returns that digest. Align resolves a workflow or an agent into one closed set of pinned versions: skills, tools, scripts, `codeMode` items, libraries, and referenced agents. A plan that names a tool without a version is refused at pin time.

Tool names are stable. Versions pin the schema. Contracts pin an OpenAPI digest. Libraries pin a generated or reviewed package digest. Scripts pin a source digest. `codeMode` items pin the APIs in scope and the `generate-script` skill.

## 7. The pin set on a run

A run names one caller, one namespace, and one generation. The planner dials that namespace, produces a workflow for the goal, and pins every capability. The stored plan is the produced, pinned steps.

```json
{
  "scope": {"namespace": "product-a", "generation": 42},
  "generation": 42,
  "projectionVersion": 42,
  "workflow": "factory.discovery@1",
  "steps": [
    {"id": "stage", "type": "tool", "capability": "query_stage@1"},
    {"id": "decide", "type": "agent", "capability": "factory.discovery@1.0.0"}
  ],
  "skills": ["ask-user@1", "cite-generation@1", "query-registry@1"],
  "citations": [
    "doc:product:product-a:REQ-01",
    "doc:foundation:2026.12:ADR-OWNERSHIP"
  ]
}
```

The complete pin set a later reader needs is larger than the plan JSON. An evaluation execution records all of it:

| Field | Source |
| --- | --- |
| `environmentId` | Token claim, checked against this cluster |
| `namespace` | Run scope |
| `generation` / `projectionVersion` | Run scope, or the gateway pointer at accept time |
| `factoryRelease` | `product.md` at that generation |
| `platformRevision` | `product.md` at that generation |
| `registryDigest` | Harness registry at plan time |
| Capability refs | Plan steps, skills, contracts, libraries, scripts, `codeMode` |
| Capability document digests | Registry |
| Contract OpenAPI digests | Registry |
| Library and script digests | Registry and checkpoint |
| Hub citations | Plan and session facts |
| Document object versions | Generation manifest for those citations |
| `modelAlias` | Agent definition |
| Guardrail version | LiteLLM, from the Bedrock stack |
| Worker image digest | GitOps pin |
| Harness image digest | GitOps pin |
| `sessionId`, `runId`, `planId`, `revision` | Session service |
| Attempt ids | Checkpoints |

A worker that needs Markdown calls `get_document` at the pinned generation. The generation manifest names the object version. The plan carries hub ids. It does not carry document bodies.

Session rows carry `environment_id`, the namespace in `product_id`, `caller_sub`, and `session_id`. A session fact cites hub ids and the generation. It is not an asserted edge. Coverage SQL on hub edge keys ignores session rows.

## 8. Cluster and inference pins

Git records the image digest. Flux applies that record. A rollback is a revert of the digest commit. Session rows already written stay in ClickHouse `agents`. Hub documents are unaffected.

LiteLLM resolves a model alias to the application inference profile, attaches the environment guardrail and its published version, and invokes Bedrock. The worker sends the alias registered on the agent. The worker never sees the Bedrock role. An evaluation that used a staging alias records that alias. A later comparison that silently switched aliases is a different pin set.

Chart versions in GitOps `versions.yaml` pin controllers. Those pins belong on an environment’s operational record. They do not belong on a product generation. A knowledge read at generation 42 does not change because Loki moved.

## 9. How a change moves

| Change | What versions | What stays |
| --- | --- | --- |
| Edit `REQ-01` | New object version. New product generation after projection | Hub id `REQ-01`. Previous generation remains readable |
| Change `product.md` factory pin | New generation. Foundation links re-resolve | Product document ids |
| Install a new platform revision | New installed registry band. Products that pin it publish a new generation when `product.md` moves | Factory release bytes |
| Publish `factory.discovery@2` | New harness capability version. New registry digest | `@1` remains resolvable. In-flight runs finish on `@1` |
| Promote a new harness image | New image digest in GitOps | Capability versions, unless the release also published them |
| Move LiteLLM alias to a new profile | New inference pin | Hub generation |
| Write a session fact | Session memory only | Loom, generation pointer |

Publication of a hub document and publication of a harness capability are two gates. The projector is what makes a hub write visible as knowledge. Registry publication is what makes the next run able to pin a capability. An evaluation that scores a candidate capability records both the candidate harness version and the hub generation the cases read.

## 10. Worked reconstruction

An investigator reconstructing “did discovery still cite `REQ-01` after the registry promotion?” reads in this order:

1. Evaluation execution pin set: namespace `product-a`, generation `42`, registry digest `sha256:…`, workflow `factory.discovery@1`.
2. Case run id, plan revision, checkpoints.
3. Gateway `get_document` for `doc:product:product-a:REQ-01` at generation 42, using the object version in that generation’s manifest.
4. Graph walk at generation 42: `FLOW-01 satisfies REQ-01`.
5. Hub registry entry `AGT-DISCOVERY` at generation 42, `harnessId: factory.discovery`.
6. Harness capability `factory.discovery@1.0.0` at the recorded registry digest.
7. Audit rows and the Tempo trace for the same run id.

No one of those stores is a complete copy of the others. The pin set is the join.

## 11. What this contract refuses

| Request | Response |
| --- | --- |
| Treat a display name as an entity key | Rejected. The hub id is the key |
| Execute a graph-registry search hit | Rejected. The planner pins a harness version |
| Continue a run on a new generation without a new plan revision | Rejected |
| Cite a generation the gateway cannot serve | Rejected before dispatch |
| Pin a capability without a version | Rejected |
| Compare two evaluation executions that omit generation or registry digest | Rejected. The pin sets are incomplete |
| Rewrite a published capability version in place | Rejected. Publication is a new version |
| Use a session fact as coverage | Rejected. Coverage reads hub edges at a generation |
| Treat a derived finding as an asserted edge | Rejected. Findings travel on `get_validation` and `get_context` |
