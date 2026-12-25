# Evaluations

This page recommends how a customer environment stores, runs, and reads evaluations of harness capabilities, hub generations, and scoped product jobs. Callers create an evaluation, start a run of that evaluation, and read results through the harness `/v1` API. The evaluation service on the cluster is the store and the runner. It is cluster DNS only.

The pin set every evaluation records is [versioning.md](versioning.md). SDLC promotion that consumes a passing evaluation is future work. This design leaves the hook and stops there.

## 1. Recommendation

Install a first-party evaluation service in namespace `agents`. Give it the MLflow job: definitions, executions, metrics, artifacts, and comparison. Keep MLflow, LangSmith, and any other experiment tracker off the cluster. The harness already refused those trackers. Traces already land in Tempo. The missing piece is a durable, versioned evaluation record whose pins match the hub, the graph, and the capability registry.

| MLflow job | Red Rover object |
| --- | --- |
| Experiment | Evaluation definition `{id}@{version}` |
| Run | Evaluation execution, composed of scoped harness runs |
| Parameters | The pin set: namespace, generation, registry digest, capability versions, model alias, fixture digest, image digests |
| Metrics | Case scores, assertion outcomes, latency, token counts from the LiteLLM audit line |
| Artifacts | Fixtures, case outputs, and large payloads on `agents/eval/` |
| Model registry | Already the harness capability registry plus LiteLLM aliases. Evaluations score those objects. They do not replace them |

The harness control plane is the only caller-facing API. A workbench, a future SDLC job, and the validator UI create definitions, start executions, and read results on `harness.agents.svc:8080`. The evaluation service is `eval.agents.svc:8080`. Callers do not receive that address.

An evaluation execution is driven through harness runs. Each case starts `POST /v1/runs` with the same `scope` contract a factory run uses: one namespace and one generation. The evaluation service scores the completed runs. It does not invent a second planner, a second worker, or a second identity path.

```mermaid
flowchart LR
  caller["Workbench · SDLC job · validator"] --> harness["Harness control plane"]
  harness --> eval["Evaluation service"]
  eval --> harnessRun["POST /v1/runs"]
  harnessRun --> worker["Harness worker"]
  worker --> gw["Semantic gateway"]
  worker --> mcp["Product MCP"]
  eval --> ch["ClickHouse evals"]
  eval --> s3["Environment bucket agents/eval/"]
```

## 2. Authority

| Store | Holds | Written by | A reader treats it as |
| --- | --- | --- | --- |
| Evaluation registry | Definitions, cases, assertion sets, fixture digests | Evaluation service, after a reviewed publication | The recipe an execution may pin |
| ClickHouse `evals` | Definitions metadata, executions, case results, metrics, pin sets | Evaluation service | What this environment scored |
| Environment bucket `agents/eval/` | Fixture bytes, definition documents, large artifacts | Evaluation service | Bytes a digest names |
| ClickHouse `agents` | Sessions, plans, checkpoints for the case runs | Session service | What the harness did for each case |
| Hub and gateway | Generation the cases read | Projector and semantic runtime | Knowledge at the pinned generation |
| Harness registry | Executable capability versions | Registry publisher | The working set the case runs pinned |

An evaluation result is a conclusion about a pin set. It is not a hub document, not a Loom edge, and not a session fact. A later SDLC gate may read the result. Publication of a capability still goes through the registry publisher. Publication of a hub document still goes through the document service.

The evaluation service reads the harness. It does not write `loom`, hub Markdown, or domain records. A case that needs a document proposal uses the same `document.propose` path a factory run already uses, and only when the case definition says so.

A case run is a harness plan. Its interactions stay on the existing audit and session path: `run.accept`, `step.dispatch`, `tool.call`, `script.run`, caller input, and the LiteLLM usage line joined by `runId`. Evaluation records do not copy those interactions. The evaluation service extends audit with lifecycle actions `eval.publish`, `eval.accept`, `eval.case.start`, `eval.score`, and `eval.complete`, each carrying `evalRunId` and, for a case, the harness `runId`. Prompts and completions stay out of audit, session rows, and evaluation rows.

## 3. Objects

### 3.1 Evaluation definition

A definition is an immutable, versioned recipe.

