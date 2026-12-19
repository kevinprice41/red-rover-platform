import { randomUUID } from "node:crypto";
import {
  CATALOG,
  CATALOG_ROLE,
  COMPONENT_VERSION,
  FOUNDATION_ROLE,
  SOLUTIONS,
  type CustomerEnvironment,
  type ExperienceDocument,
  type FoundationInstall,
  type InstallPath,
  type Snapshot,
  type StepState,
} from "../shared/model";
import type { AwsOps, Target } from "./ports";
import { AdminProblem, type Store } from "./store";

const SLUG = /^[a-z][a-z0-9-]{0,30}$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const EMAIL = /^[^\s@]+@[^\s@]+$/;

export async function prepareLanding(store: Store, port: AwsOps): Promise<void> {
  if (store.data.landingPhase === "running") return;
  store.data.landingPhase = "running";
  store.data.landingError = null;
  store.note("landing", "Resolving baselines, Customers OU, and Account Factory");
  const run = async () => {
    const result = await port.prepareLanding(store.data.region, (message) => store.note("landing", message));
    store.data.landing = result.landing;
    store.data.customersOu = result.customersOu;
    store.data.accountFactory = result.accountFactory;
    store.data.landingPhase = "ready";
    store.note(
      "landing",
      `Customers registered at ${result.customersOu.accountFactoryTarget}. Account Factory ${result.accountFactory.productId}.`,
    );
  };
  await settle(store, port, run, (message) => {
    store.data.landingPhase = "failed";
    store.data.landingError = message;
    store.note("landing", message, "error");
  });
}

