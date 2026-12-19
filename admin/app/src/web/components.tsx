import { useState } from "react";
import type { ChangeRow, LogLine } from "../shared/model";

export type Action = (action: string, payload?: Record<string, unknown>) => void | Promise<boolean | void>;

type Step = { id: string; label: string; state: string; detail: string };
type EnvironmentRow = {
  entityId: string;
  accountName: string;
  clientId: string;
  environmentId: string;
  status: string;
  accountId: string | null;
};

export function LandingStatus({
  phase,
  error,
  rootId,
  baselineVersion,
  accountFactoryTarget,
  productId,
  artifactId,
  pathId,
  onAction,
}: {
  phase: string;
  error: string | null;
  rootId: string | null;
  baselineVersion: string | null;
  accountFactoryTarget: string | null;
  productId: string | null;
  artifactId: string | null;
  pathId: string | null;
  onAction: Action;
}) {
  return (
    <section className="panel">
      <h2>Customers OU</h2>
      <p className="hint">Resolve the landing zone, register Customers once, and read Account Factory. Later environments reuse this OU.</p>
      <button className="btn primary" type="button" disabled={phase === "running"} onClick={() => onAction("prepareLanding")}>
        {phase === "running" ? "Reading landing zone…" : phase === "ready" ? "Refresh landing zone" : "Prepare Customers"}
      </button>
      {error ? <p className="banner" data-tone="error">{error}</p> : null}
      {phase === "ready" ? (
        <dl className="facts">
          <div><dt>Root</dt><dd>{rootId}</dd></div>
          <div><dt>Baseline</dt><dd>{baselineVersion}</dd></div>
          <div><dt>Account Factory target</dt><dd>{accountFactoryTarget}</dd></div>
          <div><dt>Product</dt><dd>{productId}</dd></div>
          <div><dt>Artifact</dt><dd>{artifactId}</dd></div>
          <div><dt>Path</dt><dd>{pathId}</dd></div>
        </dl>
      ) : null}
    </section>
  );
}