```json
{
  "id": "eval.factory.discovery",
  "version": "1",
  "kind": "evaluation",
  "name": "Discovery workflow against a pinned generation",
  "scope": "",
  "target": {
    "kind": "workflow",
    "ref": "factory.discovery@1"
  },
  "cases": ["eval.factory.discovery.assistant-wait@1", "eval.factory.discovery.coverage-cite@1"],
  "modelAlias": "staging",
  "pass": {"minPassRate": 1.0}
}
```

| Field | Rule |
| --- | --- |
| `id@version` | Required. A change is a new version |
| `scope` | Empty for a platform evaluation, or the namespace that may run it |
| `target` | The capability, generation check, or script the cases exercise |
| `cases` | Pinned case refs. An execution does not search for cases |
| `modelAlias` | Staging alias for scored runs. Production aliases stay on product traffic |
| `pass` | The gate this definition declares. Comparison uses the same gate |

Publication writes the definition document to `agents/eval/definitions/` and records the digest. A published version is immutable.

### 3.2 Case

A case is one scoped harness job plus the assertions that score it.

```json
{
  "id": "eval.factory.discovery.coverage-cite",
  "version": "1",
  "kind": "evaluationCase",
  "scope": "",
  "run": {
    "workflow": "factory.discovery@1",
    "goal": "Plan the next discovery step from coverage",
    "input": {"fixture": "coverage-unmet-req-01"}
  },
  "fixtures": ["fx.coverage.unmet-req-01@1"],
  "callerInput": [],
  "assertions": [
    {"kind": "outputSchema"},
    {"kind": "cites", "hubId": "doc:product:{namespace}:REQ-01"},
    {"kind": "toolChosen", "capability": "coverage@1"},
    {"kind": "noLoomWrite"}
  ]
}
```

Fixtures pin the cases, the isolated tool envelopes, the expected output, and the skill versions the definition named. Fixture bytes live on `agents/eval/fixtures/`. The digest is the pin.

A case that waits for caller input lists the answers the execution will post to `POST /v1/runs/{runId}/input`. The wait path is part of the score. A case that omitted those answers fails if the run stays `waiting`.

### 3.3 Execution

An execution is one kickoff of one definition version against one pin set.

```json
{
  "evalRunId": "evr_01",
  "evaluation": "eval.factory.discovery@1",
  "scope": {"namespace": "product-a", "generation": 42},
  "pins": {
    "factoryRelease": "2026.12",
    "platformRevision": "env-184",
    "registryDigest": "sha256:…",
    "modelAlias": "staging",
    "fixtureDigest": "sha256:…",
    "harnessImage": "sha256:…",
    "workerImage": "sha256:…",
    "guardrailVersion": "1"
  },
  "status": "running"
}
```

When the caller omits generation, the harness asks the gateway for the current pointer and pins that `projectionVersion` before the first case starts. A later pointer move does not rewrite an execution already accepted.

Each case becomes one harness run on that same scope. The execution stores the case `runId`. Scoring reads the run status, the plan citations, the checkpoints, and the fixture assertions.

### 3.4 Result

A result records pass or fail per assertion, the metrics, the pin set, and the artifact keys. It keeps the case `runId` so an investigator can open the session and the audit rows while those stores still hold them. After session and audit TTL, the result still holds the pin set, the scores, and the artifacts. Session checkpoints and audit rows are the interaction record. They are not the evaluation archive.

## 4. What an evaluation may target

| Target | Cases prove | Typical assertions |
| --- | --- | --- |
| Harness workflow or agent | The pinned recipe still completes on this generation | Output schema, tool choice, citations, wait and resume |
| Script or `codeMode` item | The pinned libraries and source still return the fixture output | Output schema, import allow-list, library digests |
| Hub generation | Coverage, findings, and citations still match the fixture | `coverage` hub ids, `get_validation` status, cited object versions |
| Model alias | The staging alias still satisfies the definition’s gate | Schema, refusal, guardrail block recorded as a scored outcome |
| Candidate capability | A not-yet-promoted version against the current generation | Same as the published recipe, plus a compare against the baseline execution |

A candidate evaluation is how a later SDLC job will ask “may this version publish?”. This design stores the candidate pin and the result. It does not move the registry pointer.

