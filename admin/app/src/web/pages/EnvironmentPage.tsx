import { useEffect, useState, type CSSProperties } from "react";
import type { ExperienceDocument, LogLine } from "../../shared/model";
import { ActivityLog, type Action } from "../components";

type NodeState = "idle" | "live" | "done";

type AccountRow = {
  entityId: string;
  accountName: string;
  accountEmail: string;
  clientId: string;
  environmentId: string;
  status: string;
  accountId: string | null;
  solutions: string[];
  operatorsAssigned: boolean;
  catalogRoleArn: string | null;
  catalogDeploying: boolean;
  parentOuId: string | null;
  error: string | null;
  ssoUserEmail: string;
  ssoUserFirstName: string;
  ssoUserLastName: string;
  createdAt: string;
};

type Landing = {
  phase: string;
  error: string | null;
  rootId: string | null;
  baselineVersion: string | null;
  accountFactoryTarget: string | null;
  productId: string | null;
  artifactId: string | null;
  pathId: string | null;
};

type Draft = {
  clientId: string;
  environmentId: string;
  accountEmail: string;
  ssoUserEmail: string;
  ssoUserFirstName: string;
  ssoUserLastName: string;
  solutions: string[];
};

const STEPS = [
  { id: "home", title: "Customers home" },
  { id: "client", title: "Client" },
  { id: "mailbox", title: "Mailbox" },
  { id: "breakglass", title: "Break-glass" },
  { id: "solutions", title: "Solutions" },
  { id: "vend", title: "Vend" },
  { id: "operators", title: "Operators" },
  { id: "role", title: "Catalog role" },
] as const;

const SOLUTION_COPY: Record<string, { title: string; copy: string }> = {
  network: { title: "Network", copy: "The VPC and paths this environment will use." },
  edge: { title: "Edge", copy: "The gateway in front of the environment." },
  eks: { title: "EKS", copy: "The cluster that will run the tenant platform." },
  bedrock: { title: "Bedrock", copy: "Private runtime and control-plane endpoints. Needs network and EKS." },
};

const TEMPLATE_NAME = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/;
const EMAIL = /^[^\s@]+@[^\s@]+$/;

export function EnvironmentPage({ document, onAction }: { document: ExperienceDocument; onAction: Action }) {
  const landing = document.slots.landing.props as Landing;
  const request = document.slots.request.props as { landingReady: boolean; environments: AccountRow[] };
  const activity = document.slots.activity.props as { lines: LogLine[] };
  const accounts = request.environments;
  const [mode, setMode] = useState<"directory" | "wizard">("directory");
  const [step, setStep] = useState(0);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const [pending, setPending] = useState<"landing" | "vend" | "role" | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const focus = accounts.find((item) => item.entityId === focusId) || null;
  const landingReady = request.landingReady;
  const locked = Boolean(focus && focus.status !== "failed");

  useEffect(() => {
    if (pending === "landing" && (landingReady || landing.phase === "failed")) setPending(null);
    if (pending === "vend" && focus && focus.status !== "vending") setPending(null);
    if (pending === "role" && focus && (focus.catalogRoleArn || (focus.error && !focus.catalogDeploying))) setPending(null);
  }, [pending, landingReady, landing.phase, focus]);

  function startVend() {
    setDraft(emptyDraft());
    setFocusId(null);
    setStep(0);
    setFieldError(null);
    setPending(null);
    setMode("wizard");
    onAction("selectEnvironment", { entityId: "" });
  }

  function openAccount(row: AccountRow) {
    setDraft(draftFrom(row));
    setFocusId(row.entityId);
    setStep(resumeStep(row));
    setFieldError(null);
    setPending(null);
    setMode("wizard");
    onAction("selectEnvironment", { entityId: row.entityId });
  }

  function backToDirectory() {
    setMode("directory");
    setFieldError(null);
  }

  async function prepare() {
    setFieldError(null);
    setPending("landing");
    await onAction("prepareLanding");
  }

  async function vend() {
    const problem = validateDraft(draft);
    if (problem) {
      setFieldError(problem);
      setStep(stepForProblem(problem));
      return;
    }
    setFieldError(null);
    setFocusId(`env_${draft.clientId.trim().toLowerCase()}_${draft.environmentId.trim().toLowerCase()}`);
    setPending("vend");
    await onAction("vendEnvironment", { ...draft });
  }

  async function recordOperators() {
    if (!focus) return;
    setFieldError(null);
    await onAction("acknowledgeOperators", { entityId: focus.entityId });
  }

  async function deployRole() {
    if (!focus) return;
    setFieldError(null);
    setPending("role");
    await onAction("deployCatalogRole", { entityId: focus.entityId });
  }

  if (mode === "directory") {
    return (
      <Directory
        accounts={accounts}
        landing={landing}
        landingReady={landingReady}
        region={document.region}
        query={query}
        onQuery={setQuery}
        onVend={startVend}
        onOpen={openAccount}
        lines={activity.lines}
      />
    );
  }

  return (
    <Wizard
      step={step}
      draft={draft}
      focus={focus}
      landing={landing}
      landingReady={landingReady}
      locked={locked}
      pending={pending}
      fieldError={fieldError}
      lines={activity.lines}
      onDraft={(patch) => {
        setDraft((current) => ({ ...current, ...patch }));
        setFieldError(null);
      }}
      onStep={(next) => {
        setFieldError(null);
        setStep(next);
      }}
      onBack={backToDirectory}
      onPrepare={prepare}
      onVend={vend}
      onOperators={recordOperators}
      onRole={deployRole}
    />
  );
}