export function EnvironmentRequest({
  landingReady,
  environments,
  selectedId,
  onAction,
}: {
  landingReady: boolean;
  environments: EnvironmentRow[];
  selectedId: string | null;
  onAction: Action;
}) {
  const [clientId, setClientId] = useState("acme");
  const [environmentId, setEnvironmentId] = useState("primary");
  const [accountEmail, setAccountEmail] = useState("aws-acme-primary@example.com");
  const [ssoUserEmail, setSsoUserEmail] = useState("cloud-owner@example.com");
  const [ssoUserFirstName, setSsoUserFirstName] = useState("Cloud");
  const [ssoUserLastName, setSsoUserLastName] = useState("Owner");
  const [solutions, setSolutions] = useState<string[]>(["network", "eks"]);

  function toggle(solution: string) {
    setSolutions((current) => (current.includes(solution) ? current.filter((item) => item !== solution) : [...current, solution]));
  }

  return (
    <section className="panel">
      <h2>Vend an account</h2>
      <p className="hint">
        Environment name is <em>primary</em> or <em>eu</em>, not a stage. The break-glass user is a Red Rover operator. Leave solutions empty to keep the account at the baseline.
      </p>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          onAction("vendEnvironment", {
            clientId,
            environmentId,
            accountEmail,
            ssoUserEmail,
            ssoUserFirstName,
            ssoUserLastName,
            solutions,
          });
        }}
      >
        <div className="grid-2">
          <label>Client id<input value={clientId} onChange={(event) => setClientId(event.target.value)} /></label>
          <label>Environment name<input value={environmentId} onChange={(event) => setEnvironmentId(event.target.value)} /></label>
        </div>
        <label>Account email<input value={accountEmail} onChange={(event) => setAccountEmail(event.target.value)} /></label>
        <label>Break-glass email<input value={ssoUserEmail} onChange={(event) => setSsoUserEmail(event.target.value)} /></label>
        <div className="grid-2">
          <label>First name<input value={ssoUserFirstName} onChange={(event) => setSsoUserFirstName(event.target.value)} /></label>
          <label>Last name<input value={ssoUserLastName} onChange={(event) => setSsoUserLastName(event.target.value)} /></label>
        </div>
        <div className="checks">
          {["network", "edge", "eks", "bedrock"].map((solution) => (
            <label key={solution}>
              <input type="checkbox" checked={solutions.includes(solution)} onChange={() => toggle(solution)} />
              {solution}
            </label>
          ))}
        </div>
        <button className="btn primary" type="submit" disabled={!landingReady}>Vend account</button>
      </form>
      {environments.length > 0 ? (
        <div className="list">
          {environments.map((item) => (
            <button
              key={item.entityId}
              type="button"
              aria-current={item.entityId === selectedId}
              onClick={() => onAction("selectEnvironment", { entityId: item.entityId })}
            >
              <span>{item.accountName}</span>
              <Badge state={item.status} />
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

export function StepRail({ steps }: { steps: Step[] }) {
  return (
    <section className="panel" aria-live="polite">
      <h2>Runbook</h2>
      <p className="hint">The customer-environment instruction, in order. The OU steps stay done for the next account.</p>
      <ol className="rail">
        {steps.map((step, index) => (
          <li key={step.id} data-state={step.state}>
            <span>{String(index + 1).padStart(2, "0")}</span>
            <div>
              <b>{step.label}</b>
              <small>{step.state === "waiting" ? step.detail : `${labelFor(step.state)} · ${step.detail}`}</small>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function HandoffRecord(props: {
  empty?: boolean;
  entityId?: string;
  accountId?: string | null;
  region?: string;
  recovery?: string;
  catalogRoleArn?: string | null;
  solutions?: string[];
  clientId?: string;
  environmentId?: string;
  operatorsAssigned?: boolean;
  canAcknowledge?: boolean;
  canDeployRole?: boolean;
  status?: string;
  error?: string | null;
  onAction: Action;
}) {
  if (props.empty || !props.entityId) {
    return (
      <section className="panel">
        <h2>Handoff</h2>
        <p className="hint">Account id, Region, recovery, catalog role, and solutions. The foundation-proof role is not this role.</p>
      </section>
    );
  }
  return (
    <section className="panel">
      <h2>Handoff</h2>
      <p className="hint">Recovery stays <em>az</em>. The catalog role is RedRoverTenantPlatformExecution, deployed in the new account.</p>
      {props.error ? <p className="banner" data-tone="error">{props.error}</p> : null}
      <dl className="record">
        <div><dt>Account ID</dt><dd>{props.accountId || "Waiting"}</dd></div>
        <div><dt>Region</dt><dd>{props.region}</dd></div>
        <div><dt>Recovery</dt><dd>{props.recovery}</dd></div>
        <div><dt>Client</dt><dd>{props.clientId}</dd></div>
        <div><dt>Environment</dt><dd>{props.environmentId}</dd></div>
        <div><dt>Solutions</dt><dd>{props.solutions?.length ? props.solutions.join(", ") : "baseline only"}</dd></div>
        <div><dt>Execution role</dt><dd>{props.catalogRoleArn || "Not deployed"}</dd></div>
      </dl>
      <div className="actions">
        <button className="btn" type="button" disabled={!props.canAcknowledge} onClick={() => props.onAction("acknowledgeOperators", { entityId: props.entityId })}>
          {props.operatorsAssigned ? "Operators recorded" : "Record operator assignment"}
        </button>
        <button className="btn primary" type="button" disabled={!props.canDeployRole} onClick={() => props.onAction("deployCatalogRole", { entityId: props.entityId })}>
          Deploy catalog role
        </button>
      </div>
    </section>
  );
}

export function ReleasePublisher({
  releases,
  onAction,
}: {
  releases: { version: string; bucket: string; rootTemplateUrl: string; proofTemplateUrl: string }[];
  onAction: Action;
}) {
  const [bucket, setBucket] = useState(releases[0]?.bucket || "red-rover-releases");
  const [version, setVersion] = useState("0.1.0");
  return (
    <section className="panel">
      <h2>Publish the proof</h2>
      <p className="hint">
        Uploads the root and nested proof templates. A version other than 0.1.0 changes the marker on the uploaded object. The runbook file stays 0.1.0.
      </p>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          onAction("publishRelease", { bucket, version });
        }}
      >
        <div className="grid-2">
          <label>Release bucket<input value={bucket} onChange={(event) => setBucket(event.target.value)} /></label>
          <label>Version<input value={version} onChange={(event) => setVersion(event.target.value)} /></label>
        </div>
        <button className="btn primary" type="submit">Publish release</button>
      </form>
      {releases.map((release) => (
        <dl className="facts" key={release.version}>
          <div><dt>{release.version} root</dt><dd>{release.rootTemplateUrl}</dd></div>
          <div><dt>{release.version} proof</dt><dd>{release.proofTemplateUrl}</dd></div>
        </dl>
      ))}
    </section>
  );
}

type InstallView = {
  accountId: string | null;
  ownedProfile: string;
  phase: string;
  releaseReadable: boolean;
  executionRoleArn: string | null;
  marker: string | null;
  stackId: string | null;
  changeSetName: string | null;
  changeSetType: string | null;
  changes: ChangeRow[];
  error: string | null;
  history: { version: string; stackId: string }[];
};

export function ProofPath({
  path,
  title,
  copy,
  install,
  environments,
  releases,
  onAction,
}: {
  path: "customer-environment" | "customer-owned";
  title: string;
  copy: string;
  install: InstallView;
  environments: { entityId: string; accountName: string; accountId: string | null }[];
  releases: string[];
  onAction: Action;
}) {
  const [entityId, setEntityId] = useState(environments[0]?.entityId || "");
  const [profile, setProfile] = useState(install.ownedProfile || "customer-owned");
  const [version, setVersion] = useState(releases[0] || "0.1.0");
  const [reviewed, setReviewed] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const busy = ["reading-account", "deploying-role", "creating-change-set", "executing", "deleting"].includes(install.phase);

  return (
    <section className="panel">
      <h2>{title}</h2>
      <p className="hint">{copy}</p>
      <p><Badge state={install.phase} /></p>
      {install.error ? <p className="banner" data-tone="error">{install.error}</p> : null}
      {path === "customer-environment" ? (
        <div className="actions">
          <label>
            Vended account
            <select value={entityId} onChange={(event) => setEntityId(event.target.value)}>
              <option value="">Select</option>
              {environments.map((item) => (
                <option key={item.entityId} value={item.entityId}>{item.accountName} · {item.accountId}</option>
              ))}
            </select>
          </label>
          <button className="btn" type="button" disabled={!entityId || busy} onClick={() => onAction("selectVendedAccount", { entityId })}>
            Use this account
          </button>
        </div>
      ) : (
        <form
          className="actions"
          onSubmit={(event) => {
            event.preventDefault();
            onAction("readOwnedAccount", { profile });
          }}
        >
          <label>
            AWS profile
            <input value={profile} onChange={(event) => setProfile(event.target.value)} />
          </label>
          <button className="btn" type="submit" disabled={busy}>Read account</button>
        </form>
      )}
      <dl className="facts">
        <div><dt>Account</dt><dd>{install.accountId || "Not chosen"}</dd></div>
        <div><dt>Foundation role</dt><dd>{install.executionRoleArn || "Not deployed"}</dd></div>
        <div><dt>Marker</dt><dd>{install.marker || "None"}</dd></div>
        <div><dt>Stack</dt><dd>{install.stackId || "None"}</dd></div>
      </dl>
      <div className="actions">
        <button className="btn" type="button" disabled={!install.accountId || busy} onClick={() => onAction("deployFoundationRole", { path })}>
          Deploy execution role
        </button>
        <button className="btn" type="button" disabled={!install.executionRoleArn || install.releaseReadable || busy} onClick={() => onAction("confirmReleaseRead", { path })}>
          {install.releaseReadable ? "Release read confirmed" : "Confirm release read"}
        </button>
      </div>
      <p className="hint">The execution role template does not grant s3:GetObject. Confirm the account can read the release prefix before the change set.</p>
      <div className="actions">
        <label>
          Release
          <select value={version} onChange={(event) => setVersion(event.target.value)}>
            {(releases.length ? releases : ["0.1.0"]).map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <button
          className="btn primary"
          type="button"
          disabled={!install.releaseReadable || busy || releases.length === 0}
          onClick={() => {
            setReviewed(false);
            onAction("openChangeSet", { path, version });
          }}
        >
          {install.marker ? "Create upgrade change set" : "Create install change set"}
        </button>
      </div>
      {install.phase === "change-set-ready" ? (
        <>
          <p className="hint">{install.changeSetType} change set {install.changeSetName}. Review it, then execute.</p>
          <ul className="changes">
            {install.changes.map((change) => (
              <li key={`${change.action}-${change.logicalId}`}>
                <b>{change.action}</b>
                <span>{change.resourceType} {change.logicalId}</span>
              </li>
            ))}
          </ul>
          <label className="confirm">
            <input type="checkbox" checked={reviewed} onChange={(event) => setReviewed(event.target.checked)} />
            I reviewed this change set
          </label>
          <button className="btn primary" type="button" disabled={!reviewed || busy} onClick={() => onAction("executeChangeSet", { path })}>
            Execute change set
          </button>
        </>
      ) : null}
      {install.history.length > 0 ? (
        <dl className="facts">
          {install.history.map((item) => (
            <div key={item.version}><dt>Stack {item.version}</dt><dd>{item.stackId}</dd></div>
          ))}
        </dl>
      ) : null}
      <div className="actions">
        <button
          className="btn"
          type="button"
          disabled={busy || !["installed", "failed", "change-set-ready"].includes(install.phase)}
          onClick={() => {
            if (!confirmDelete) {
              setConfirmDelete(true);
              return;
            }
            onAction("deleteProof", { path });
            setConfirmDelete(false);
          }}
        >
          {confirmDelete ? "Delete red-rover-foundation" : "Tear down proof stack"}
        </button>
      </div>
    </section>
  );
}

export function AcceptanceRecord(props: {
  releaseBucket: string | null;
  vendedAccountId: string | null;
  ownedAccountId: string | null;
  vendedStack010: string | null;
  vendedStack020: string | null;
  ownedStack010: string | null;
  ownedStack020: string | null;
  roleName: string;
  proved: boolean;
  upgraded: boolean;
  tornDown: boolean;
  ouRemains: boolean;
}) {
  return (
    <section className="panel">
      <h2>Acceptance record</h2>
      <p className="hint">The installation boundary is proved when both paths show the same release and different stack ids. Tear-down leaves the account in Customers.</p>
      <dl className="record">
        <div><dt>Release bucket</dt><dd>{props.releaseBucket || "Not published"}</dd></div>
        <div><dt>Vended account</dt><dd>{props.vendedAccountId || "—"}</dd></div>
        <div><dt>Vended stack 0.1.0</dt><dd>{props.vendedStack010 || "—"}</dd></div>
        <div><dt>Vended stack 0.2.0</dt><dd>{props.vendedStack020 || "—"}</dd></div>
        <div><dt>Owned account</dt><dd>{props.ownedAccountId || "—"}</dd></div>
        <div><dt>Owned stack 0.1.0</dt><dd>{props.ownedStack010 || "—"}</dd></div>
        <div><dt>Owned stack 0.2.0</dt><dd>{props.ownedStack020 || "—"}</dd></div>
        <div><dt>Execution role</dt><dd>{props.roleName}</dd></div>
      </dl>
      <div className="actions">
        <Badge state={props.proved ? "done" : "waiting"} label={props.proved ? "0.1.0 proved" : "0.1.0 open"} />
        <Badge state={props.upgraded ? "done" : "waiting"} label={props.upgraded ? "0.2.0 upgraded" : "0.2.0 open"} />
        <Badge state={props.tornDown && props.ouRemains ? "done" : "waiting"} label={props.tornDown ? "Proof stacks deleted" : "Stacks present"} />
      </div>
    </section>
  );
}

export function ActivityLog({ lines }: { lines: LogLine[] }) {
  return (
    <section className="panel">
      <h2>Activity</h2>
      {lines.length === 0 ? <p className="hint">AWS calls land here. Rehearsal lists the same operations and does not send them.</p> : null}
      <ul className="log">
        {lines.map((line) => (
          <li key={`${line.at}-${line.message}`} data-level={line.level}>
            <time dateTime={line.at}>{line.at.slice(11, 19)}</time>
            <span>{line.message}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Badge({ state, label }: { state: string; label?: string }) {
  return <span className="badge" data-state={state}>{label || labelFor(state)}</span>;
}

function labelFor(state: string): string {
  switch (state) {
    case "done":
    case "ready":
      return "Ready";
    case "running":
    case "vending":
      return "Running";
    case "failed":
      return "Failed";
    case "tagged":
      return "Tagged";
    case "installed":
      return "Installed";
    case "deleted":
      return "Deleted";
    case "change-set-ready":
      return "Review";
    case "role-ready":
      return "Role ready";
    case "executing":
    case "deploying-role":
    case "creating-change-set":
    case "deleting":
    case "reading-account":
      return "Running";
    default:
      return "Waiting";
  }
}