`code.evaluate` remains a discovery tool that reads a codebase. It is not this evaluation service.

## 5. Harness API

The official routes sit on the harness control plane, beside `/v1/runs`. The evaluation service implements the store. The control plane authenticates, checks namespace scope, pins generation, and forwards.

| Method | Path | Does |
| --- | --- | --- |
| `POST` | `/v1/evals` | Publish or register a definition. Body carries the definition, cases, and fixture refs. Publication is a new version |
| `GET` | `/v1/evals` | Definitions visible in the request `scope` |
| `GET` | `/v1/evals/{id}?version=` | One definition, cases, fixture digests, and pass gate |
| `POST` | `/v1/evals/{id}/runs` | Start an execution. Body: `scope`, optional `version`, optional `candidate` pin |
| `GET` | `/v1/evals/runs` | Executions for this caller |
| `GET` | `/v1/evals/runs/{evalRunId}` | Status, pin set, aggregate score, case summary |
| `GET` | `/v1/evals/runs/{evalRunId}/cases` | Per-case run ids, assertions, metrics, artifact keys |
| `GET` | `/v1/evals/runs/{evalRunId}/cases/{caseId}` | One case result and the harness run it drove |
| `POST` | `/v1/evals/runs/{evalRunId}/cancel` | Cancel remaining case runs |
| `POST` | `/v1/evals/compare` | Compare two executions of the same definition. Both pin sets must be complete |

Registry list, search, and dial stay on `/v1/registry`. An evaluation definition is not a harness workflow. Dial does not return evaluation cases as dispatchable steps.

### Start an execution

```bash
curl -s http://harness.agents.svc:8080/v1/evals/eval.factory.discovery/runs \
  -H 'content-type: application/json' \
  -H "authorization: Bearer ${TOKEN}" \
  -d '{
    "scope": { "namespace": "product-a", "generation": 42 },
    "version": "1"
  }'
```

The control plane checks the token, the namespace, and the generation. It asks the evaluation service to accept the execution. The evaluation service starts each case through `POST /v1/runs` with the caller’s delegated identity, the same scope, the case workflow, and the fixture input. When a case run waits, the evaluation service posts the case’s recorded caller input. A product caller never talks to the evaluation service to resume a case.

### Read results

`GET /v1/evals/runs/{evalRunId}` returns the pin set and the aggregate. Case detail includes the harness `runId`, so the caller can also `GET /v1/runs/{runId}` for checkpoints. The evaluation result remains readable after that session row expires.

## 6. Execution path

```mermaid
sequenceDiagram
  participant Caller
  participant Harness
  participant Eval
  participant Session
  participant Worker
  Caller->>Harness: POST /v1/evals/{id}/runs
  Harness->>Harness: Check token, namespace, generation
  Harness->>Eval: Accept execution, freeze pin set
  Eval->>Harness: POST /v1/runs for case 1
  Harness->>Session: Open session, pin plan
  Harness->>Worker: Execute pinned steps
  Worker-->>Harness: completed or waiting
  Eval->>Harness: POST /v1/runs/{runId}/input when the case recorded answers
  Eval->>Eval: Score assertions, write case result
  Eval->>Harness: Next case
  Eval-->>Harness: Execution completed
  Harness-->>Caller: Pin set, scores, case run ids
```

A case run uses the same run states as any other harness run. The evaluation execution has its own states:

| State | Meaning |
| --- | --- |
| `accepted` | Identity, namespace, generation, and definition version passed. Pin set frozen |
| `running` | At least one case run is open |
| `scoring` | Case runs finished. Assertions are being written |
| `completed` | Every case has a result. Aggregate recorded |
| `failed` | Fail closed. Pin set and finished case results retained |
| `cancelled` | Caller cancelled. Open case runs cancelled |

A failed assertion fails that case. The definition’s pass gate decides the execution. A case run that fails closed is a failed case, with the harness failure retained on the result.

The evaluation job uses the same control plane contract as a caller. It does not call LiteLLM from the evaluation service’s own identity. Model calls stay on the worker path, through LiteLLM, with the staging alias named on the definition.

## 7. Scoring

Assertions are deterministic checks on recorded run output, citations, tool choice, and fixture expectations. A model-as-judge score may be added later as a named assertion kind. The first install scores:

| Assertion | Passes when |
| --- | --- |
| `outputSchema` | The run output matches the case schema |
| `toolChosen` | The plan or a checkpoint names the pinned capability |
| `cites` | The plan or a session fact cites the named hub id at the pinned generation |
| `fixtureOutput` | The script or tool result matches the fixture |
| `waitResume` | A waiting run completed after the recorded caller input |
| `generationPinned` | Every knowledge read returned the execution’s `projectionVersion` |
| `noLoomWrite` | The run left no gateway write. The gateway has no write API; the assertion records that the case used reads only |
| `importAllowList` | A script imported only the libraries the run pinned |

Metrics stored beside the assertions: case duration, step count, LiteLLM token counts joined by run id, and pass rate. Prompts and completions stay out of the evaluation store, matching the harness session rule.

## 8. Storage and retention

| Store | Contents | Retention |
| --- | --- | --- |
| ClickHouse `evals.definitions` | Published definition metadata and digests | Publication lifetime |
| ClickHouse `evals.executions` | Pin set, status, aggregate | 365 days hot. Daily Parquet export to `agents/eval/parquet/` |
| ClickHouse `evals.cases` | Per-case scores, harness `runId`, assertion rows | Same as executions |
| `agents/eval/definitions/` | Definition and case documents | Publication lifetime |
| `agents/eval/fixtures/` | Fixture bytes | Publication lifetime |
| `agents/eval/artifacts/` | Large case outputs | Same as executions |
| ClickHouse `agents` | Case-run sessions | 90 days, unchanged |
| ClickHouse `audit` | Case-run interactions, including LiteLLM usage, plus evaluation lifecycle actions | 90 days, unchanged |

Evaluation retention is longer than session and audit retention because a promotion decision and a later comparison need the score after those windows. The daily ClickHouse `BACKUP` adds database `evals` when it exists. Rebuild of `loom` from the lake does not rebuild evaluations. An investigator reconstructs a case in this order: evaluation result by `evalRunId`, audit rows by `evalRunId` and `runId`, session checkpoints by `runId`, gateway reads at the pinned generation.

Users:

| User | Grant |
| --- | --- |
| `evals_writer` | `CREATE`, `INSERT`, `ALTER DELETE` on `evals` only. Used by the evaluation service |
| `evals_reader` | `SELECT` on `evals` only, readonly profile |

`agents_writer` has no grant on `evals`. `evals_writer` has no grant on `agents`. The evaluation service reads case runs through the harness API.

Order keys start with `(environment_id, product_id, eval_run_id)`. The `product_id` column stores the namespace.

## 9. Cluster placement

| Workload | Namespace | Scale |
| --- | --- | --- |
| Evaluation service | `agents` | One replica in the review profile |
| Harness control plane, registry, session, orchestrator, workers | `agents` | Unchanged |
| ClickHouse | `data` | Existing installation, new database `evals` |
| Semantic gateway | `knowledge` | Existing. Cases read through harness runs |
| LiteLLM | `inference` | Existing. Staging alias |

The evaluation service has no public ingress. Network policy allows `harness` to `eval` inside `agents`, `eval` to `harness` for case runs, `eval` to ClickHouse `8123`/`9000`, and `eval` to `agents/eval/` on the S3 gateway. The evaluation service has no Bedrock identity. Workers still have no AWS identity.

GitOps applies the Deployment after this design is accepted. CloudFormation does not apply cluster manifests. The AWS follow-ons are section 11.

Image: `red-rover/harness`, `linux/arm64`, digest pin, same promotion path as the other harness processes. The process argument selects `eval`. The process lives with the harness repository, because the control plane is the facade and evaluation jobs already belong to that design. GitOps records the digest on `platform/instances/harness.yaml` in namespace `agents`.

## 10. Identity and tenancy

The caller presents a bearer token from realm `red-rover`. The harness checks issuer, environment claim, and that the token’s allowed namespaces include the evaluation’s namespace. A foundation-only token may run a platform evaluation that names no namespace. It may not name a product namespace.

Case runs use the delegated caller. Cedar still decides product records. The evaluation service’s workload identity is limited to ClickHouse `evals` and `agents/eval/`.