export async function vendEnvironment(
  store: Store,
  port: AwsOps,
  input: {
    clientId: string;
    environmentId: string;
    accountEmail: string;
    ssoUserEmail: string;
    ssoUserFirstName: string;
    ssoUserLastName: string;
    solutions: string[];
  },
): Promise<CustomerEnvironment> {
  const clientId = requiredSlug(input.clientId, "Client id");
  const environmentId = requiredSlug(input.environmentId, "Environment name");
  const accountEmail = requiredEmail(input.accountEmail, "Account email");
  const ssoUserEmail = requiredEmail(input.ssoUserEmail, "Break-glass email");
  const ssoUserFirstName = requiredName(input.ssoUserFirstName, "Break-glass first name");
  const ssoUserLastName = requiredName(input.ssoUserLastName, "Break-glass last name");
  const solutions = normalizeSolutions(input.solutions);
  if (store.data.landingPhase !== "ready" || !store.data.customersOu || !store.data.accountFactory || !store.data.landing) {
    throw new AdminProblem(409, "bad-request", "Landing is not ready", "Prepare the Customers OU before vending an account.");
  }
  const entityId = `env_${clientId}_${environmentId}`;
  const existing = store.data.environments.find((item) => item.entityId === entityId);
  if (existing && existing.status !== "failed") {
    throw new AdminProblem(
      409,
      "revision-conflict",
      "Environment already exists",
      `${clientId}/${environmentId} is already ${existing.status}.`,
    );
  }
  const now = new Date().toISOString();
  const environment: CustomerEnvironment = {
    entityId,
    revision: (existing?.revision || 0) + 1,
    clientId,
    environmentId,
    accountName: `${clientId}-${environmentId}`,
    accountEmail,
    ssoUserEmail,
    ssoUserFirstName,
    ssoUserLastName,
    solutions,
    accountId: null,
    parentOuId: null,
    provisionedProductStatus: null,
    stackName: `red-rover-account-${clientId}-${environmentId}`,
    operatorsAssigned: false,
    catalogRoleArn: null,
    status: "vending",
    error: null,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
  upsertEnvironment(store, environment);
  store.note(entityId, `Vending ${environment.accountName} into ${store.data.customersOu.accountFactoryTarget}`);
  const ou = store.data.customersOu;
  const factory = store.data.accountFactory;
  const region = store.data.region;
  const run = async () => {
    const vended = await port.vendAccount(
      {
        region,
        productId: factory.productId,
        provisioningArtifactId: factory.provisioningArtifactId,
        pathId: factory.pathId,
        managedOu: ou.accountFactoryTarget,
        accountName: environment.accountName,
        accountEmail,
        ssoUserEmail,
        ssoUserFirstName,
        ssoUserLastName,
        expectedOuId: ou.organizationalUnitId,
      },
      (message) => store.note(entityId, message),
    );
    const current = mustEnvironment(store, entityId);
    current.accountId = vended.accountId;
    current.parentOuId = vended.parentOuId;
    current.provisionedProductStatus = vended.provisionedProductStatus;
    current.stackName = vended.stackName;
    current.updatedAt = new Date().toISOString();
    current.revision += 1;
    store.save();
    await port.tagAccount(
      {
        accountId: vended.accountId,
        clientId,
        environmentId,
        solutions: solutions.join(","),
      },
      (message) => store.note(entityId, message),
    );
    const tagged = mustEnvironment(store, entityId);
    tagged.status = "tagged";
    tagged.error = null;
    tagged.updatedAt = new Date().toISOString();
    tagged.revision += 1;
    store.note(entityId, `Tagged ${vended.accountId}. Assign RedRoverAdministrator before the catalog role.`);
  };
  await settle(store, port, run, (message) => {
    const current = store.data.environments.find((item) => item.entityId === entityId);
    if (!current) return;
    current.status = "failed";
    current.error = message;
    current.updatedAt = new Date().toISOString();
    store.note(entityId, message, "error");
  });
  return mustEnvironment(store, entityId);
}

export async function acknowledgeOperators(store: Store, entityId: string): Promise<CustomerEnvironment> {
  const environment = mustEnvironment(store, entityId);
  if (environment.status !== "tagged" && environment.status !== "ready") {
    throw new AdminProblem(409, "bad-request", "Account is not tagged", "Tag the deployment record before recording operator access.");
  }
  environment.operatorsAssigned = true;
  environment.status = "ready";
  environment.revision += 1;
  environment.updatedAt = new Date().toISOString();
  store.note(entityId, "Recorded RedRoverAdministrator assignment for this account. It does not carry to the next account.");
  return environment;
}

export async function deployCatalogRole(store: Store, port: AwsOps, entityId: string): Promise<CustomerEnvironment> {
  const environment = mustEnvironment(store, entityId);
  if (!environment.operatorsAssigned || !environment.accountId) {
    throw new AdminProblem(
      409,
      "bad-request",
      "Operators are not recorded",
      "Assign RedRoverAdministrator on this account, then deploy the catalog role.",
    );
  }
  if (environment.catalogRoleArn) return environment;
  environment.catalogDeploying = true;
  environment.error = null;
  store.save();
  store.note(entityId, `Deploying ${CATALOG_ROLE} in ${environment.accountId}`);
  const run = async () => {
    const arn = await port.deployCatalogRole(environment.accountId!, store.data.region, (message) =>
      store.note(entityId, message),
    );
    const current = mustEnvironment(store, entityId);
    current.catalogRoleArn = arn;
    current.catalogDeploying = false;
    current.revision += 1;
    current.updatedAt = new Date().toISOString();
    store.note(entityId, `Catalog role ${arn}`);
  };
  await settle(store, port, run, (message) => {
    const current = mustEnvironment(store, entityId);
    current.catalogDeploying = false;
    current.error = message;
    store.note(entityId, message, "error");
  });
  return mustEnvironment(store, entityId);
}

export async function publishRelease(
  store: Store,
  port: AwsOps,
  input: { bucket: string; version: string },
): Promise<void> {
  const bucket = input.bucket.trim();
  const version = input.version.trim();
  if (!/^[a-z0-9][a-z0-9.-]{1,62}$/.test(bucket)) {
    throw new AdminProblem(400, "bad-request", "Bucket name is not usable", "Use the release bucket name in the home Region.");
  }
  if (!VERSION.test(version)) {
    throw new AdminProblem(400, "schema-violation", "Release version is not semver", "Use a version such as 0.1.0.");
  }
  store.note("release", `Publishing ${version} to ${bucket}`);
  const published = await port.publishRelease(
    { bucket, version, region: store.data.region },
    (message) => store.note("release", message),
  );
  const entityId = `release_${version}`;
  const release = {
    entityId,
    version,
    bucket,
    prefix: published.prefix,
    region: store.data.region,
    rootTemplateUrl: published.rootTemplateUrl,
    proofTemplateUrl: published.proofTemplateUrl,
    publishedAt: new Date().toISOString(),
  };
  store.data.releases = [release, ...store.data.releases.filter((item) => item.entityId !== entityId)];
  store.note("release", published.rootTemplateUrl);
  store.save();
}

export async function readOwnedAccount(store: Store, port: AwsOps, profile: string): Promise<FoundationInstall> {
  const name = profile.trim() || "customer-owned";
  const install = ensureInstall(store, "customer-owned");
  if (install.phase === "reading-account" || install.phase === "deploying-role" || install.phase === "executing") {
    return install;
  }
  install.ownedProfile = name;
  install.phase = "reading-account";
  install.error = null;
  install.updatedAt = new Date().toISOString();
  store.save();
  const run = async () => {
    const accountId = await port.readOwnedAccount(name, store.data.region, (message) => store.note(install.entityId, message));
    const current = ensureInstall(store, "customer-owned");
    current.accountId = accountId;
    current.phase = "idle";
    current.updatedAt = new Date().toISOString();
    store.note(install.entityId, `Customer-owned account ${accountId}`);
  };
  await settle(store, port, run, (message) => {
    const current = ensureInstall(store, "customer-owned");
    current.phase = "failed";
    current.error = message;
    store.note(current.entityId, message, "error");
  });
  return ensureInstall(store, "customer-owned");
}

export function selectVendedAccount(store: Store, entityId: string): FoundationInstall {
  const environment = mustEnvironment(store, entityId);
  if (!environment.accountId) {
    throw new AdminProblem(409, "bad-request", "Account is not vended", "Vend and tag the customer environment first.");
  }
  const install = ensureInstall(store, "customer-environment");
  install.accountId = environment.accountId;
  install.phase = install.executionRoleArn ? install.phase : "idle";
  install.error = null;
  install.updatedAt = new Date().toISOString();
  store.note(install.entityId, `Proof target is vended account ${environment.accountId}`);
  return install;
}

export async function deployFoundationRole(store: Store, port: AwsOps, path: InstallPath): Promise<FoundationInstall> {
  const install = ensureInstall(store, path);
  if (!install.accountId) {
    throw new AdminProblem(409, "bad-request", "No target account", "Choose the vended account or read the customer-owned profile.");
  }
  install.phase = "deploying-role";
  install.error = null;
  install.updatedAt = new Date().toISOString();
  store.save();
  const target = targetOf(install);
  const run = async () => {
    const arn = await port.deployFoundationRole(target, store.data.region, (message) => store.note(install.entityId, message));
    const current = ensureInstall(store, path);
    current.executionRoleArn = arn;
    current.phase = "role-ready";
    current.updatedAt = new Date().toISOString();
    store.note(install.entityId, `Foundation role ${arn}. This role is only for the proof.`);
  };
  await settle(store, port, run, (message) => {
    const current = ensureInstall(store, path);
    current.phase = "failed";
    current.error = message;
    store.note(current.entityId, message, "error");
  });
  return ensureInstall(store, path);
}

export function confirmReleaseRead(store: Store, path: InstallPath): FoundationInstall {
  const install = ensureInstall(store, path);
  if (!install.executionRoleArn) {
    throw new AdminProblem(409, "bad-request", "Execution role is missing", "Deploy RedRoverFoundationExecution in this account first.");
  }
  install.releaseReadable = true;
  install.updatedAt = new Date().toISOString();
  store.note(install.entityId, "Confirmed the account can read the release prefix. The console does not change the bucket policy.");
  return install;
}

export async function openChangeSet(
  store: Store,
  port: AwsOps,
  input: { path: InstallPath; version: string },
): Promise<FoundationInstall> {
  const install = ensureInstall(store, input.path);
  const version = input.version.trim();
  const release = store.data.releases.find((item) => item.version === version);
  if (!release) {
    throw new AdminProblem(409, "bad-request", "Release is not published", `Publish ${version} before creating a change set.`);
  }
  if (!install.accountId || !install.executionRoleArn || !install.releaseReadable) {
    throw new AdminProblem(
      409,
      "bad-request",
      "Install is not ready",
      "Deploy the execution role and confirm the account can read the release prefix.",
    );
  }
  const changeSetType = install.marker ? "UPDATE" : "CREATE";
  install.phase = "creating-change-set";
  install.releaseVersion = version;
  install.error = null;
  install.changes = [];
  install.updatedAt = new Date().toISOString();
  store.save();
  const target = targetOf(install);
  const run = async () => {
    const opened = await port.openChangeSet(
      {
        target,
        region: store.data.region,
        roleArn: install.executionRoleArn!,
        rootTemplateUrl: release.rootTemplateUrl,
        proofTemplateUrl: release.proofTemplateUrl,
        changeSetType,
      },
      (message) => store.note(install.entityId, message),
    );
    const current = ensureInstall(store, input.path);
    current.changeSetName = opened.name;
    current.changeSetType = changeSetType;
    current.changeSetStatus = opened.status;
    current.changes = opened.changes;
    current.phase = "change-set-ready";
    current.updatedAt = new Date().toISOString();
    store.note(install.entityId, `Change set ${opened.name} is ready for review.`);
  };
  await settle(store, port, run, (message) => {
    const current = ensureInstall(store, input.path);
    current.phase = "failed";
    current.error = message;
    store.note(current.entityId, message, "error");
  });
  return ensureInstall(store, input.path);
}

export async function executeChangeSet(store: Store, port: AwsOps, path: InstallPath): Promise<FoundationInstall> {
  const install = ensureInstall(store, path);
  if (install.phase !== "change-set-ready" || !install.changeSetName || !install.releaseVersion) {
    throw new AdminProblem(409, "bad-request", "No change set to execute", "Create a change set and review it first.");
  }
  install.phase = "executing";
  install.error = null;
  install.updatedAt = new Date().toISOString();
  store.save();
  const target = targetOf(install);
  const version = install.releaseVersion;
  const run = async () => {
    const executed = await port.executeChangeSet(
      { target, region: store.data.region, changeSetName: install.changeSetName! },
      (message) => store.note(install.entityId, message),
    );
    const current = ensureInstall(store, path);
    current.stackId = executed.stackId;
    current.marker = executed.release;
    current.phase = "installed";
    current.history = [
      { version: executed.release || version, stackId: executed.stackId, at: new Date().toISOString() },
      ...current.history.filter((item) => item.version !== (executed.release || version)),
    ];
    current.updatedAt = new Date().toISOString();
    store.note(install.entityId, `Stack ${executed.stackId} release ${executed.release}`);
  };
  await settle(store, port, run, (message) => {
    const current = ensureInstall(store, path);
    current.phase = "failed";
    current.error = message;
    store.note(current.entityId, message, "error");
  });
  return ensureInstall(store, path);
}

export async function deleteProof(store: Store, port: AwsOps, path: InstallPath): Promise<FoundationInstall> {
  const install = ensureInstall(store, path);
  if (!install.accountId || (install.phase !== "installed" && install.phase !== "failed" && install.phase !== "change-set-ready")) {
    throw new AdminProblem(409, "bad-request", "Nothing to delete", "Delete removes red-rover-foundation only, after a stack or change set exists.");
  }
  install.phase = "deleting";
  install.error = null;
  install.updatedAt = new Date().toISOString();
  store.save();
  const target = targetOf(install);
  const run = async () => {
    await port.deleteProof(target, store.data.region, (message) => store.note(install.entityId, message));
    const current = ensureInstall(store, path);
    current.phase = "deleted";
    current.marker = null;
    current.changeSetName = null;
    current.changeSetStatus = null;
    current.changes = [];
    current.updatedAt = new Date().toISOString();
    store.note(install.entityId, "Proof stack deleted. The customer environment is still in Customers.");
  };
  await settle(store, port, run, (message) => {
    const current = ensureInstall(store, path);
    current.phase = "failed";
    current.error = message;
    store.note(current.entityId, message, "error");
  });
  return ensureInstall(store, path);
}

export function customerEnvironmentDocument(
  data: Snapshot,
  selectedId: string | null,
  caller: { account: string; arn: string } | null,
  callerError: string | null,
): ExperienceDocument {
  const selected = selectedId ? data.environments.find((item) => item.entityId === selectedId) || null : null;
  return {
    experienceId: "provisioning.customer-environment",
    catalogId: CATALOG,
    catalogVersion: "0.1.0",
    traceId: randomUUID().replace(/-/g, ""),
    mode: data.mode,
    region: data.region,
    caller,
    callerError,
    slots: {
      landing: {
        component: "LandingStatus",
        version: COMPONENT_VERSION,
        props: {
          phase: data.landingPhase,
          error: data.landingError,
          rootId: data.landing?.rootId || null,
          baselineVersion: data.landing?.baselineVersion || null,
          accountFactoryTarget: data.customersOu?.accountFactoryTarget || null,
          productId: data.accountFactory?.productId || null,
          artifactId: data.accountFactory?.provisioningArtifactId || null,
          pathId: data.accountFactory?.pathId || null,
        },
      },
      request: {
        component: "EnvironmentRequest",
        version: COMPONENT_VERSION,
        props: {
          landingReady: data.landingPhase === "ready",
          environments: data.environments.map((item) => ({
            entityId: item.entityId,
            accountName: item.accountName,
            accountEmail: item.accountEmail,
            ssoUserEmail: item.ssoUserEmail,
            ssoUserFirstName: item.ssoUserFirstName,
            ssoUserLastName: item.ssoUserLastName,
            clientId: item.clientId,
            environmentId: item.environmentId,
            status: item.status,
            accountId: item.accountId,
            solutions: item.solutions,
            operatorsAssigned: item.operatorsAssigned,
            catalogRoleArn: item.catalogRoleArn,
            catalogDeploying: Boolean(item.catalogDeploying),
            parentOuId: item.parentOuId,
            error: item.error,
            createdAt: item.createdAt,
          })),
          selectedId: selected?.entityId || null,
        },
      },
      rail: {
        component: "StepRail",
        version: COMPONENT_VERSION,
        props: { steps: environmentSteps(data, selected) },
      },
      handoff: {
        component: "HandoffRecord",
        version: COMPONENT_VERSION,
        props: selected
          ? {
              entityId: selected.entityId,
              accountId: selected.accountId,
              region: data.region,
              recovery: "az",
              catalogRoleArn: selected.catalogRoleArn,
              solutions: selected.solutions,
              clientId: selected.clientId,
              environmentId: selected.environmentId,
              operatorsAssigned: selected.operatorsAssigned,
              canAcknowledge: selected.status === "tagged",
              canDeployRole: selected.operatorsAssigned && !selected.catalogRoleArn && Boolean(selected.accountId),
              status: selected.status,
              error: selected.error,
            }
          : { empty: true },
      },
      activity: {
        component: "ActivityLog",
        version: COMPONENT_VERSION,
        props: { lines: data.journal.slice(0, 12) },
      },
    },
  };
}

export function foundationDocument(
  data: Snapshot,
  caller: { account: string; arn: string } | null,
  callerError: string | null,
): ExperienceDocument {
  const vended = data.installs.find((item) => item.path === "customer-environment") || null;
  const owned = data.installs.find((item) => item.path === "customer-owned") || null;
  return {
    experienceId: "provisioning.foundation-proof",
    catalogId: CATALOG,
    catalogVersion: "0.1.0",
    traceId: randomUUID().replace(/-/g, ""),
    mode: data.mode,
    region: data.region,
    caller,
    callerError,
    slots: {
      publisher: {
        component: "ReleasePublisher",
        version: COMPONENT_VERSION,
        props: {
          releases: data.releases.map((item) => ({
            version: item.version,
            bucket: item.bucket,
            rootTemplateUrl: item.rootTemplateUrl,
            proofTemplateUrl: item.proofTemplateUrl,
          })),
        },
      },
      vended: {
        component: "ProofPath",
        version: COMPONENT_VERSION,
        props: {
          path: "customer-environment",
          title: "Customer environment",
          copy: "The account vended into Customers. RedRoverFoundationExecution lives only in that account.",
          install: installProps(vended),
          releases: data.releases.map((item) => item.version),
          environments: data.environments
            .filter((item) => item.accountId)
            .map((item) => ({ entityId: item.entityId, accountName: item.accountName, accountId: item.accountId })),
        },
      },
      owned: {
        component: "ProofPath",
        version: COMPONENT_VERSION,
        props: {
          path: "customer-owned",
          title: "Customer-owned install",
          copy: "An account outside this organization. Same template URLs. No trust to a Red Rover principal.",
          install: installProps(owned),
          releases: data.releases.map((item) => item.version),
          environments: [],
        },
      },
      acceptance: {
        component: "AcceptanceRecord",
        version: COMPONENT_VERSION,
        props: acceptanceProps(data, vended, owned),
      },
      activity: {
        component: "ActivityLog",
        version: COMPONENT_VERSION,
        props: { lines: data.journal.slice(0, 12) },
      },
    },
  };
}

function installProps(install: FoundationInstall | null) {
  if (!install) {
    return {
      accountId: null,
      ownedProfile: "customer-owned",
      phase: "idle",
      releaseReadable: false,
      executionRoleArn: null,
      marker: null,
      stackId: null,
      changeSetName: null,
      changeSetType: null,
      changes: [],
      error: null,
      history: [],
    };
  }
  return {
    accountId: install.accountId,
    ownedProfile: install.ownedProfile,
    phase: install.phase,
    releaseReadable: install.releaseReadable,
    executionRoleArn: install.executionRoleArn,
    marker: install.marker,
    stackId: install.stackId,
    changeSetName: install.changeSetName,
    changeSetType: install.changeSetType,
    changes: install.changes,
    error: install.error,
    history: install.history,
  };
}

function acceptanceProps(data: Snapshot, vended: FoundationInstall | null, owned: FoundationInstall | null) {
  const release = data.releases[0];
  const stack = (install: FoundationInstall | null, version: string) =>
    install?.history.find((item) => item.version === version)?.stackId || null;
  const vendedA = stack(vended, "0.1.0");
  const vendedB = stack(vended, "0.2.0");
  const ownedA = stack(owned, "0.1.0");
  const ownedB = stack(owned, "0.2.0");
  return {
    bucket: release ? `${release.bucket}/${release.prefix.split("/").slice(0, -1).join("/") || release.bucket}` : null,
    releaseBucket: release?.bucket || null,
    vendedAccountId: vended?.accountId || null,
    ownedAccountId: owned?.accountId || null,
    vendedStack010: vendedA,
    vendedStack020: vendedB,
    ownedStack010: ownedA,
    ownedStack020: ownedB,
    roleName: FOUNDATION_ROLE,
    proved: Boolean(vendedA && ownedA && vendedA !== ownedA),
    upgraded: Boolean(vendedB && ownedB && vendedB !== ownedB),
    tornDown: vended?.phase === "deleted" && owned?.phase === "deleted",
    ouRemains: Boolean(data.customersOu),
  };
}

function environmentSteps(data: Snapshot, environment: CustomerEnvironment | null) {
  const step = (id: string, label: string, state: StepState, detail: string) => ({ id, label, state, detail });
  const landing = data.landingPhase === "running" ? "running" : data.landing ? "done" : data.landingPhase === "failed" ? "failed" : "waiting";
  return [
    step("baselines", "Resolve baselines", data.landing ? "done" : landing, data.landing?.baselineVersion || "Home Region landing zone"),
    step(
      "ou",
      "Register Customers",
      data.customersOu ? "done" : landing,
      data.customersOu?.accountFactoryTarget || "One OU for every environment",
    ),
    step("factory", "Account Factory", data.accountFactory ? "done" : landing, data.accountFactory?.productId || "Product, artifact, and path"),
    step(
      "vend",
      "Vend account",
      environment?.status === "vending" ? "running" : environment?.accountId ? "done" : environment?.status === "failed" ? "failed" : "waiting",
      environment?.provisionedProductStatus || environment?.accountName || "Not started",
    ),
    step(
      "verify",
      "Verify parent OU",
      environment?.parentOuId ? "done" : environment?.status === "vending" ? "running" : "waiting",
      environment?.parentOuId || "Parent is Customers",
    ),
    step(
      "tag",
      "Tag deployment record",
      environment && (environment.status === "tagged" || environment.status === "ready") ? "done" : environment?.status === "vending" ? "running" : "waiting",
      environment ? `red-rover:solutions=${environment.solutions.join(",") || "(baseline)"}` : "client, environment, solutions",
    ),
    step(
      "operators",
      "Assign operators",
      environment?.operatorsAssigned ? "done" : "waiting",
      "RedRoverAdministrator on this account",
    ),
    step(
      "catalog",
      "Catalog execution role",
      environment?.catalogRoleArn ? "done" : environment?.catalogDeploying ? "running" : "waiting",
      environment?.catalogRoleArn || CATALOG_ROLE,
    ),
  ];
}

async function settle(store: Store, port: AwsOps, run: () => Promise<void>, onError: (message: string) => void): Promise<void> {
  if (port.mode === "live") {
    void run().catch((error: unknown) => {
      onError(error instanceof Error ? error.message : String(error));
      store.save();
    });
    return;
  }
  try {
    await run();
  } catch (error) {
    onError(error instanceof Error ? error.message : String(error));
    store.save();
    throw error instanceof AdminProblem
      ? error
      : new AdminProblem(502, "bad-request", "Rehearsal step failed", error instanceof Error ? error.message : String(error));
  }
}

function ensureInstall(store: Store, path: InstallPath): FoundationInstall {
  const found = store.data.installs.find((item) => item.path === path);
  if (found) return found;
  const created: FoundationInstall = {
    entityId: `install_${path}`,
    path,
    accountId: null,
    ownedProfile: "customer-owned",
    region: store.data.region,
    releaseReadable: false,
    executionRoleArn: null,
    releaseVersion: null,
    stackId: null,
    stackName: "red-rover-foundation",
    marker: null,
    changeSetName: null,
    changeSetType: null,
    changeSetStatus: null,
    changes: [],
    phase: "idle",
    history: [],
    error: null,
    updatedAt: new Date().toISOString(),
  };
  store.data.installs.push(created);
  store.save();
  return created;
}

function targetOf(install: FoundationInstall): Target {
  if (!install.accountId) {
    throw new AdminProblem(409, "bad-request", "No target account", "Choose an account before this step.");
  }
  if (install.path === "customer-owned") {
    return { kind: "owned", profile: install.ownedProfile };
  }
  return { kind: "vended", accountId: install.accountId };
}

function upsertEnvironment(store: Store, environment: CustomerEnvironment): void {
  const index = store.data.environments.findIndex((item) => item.entityId === environment.entityId);
  if (index >= 0) store.data.environments[index] = environment;
  else store.data.environments.unshift(environment);
  store.save();
}

function mustEnvironment(store: Store, entityId: string): CustomerEnvironment {
  const found = store.data.environments.find((item) => item.entityId === entityId);
  if (!found) throw new AdminProblem(404, "not-found", "Not found", "That customer environment is not in this record.");
  return found;
}

function requiredSlug(value: string, label: string): string {
  const slug = value.trim().toLowerCase();
  if (!SLUG.test(slug)) {
    throw new AdminProblem(422, "schema-violation", `${label} is not a slug`, "Use a short lowercase name, such as acme or primary.");
  }
  if (slug.length < 3) {
    throw new AdminProblem(422, "schema-violation", `${label} is too short`, "The network template needs at least three characters, such as acme or primary.");
  }
  return slug;
}

function requiredEmail(value: string, label: string): string {
  const email = value.trim();
  if (!EMAIL.test(email) || email.length > 64) {
    throw new AdminProblem(422, "schema-violation", `${label} is not usable`, "Use a unique mailbox, 64 characters or fewer.");
  }
  return email;
}

function requiredName(value: string, label: string): string {
  const name = value.trim();
  if (name.length < 1 || name.length > 40) {
    throw new AdminProblem(422, "schema-violation", `${label} is required`, "Use the break-glass operator’s name.");
  }
  return name;
}

function normalizeSolutions(values: string[]): string[] {
  const allowed = new Set<string>(SOLUTIONS);
  const unique = [...new Set(values.map((item) => item.trim()).filter(Boolean))];
  if (unique.some((item) => !allowed.has(item))) {
    throw new AdminProblem(422, "schema-violation", "Unknown solution", "Solutions are network, edge, eks, and bedrock. Empty means baseline only.");
  }
  if (unique.includes("bedrock") && (!unique.includes("network") || !unique.includes("eks"))) {
    throw new AdminProblem(422, "schema-violation", "Bedrock needs network and EKS", "Bedrock endpoints sit on the VPC, and the gateway runs on the cluster.");
  }
  return unique;
}