function Directory({
  accounts,
  landing,
  landingReady,
  region,
  query,
  onQuery,
  onVend,
  onOpen,
  lines,
}: {
  accounts: AccountRow[];
  landing: Landing;
  landingReady: boolean;
  region: string;
  query: string;
  onQuery: (value: string) => void;
  onVend: () => void;
  onOpen: (row: AccountRow) => void;
  lines: LogLine[];
}) {
  const needle = query.trim().toLowerCase();
  const visible = accounts.filter((row) => {
    if (!needle) return true;
    return [row.accountName, row.accountEmail, row.clientId, row.environmentId, row.accountId || ""].some((value) =>
      value.toLowerCase().includes(needle),
    );
  });
  const complete = accounts.filter((row) => row.catalogRoleArn).length;
  const failed = accounts.filter((row) => row.status === "failed").length;
  const settingUp = accounts.length - complete - failed;

  return (
    <>
      <header className="directory-head">
        <div>
          <p className="kicker">Environments</p>
          <h1>Customer <em>accounts</em>.</h1>
          <p className="lede">Each row is one environment in the Customers OU. Open it to finish setup, or vend another.</p>
        </div>
        <button className="btn primary" type="button" onClick={onVend}>Vend account</button>
      </header>

      <div className="ou-strip" data-ready={landingReady ? "true" : "false"}>
        <div>
          <b>{landingReady ? "Customers is ready" : "Customers is not registered"}</b>
          <span>
            {landingReady
              ? `${landing.accountFactoryTarget} · ${region} · baseline ${landing.baselineVersion}`
              : `${region}. The first vend registers this OU once, then reuses it.`}
          </span>
        </div>
        {landing.error ? <span className="strip-error">{landing.error}</span> : null}
      </div>

      {accounts.length > 0 ? (
        <div className="metrics" aria-label="Account summary">
          <div className="metric"><b>{accounts.length}</b><span>{accounts.length === 1 ? "Account" : "Accounts"}</span></div>
          <div className="metric"><b>{complete}</b><span>Ready to hand off</span></div>
          <div className="metric"><b>{settingUp}</b><span>Still setting up</span></div>
          <div className="metric"><b>{failed}</b><span>Failed</span></div>
        </div>
      ) : null}

      <div className="toolbar">
        <label>
          Find an account
          <input
            value={query}
            placeholder="Name, client, or account id"
            onChange={(event) => onQuery(event.target.value)}
          />
        </label>
        <span className="hint toolbar-count">{visible.length} shown</span>
      </div>

      {accounts.length === 0 ? (
        <section className="empty-roster">
          <h2>No accounts yet</h2>
          <p>Vending walks through the Customers home, the client, the mailbox, the break-glass operator, and the solutions. The account, its tags, operator access, and catalog role connect after that.</p>
          <button className="btn primary" type="button" onClick={onVend}>Vend the first account</button>
        </section>
      ) : (
        <div className="table-scroll">
          <table className="account-table">
            <thead>
              <tr>
                <th>Account</th>
                <th>Client</th>
                <th>Environment</th>
                <th>Account ID</th>
                <th>Solutions</th>
                <th>Setup</th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={6} className="empty-cell">Nothing matches {query}.</td>
                </tr>
              ) : visible.map((row) => {
                const setup = setupOf(row);
                return (
                  <tr key={row.entityId}>
                    <td>
                      <button type="button" className="account-open" onClick={() => onOpen(row)}>
                        <span className="account-name">{row.accountName}</span>
                        <span className="account-mail">{row.accountEmail}</span>
                      </button>
                    </td>
                    <td>{row.clientId}</td>
                    <td>{row.environmentId}</td>
                    <td className="mono">{row.accountId || "—"}</td>
                    <td>
                      <span className="pills">
                        {row.solutions.length === 0 ? <span className="pill">Baseline</span> : row.solutions.map((item) => <span className="pill" key={item}>{item}</span>)}
                      </span>
                    </td>
                    <td>
                      <span className="meter" aria-hidden="true">
                        {[0, 1, 2, 3].map((index) => <i key={index} data-on={index < setup.done ? "true" : "false"} />)}
                      </span>
                      <span className="badge" data-state={setup.state}>{setup.label}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <details className="fold">
        <summary>Activity</summary>
        <ActivityLog lines={lines} />
      </details>
    </>
  );
}

function Wizard({
  step,
  draft,
  focus,
  landing,
  landingReady,
  locked,
  pending,
  fieldError,
  lines,
  onDraft,
  onStep,
  onBack,
  onPrepare,
  onVend,
  onOperators,
  onRole,
}: {
  step: number;
  draft: Draft;
  focus: AccountRow | null;
  landing: Landing;
  landingReady: boolean;
  locked: boolean;
  pending: "landing" | "vend" | "role" | null;
  fieldError: string | null;
  lines: LogLine[];
  onDraft: (patch: Partial<Draft>) => void;
  onStep: (next: number) => void;
  onBack: () => void;
  onPrepare: () => Promise<void>;
  onVend: () => Promise<void>;
  onOperators: () => Promise<void>;
  onRole: () => Promise<void>;
}) {
  const [shown, setShown] = useState(prefersReducedMotion());
  useEffect(() => {
    if (shown) return;
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, [shown]);

  const accountName = slugPair(draft) ? `${draft.clientId.trim().toLowerCase()}-${draft.environmentId.trim().toLowerCase()}` : focus?.accountName || "";
  const suggestedEmail = slugPair(draft) ? `aws-${draft.clientId.trim().toLowerCase()}-${draft.environmentId.trim().toLowerCase()}@example.com` : "";
  const vending = pending === "vend" || focus?.status === "vending";
  const tagged = focus?.status === "tagged" || focus?.status === "ready";
  const landingRunning = pending === "landing" || landing.phase === "running";
  const roleRunning = pending === "role" || Boolean(focus?.catalogDeploying);
  const latest = focus ? lines.find((line) => line.step === focus.entityId) : undefined;

  const wire = {
    landing: stage(shown, landingReady, landingRunning),
    ou: stage(shown, Boolean(landing.accountFactoryTarget), landingRunning),
    factory: stage(shown, Boolean(landing.productId), landingRunning),
    account: stage(shown, Boolean(focus?.accountId), vending),
    tags: stage(shown, tagged, vending && !tagged),
    operators: stage(shown, Boolean(focus?.operatorsAssigned), step === 6 && tagged && !focus?.operatorsAssigned),
    role: stage(shown, Boolean(focus?.catalogRoleArn), roleRunning),
  };

  function goNext() {
    if (step === 1 && !slugPair(draft)) return;
    if (step === 2 && !EMAIL.test(draft.accountEmail.trim())) return;
    if (step === 3 && !breakGlassReady(draft)) return;
    onStep(Math.min(step + 1, STEPS.length - 1));
  }

  const nextDisabled =
    (step === 1 && !slugPair(draft)) ||
    (step === 2 && !EMAIL.test(draft.accountEmail.trim())) ||
    (step === 3 && !breakGlassReady(draft));

  return (
    <div className="wizard-screen">
      <div className="wizard-top">
        <button className="btn" type="button" onClick={onBack}>All accounts</button>
        <p className="kicker">Step {step + 1} of {STEPS.length}</p>
      </div>
      <div className="wizard">
        <ol className="steps" aria-label="Account setup">
          {STEPS.map((item, index) => {
            const state = index < step ? "done" : index === step ? "current" : "upcoming";
            return (
              <li key={item.id} data-state={state}>
                <button type="button" disabled={index > step} onClick={() => onStep(index)}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  {item.title}
                </button>
              </li>
            );
          })}
        </ol>

        <section className="prompt" aria-live="polite">
          {fieldError ? <p className="banner" data-tone="error" role="alert">{fieldError}</p> : null}
          {step === 0 ? <HomeStep landing={landing} landingReady={landingReady} running={landingRunning} onPrepare={onPrepare} onContinue={() => onStep(1)} /> : null}
          {step === 1 ? (
            <ClientStep draft={draft} accountName={accountName} locked={locked} onDraft={onDraft} />
          ) : null}
          {step === 2 ? (
            <MailboxStep draft={draft} suggestion={suggestedEmail} locked={locked} onDraft={onDraft} />
          ) : null}
          {step === 3 ? <BreakGlassStep draft={draft} locked={locked} onDraft={onDraft} /> : null}
          {step === 4 ? <SolutionsStep draft={draft} locked={locked} onDraft={onDraft} /> : null}
          {step === 5 ? (
            <VendStep
              draft={draft}
              accountName={accountName}
              focus={focus}
              vending={vending}
              tagged={tagged}
              latest={latest?.message || null}
              onVend={onVend}
            />
          ) : null}
          {step === 6 ? <OperatorsStep focus={focus} onRecord={onOperators} /> : null}
          {step === 7 ? <RoleStep focus={focus} running={roleRunning} onDeploy={onRole} onDone={onBack} /> : null}

          {step > 0 && step < 5 ? (
            <div className="prompt-nav">
              <button className="btn" type="button" onClick={() => onStep(step - 1)}>Back</button>
              <button className="btn primary" type="button" disabled={nextDisabled} onClick={goNext}>Continue</button>
            </div>
          ) : null}
          {step >= 5 ? (
            <div className="prompt-nav">
              <button className="btn" type="button" onClick={() => onStep(step - 1)} disabled={vending || roleRunning}>Back</button>
              {step === 5 && tagged ? <button className="btn primary" type="button" onClick={() => onStep(6)}>Continue</button> : null}
              {step === 6 && focus?.operatorsAssigned ? <button className="btn primary" type="button" onClick={() => onStep(7)}>Continue</button> : null}
            </div>
          ) : null}
        </section>

        <Wiring
          wire={wire}
          landing={landing}
          accountName={accountName || "New account"}
          accountId={focus?.accountId || null}
          parentOuId={focus?.parentOuId || null}
          solutions={focus?.solutions || draft.solutions}
          roleArn={focus?.catalogRoleArn || null}
        />
      </div>
      <details className="fold">
        <summary>Activity</summary>
        <ActivityLog lines={lines} />
      </details>
    </div>
  );
}

function HomeStep({
  landing,
  landingReady,
  running,
  onPrepare,
  onContinue,
}: {
  landing: Landing;
  landingReady: boolean;
  running: boolean;
  onPrepare: () => Promise<void>;
  onContinue: () => void;
}) {
  return (
    <>
      <h2>Where should this account live?</h2>
      <p className="hint">Every customer environment uses the same Customers OU. Register it once. Later accounts reuse the landing zone, the OU, and Account Factory.</p>
      {landingReady ? (
        <>
          <dl className="facts">
            <div><dt>Root</dt><dd>{landing.rootId}</dd></div>
            <div><dt>Baseline</dt><dd>{landing.baselineVersion}</dd></div>
            <div><dt>Account Factory target</dt><dd>{landing.accountFactoryTarget}</dd></div>
            <div><dt>Product</dt><dd>{landing.productId}</dd></div>
          </dl>
          <div className="prompt-nav">
            <button className="btn primary" type="button" onClick={onContinue}>Continue</button>
            <button className="btn" type="button" disabled={running} onClick={onPrepare}>{running ? "Reading landing zone…" : "Refresh landing zone"}</button>
          </div>
        </>
      ) : (
        <div className="prompt-nav">
          <button className="btn primary" type="button" disabled={running} onClick={onPrepare}>
            {running ? "Connecting the Customers home…" : "Prepare Customers"}
          </button>
        </div>
      )}
    </>
  );
}

function ClientStep({ draft, accountName, locked, onDraft }: { draft: Draft; accountName: string; locked: boolean; onDraft: (patch: Partial<Draft>) => void }) {
  return (
    <>
      <h2>Who is this environment for?</h2>
      <p className="hint">The environment name is the place, such as primary or europe. It is not a stage. The network template needs at least three characters. The account name is the client and that name joined together.</p>
      <div className="grid-2">
        <label className="field"><span>Client id</span><input value={draft.clientId} disabled={locked} autoFocus placeholder="acme" onChange={(event) => onDraft({ clientId: event.target.value })} /><small>Lowercase, at least three characters.</small></label>
        <label className="field"><span>Environment name</span><input value={draft.environmentId} disabled={locked} placeholder="primary" onChange={(event) => onDraft({ environmentId: event.target.value })} /><small>The place, such as primary. At least three characters.</small></label>
      </div>
      <p className={`name-preview${accountName ? " is-on" : ""}`}>{accountName ? <>This account will be named <b>{accountName}</b>.</> : "Enter a client and an environment name."}</p>
    </>
  );
}

function MailboxStep({ draft, suggestion, locked, onDraft }: { draft: Draft; suggestion: string; locked: boolean; onDraft: (patch: Partial<Draft>) => void }) {
  return (
    <>
      <h2>Which mailbox owns the account?</h2>
      <p className="hint">Account Factory requires an email that has never been used for an AWS account. Keep it to 64 characters.</p>
      <label className="field"><span>Account email</span><input value={draft.accountEmail} disabled={locked} autoFocus placeholder={suggestion || "aws-acme-primary@example.com"} onChange={(event) => onDraft({ accountEmail: event.target.value })} /><small>Unused AWS account email, 64 characters or fewer.</small></label>
      {suggestion && !locked && draft.accountEmail.trim() !== suggestion ? (
        <button className="text-btn" type="button" onClick={() => onDraft({ accountEmail: suggestion })}>Use {suggestion}</button>
      ) : null}
    </>
  );
}

function BreakGlassStep({ draft, locked, onDraft }: { draft: Draft; locked: boolean; onDraft: (patch: Partial<Draft>) => void }) {
  return (
    <>
      <h2>Who is the break-glass operator?</h2>
      <p className="hint">This is a Red Rover operator, not a person at the client. Account Factory creates this SSO user. Day-to-day access is the operators group on the next step.</p>
      <label className="field"><span>Break-glass email</span><input value={draft.ssoUserEmail} disabled={locked} autoFocus placeholder="cloud-owner@example.com" onChange={(event) => onDraft({ ssoUserEmail: event.target.value })} /><small>A Red Rover operator. Day-to-day access is the operators group later.</small></label>
      <div className="grid-2">
        <label className="field"><span>First name</span><input value={draft.ssoUserFirstName} disabled={locked} onChange={(event) => onDraft({ ssoUserFirstName: event.target.value })} /></label>
        <label className="field"><span>Last name</span><input value={draft.ssoUserLastName} disabled={locked} onChange={(event) => onDraft({ ssoUserLastName: event.target.value })} /></label>
      </div>
    </>
  );
}

function SolutionsStep({ draft, locked, onDraft }: { draft: Draft; locked: boolean; onDraft: (patch: Partial<Draft>) => void }) {
  function toggle(solution: string) {
    if (locked) return;
    const on = draft.solutions.includes(solution);
    let next = on ? draft.solutions.filter((item) => item !== solution) : [...draft.solutions, solution];
    if (!on && solution === "bedrock") {
      next = [...new Set([...next, "network", "eks", "bedrock"])];
    }
    if (on && (solution === "network" || solution === "eks")) {
      next = next.filter((item) => item !== "bedrock");
    }
    onDraft({ solutions: next });
  }
  return (
    <>
      <h2>What will this account receive?</h2>
      <p className="hint">These are intent tags. Network, EKS, and Bedrock are installed later, and only when the list includes them. Bedrock needs both network and EKS. Leave them all off to keep the account at the baseline.</p>
      <div className="choice-grid">
        {Object.entries(SOLUTION_COPY).map(([id, copy]) => {
          const on = draft.solutions.includes(id);
          return (
            <button key={id} type="button" className="choice" aria-pressed={on} disabled={locked} onClick={() => toggle(id)}>
              <b>{copy.title}</b>
              <small>{copy.copy}</small>
            </button>
          );
        })}
      </div>
    </>
  );
}

function VendStep({
  draft,
  accountName,
  focus,
  vending,
  tagged,
  latest,
  onVend,
}: {
  draft: Draft;
  accountName: string;
  focus: AccountRow | null;
  vending: boolean;
  tagged: boolean;
  latest: string | null;
  onVend: () => Promise<void>;
}) {
  return (
    <>
      <h2>{tagged ? "The account is in Customers." : vending ? "Wiring the account in." : "Vend this account?"}</h2>
      <p className="hint">
        {tagged
          ? "Account Factory finished, the parent is Customers, and the deployment tags are on the account."
          : "This creates the account, waits until it is available, checks that its parent is Customers, and writes the client, environment, and solution tags."}
      </p>
      <dl className="record">
        <div><dt>Account</dt><dd>{accountName || "—"}</dd></div>
        <div><dt>Email</dt><dd>{draft.accountEmail || "—"}</dd></div>
        <div><dt>Break-glass</dt><dd>{draft.ssoUserEmail ? `${draft.ssoUserFirstName} ${draft.ssoUserLastName} · ${draft.ssoUserEmail}` : "—"}</dd></div>
        <div><dt>Solutions</dt><dd>{draft.solutions.length ? draft.solutions.join(", ") : "Baseline only"}</dd></div>
        <div><dt>Account ID</dt><dd>{focus?.accountId || "Waiting"}</dd></div>
        <div><dt>Parent</dt><dd>{focus?.parentOuId || "Waiting"}</dd></div>
      </dl>
      {focus?.error ? <p className="banner" data-tone="error">{focus.error}</p> : null}
      {latest && (vending || tagged) ? <p className="live-line">{latest}</p> : null}
      {!tagged ? (
        <div className="prompt-nav">
          <button className="btn primary" type="button" disabled={vending} onClick={onVend}>
            {vending ? "Vending…" : focus?.status === "failed" ? "Try again" : "Vend account"}
          </button>
        </div>
      ) : (
        <p className="hint">Continue when the account and its tags have settled on the diagram.</p>
      )}
    </>
  );
}

function OperatorsStep({ focus, onRecord }: { focus: AccountRow | null; onRecord: () => Promise<void> }) {
  const recorded = Boolean(focus?.operatorsAssigned);
  return (
    <>
      <h2>Who can operate this account?</h2>
      <p className="hint">In IAM Identity Center, assign the RedRoverAdministrator permission set to the platform operators group on this account only. That assignment does not carry to the next account.</p>
      <ol className="checklist">
        <li>Open IAM Identity Center in the management account.</li>
        <li>Confirm the RedRoverAdministrator permission set.</li>
        <li>Assign it to the platform operators group on {focus?.accountId || "this account"}.</li>
      </ol>
      <div className="prompt-nav">
        <button className="btn primary" type="button" disabled={!focus || focus.status === "vending" || recorded} onClick={onRecord}>
          {recorded ? "Operators recorded" : "I assigned the operators"}
        </button>
      </div>
    </>
  );
}

function RoleStep({
  focus,
  running,
  onDeploy,
  onDone,
}: {
  focus: AccountRow | null;
  running: boolean;
  onDeploy: () => Promise<void>;
  onDone: () => void;
}) {
  const ready = Boolean(focus?.catalogRoleArn);
  return (
    <>
      <h2>{ready ? "This account is ready to hand off." : "Deploy the catalog role?"}</h2>
      <p className="hint">RedRoverTenantPlatformExecution is created inside the new account. Later installs use it for network, edge, and EKS. It is not the foundation-proof role.</p>
      {focus?.error && !ready ? <p className="banner" data-tone="error">{focus.error}</p> : null}
      {ready ? (
        <dl className="record">
          <div><dt>Account</dt><dd>{focus?.accountId}</dd></div>
          <div><dt>Region</dt><dd>Home Region</dd></div>
          <div><dt>Recovery</dt><dd>az</dd></div>
          <div><dt>Execution role</dt><dd>{focus?.catalogRoleArn}</dd></div>
        </dl>
      ) : null}
      <div className="prompt-nav">
        {ready ? (
          <button className="btn primary" type="button" onClick={onDone}>Back to accounts</button>
        ) : (
          <button className="btn primary" type="button" disabled={!focus?.operatorsAssigned || running} onClick={onDeploy}>
            {running ? "Deploying catalog role…" : "Deploy catalog role"}
          </button>
        )}
      </div>
    </>
  );
}

function Wiring({
  wire,
  landing,
  accountName,
  accountId,
  parentOuId,
  solutions,
  roleArn,
}: {
  wire: Record<"landing" | "ou" | "factory" | "account" | "tags" | "operators" | "role", NodeState>;
  landing: Landing;
  accountName: string;
  accountId: string | null;
  parentOuId: string | null;
  solutions: string[];
  roleArn: string | null;
}) {
  const nodes: { id: keyof typeof wire; kicker: string; title: string; detail: string }[] = [
    { id: "landing", kicker: "Control Tower", title: "Landing zone", detail: landing.baselineVersion || "Home Region" },
    { id: "ou", kicker: "Organization", title: "Customers", detail: landing.accountFactoryTarget || "One OU for every environment" },
    { id: "factory", kicker: "Service Catalog", title: "Account Factory", detail: landing.productId || "Product, artifact, and path" },
    { id: "account", kicker: "Account", title: accountName, detail: accountId ? (parentOuId ? `${accountId} · ${parentOuId}` : accountId) : "Not vended yet" },
    { id: "tags", kicker: "Deployment record", title: "Tags", detail: solutions.length ? solutions.join(", ") : "Client, environment, solutions" },
    { id: "operators", kicker: "Identity Center", title: "Operators", detail: "RedRoverAdministrator" },
    { id: "role", kicker: "This account", title: "Catalog role", detail: roleArn ? "RedRoverTenantPlatformExecution" : "Not deployed" },
  ];
  return (
    <aside className="schematic" aria-label="How this account is wired">
      <p className="schematic-label">Wiring</p>
      <ol>
        {nodes.map((node, index) => (
          <li key={node.id} data-state={wire[node.id]} style={{ "--i": index } as CSSProperties}>
            <div className="rail-col">
              <span className="joint" data-on={index > 0 && wire[node.id] !== "idle" ? "true" : "false"} />
              <span className="dot" />
            </div>
            <div className="node">
              <small>{node.kicker}</small>
              <b>{node.title}</b>
              <em>{node.detail}</em>
            </div>
          </li>
        ))}
      </ol>
    </aside>
  );
}

function emptyDraft(): Draft {
  return {
    clientId: "",
    environmentId: "",
    accountEmail: "",
    ssoUserEmail: "",
    ssoUserFirstName: "",
    ssoUserLastName: "",
    solutions: [],
  };
}

function draftFrom(row: AccountRow): Draft {
  return {
    clientId: row.clientId,
    environmentId: row.environmentId,
    accountEmail: row.accountEmail,
    ssoUserEmail: row.ssoUserEmail,
    ssoUserFirstName: row.ssoUserFirstName,
    ssoUserLastName: row.ssoUserLastName,
    solutions: row.solutions,
  };
}

function resumeStep(row: AccountRow): number {
  if (row.status === "failed" && !row.accountId) return 5;
  if (row.status === "vending" || row.status === "failed") return 5;
  if (!row.operatorsAssigned) return 6;
  return 7;
}

function setupOf(row: AccountRow): { label: string; state: string; done: number } {
  if (row.status === "failed") return { label: "Failed", state: "failed", done: row.accountId ? 1 : 0 };
  if (row.status === "vending" || row.catalogDeploying) {
    const done = row.accountId ? (row.status === "ready" || row.status === "tagged" ? 2 : 1) : 0;
    return { label: row.catalogDeploying ? "Deploying role" : "Vending", state: "running", done: row.operatorsAssigned ? 3 : done };
  }
  let done = 0;
  if (row.accountId) done = 1;
  if (row.status === "tagged" || row.status === "ready") done = 2;
  if (row.operatorsAssigned) done = 3;
  if (row.catalogRoleArn) done = 4;
  if (done >= 4) return { label: "Complete", state: "ready", done };
  if (done === 3) return { label: "Catalog role", state: "running", done };
  if (done === 2) return { label: "Operators", state: "running", done };
  return { label: "In progress", state: "running", done };
}

function stage(shown: boolean, done: boolean, live: boolean): NodeState {
  if (!shown) return "idle";
  if (done) return "done";
  if (live) return "live";
  return "idle";
}

function slugPair(draft: Draft): boolean {
  return TEMPLATE_NAME.test(draft.clientId.trim().toLowerCase()) && TEMPLATE_NAME.test(draft.environmentId.trim().toLowerCase());
}

function breakGlassReady(draft: Draft): boolean {
  return EMAIL.test(draft.ssoUserEmail.trim()) && draft.ssoUserFirstName.trim().length > 0 && draft.ssoUserLastName.trim().length > 0 && draft.ssoUserFirstName.trim().length <= 40 && draft.ssoUserLastName.trim().length <= 40;
}

function validateDraft(draft: Draft): string | null {
  if (!TEMPLATE_NAME.test(draft.clientId.trim().toLowerCase())) return "Use a lowercase client id of at least three characters, such as acme.";
  if (!TEMPLATE_NAME.test(draft.environmentId.trim().toLowerCase())) return "Use a lowercase environment name of at least three characters, such as primary.";
  if (!EMAIL.test(draft.accountEmail.trim()) || draft.accountEmail.trim().length > 64) return "Use an account email of 64 characters or fewer.";
  if (!breakGlassReady(draft)) return "Name the break-glass operator and give them an email.";
  return null;
}

function stepForProblem(problem: string): number {
  if (problem.includes("client") || problem.includes("environment")) return 1;
  if (problem.includes("account email")) return 2;
  return 3;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