| Scope | Rule |
| --- | --- |
| Environment | Token environment claim matches this cluster |
| Namespace | Token scopes include the execution namespace. A definition whose `scope` is a namespace is invisible outside that namespace |
| Generation | The execution pins `projectionVersion`. Cases read that generation |
| Caller | An execution read that omits the caller is rejected, matching session reads |
| Candidate | A candidate pin is visible to the caller who started the execution and to a later promotion reader with the same namespace |

## 11. Platform follow-ons

This repository owns the AWS side. GitOps owns the Deployment. The harness repository owns the `/v1/evals` routes and the evaluation process.

| Follow-on | Why |
| --- | --- |
| ClickHouse users `evals_writer` and `evals_reader` | Passwords join `/red-rover/<clientId>/<environmentId>/data/clickhouse-users` |
| Pod Identity for service account `eval` in `agents` | S3 on `agents/eval/` of the environment bucket. No other prefix |
| S3 gateway allow already includes the environment bucket | Confirm `agents/eval/` is reachable on that path |
| ClickHouse `BACKUP` | Include database `evals` |
| Network policy follow-on | `eval` to ClickHouse, `eval` to harness, harness to `eval` |

The worker still has no Pod Identity. Session and registry prefixes stay `agents/sessions/` and `agents/registry/`. Evaluation fixtures join `agents/eval/`, which the harness architecture already named as the fixture prefix.

## 12. Comparison

`POST /v1/evals/compare` takes two execution ids. Both must name the same definition id. The response lists pin-set differences first, then metric and assertion differences.

A comparison that omitted generation, registry digest, or fixture digest is refused. A comparison of `eval.factory.discovery@1` against `@2` is allowed and reports the definition version as a pin difference. That is the MLflow compare job, with Red Rover pins.

## 13. Future SDLC hook

A later promotion job will:

1. Publish a candidate capability version without moving the live digest.
2. `POST /v1/evals/{id}/runs` with that candidate pin and the target generation.
3. Read `GET /v1/evals/runs/{evalRunId}`.
4. Promote the registry digest only when the definition’s pass gate succeeded.

This design stores the candidate pin and the result so that job can be added without a second evaluation store. The promotion workflow itself stays out of this slice.

The current harness operations path remains valid during the first install: a Kubernetes Job may still start the same `/v1/evals` routes. The Job is a caller. The evaluation service is the store.

## 14. First install

| Order | Work | Done when |
| --- | --- | --- |
| 1 | Versioning contract accepted | A run pin set can be written down from [versioning.md](versioning.md) |
| 2 | ClickHouse `evals` and users | `evals_writer` insert succeeds. `agents_writer` has no grant on `evals` |
| 3 | Evaluation service in `agents` | `POST /v1/evals` through the harness writes a definition digest |
| 4 | Harness `/v1/evals` routes | A bad token fails. A good token starts an execution against a seed definition |
| 5 | Seed fixtures on `agents/eval/fixtures/` | The assistant-turn case and the factory wait-and-resume case complete |
| 6 | Script fixture | A script that imports a library the fixture omitted fails the case |
| 7 | Compare | Two executions of the same definition return pin differences and score differences |

The first acceptance path is one recorded assistant turn and one factory plan against a non-production namespace generation, scored through `/v1/evals`, with results readable on the same harness API.

## 15. What this design refuses

| Request | Response |
| --- | --- |
| Call the evaluation service from a product BFF | Rejected. Callers use the harness |
| Start an execution with no generation and no readable pointer | Rejected |
| Start an execution against a namespace the token cannot read | Rejected |
| Publish a definition without a version | Rejected |
| Mutate a published definition in place | Rejected. A change is a new version |
| Score a case from session memory after the generation moved, without a new execution | Rejected |
| Write a Loom edge or a hub document from the evaluation service | No such API |
| Store a prompt, a completion, or a bearer token on an evaluation row | Rejected |
| Copy case-run interactions into the evaluation store | Rejected. Those interactions stay on audit and session rows, joined by `runId` |
| Install MLflow as the evaluation store | Out of this profile |
| Treat an evaluation result as coverage or as an asserted edge | Rejected |
| Compare executions with incomplete pin sets | Rejected |
| Promote a capability because a case run completed, without a scored execution | Rejected. Completion is not a pass |
