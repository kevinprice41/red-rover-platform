import { useCallback, useEffect, useState } from "react";
import type { ExperienceDocument, Mode } from "../shared/model";
import { act, loadExperience, setSession } from "./api";
import type { Action } from "./components";
import { EnvironmentPage } from "./pages/EnvironmentPage";
import { NetworkPage } from "./pages/NetworkPage";
import { ProofPage } from "./pages/ProofPage";

export function App() {
  const [route, setRoute] = useState(routeOf(window.location.pathname));
  const [environment, setEnvironment] = useState("");
  const [document, setDocument] = useState<ExperienceDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [region, setRegion] = useState("us-east-1");

  const refresh = useCallback(async (nextRoute = route, nextEnvironment = environment) => {
    const query = nextEnvironment ? `?environment=${encodeURIComponent(nextEnvironment)}` : "";
    const experience = nextRoute === "proof" ? "foundation-proof" : nextRoute === "network" ? "network" : "customer-environment";
    const loaded = await loadExperience(experience, nextRoute === "proof" ? "" : query);
    setDocument(loaded);
    setRegion(loaded.region);
  }, [route, environment]);

  useEffect(() => {
    const onPop = () => setRoute(routeOf(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    refresh().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)));
  }, [refresh]);

  useEffect(() => {
    if (!document || !isRunning(document)) return;
    const timer = window.setInterval(() => {
      refresh().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)));
    }, 2000);
    return () => window.clearInterval(timer);
  }, [document, refresh]);

  const onAction: Action = async (action, payload = {}) => {
    setError(null);
    if (action === "selectEnvironment") {
      setEnvironment(String(payload.entityId || ""));
      return;
    }
    try {
      await act(action, payload);
      if (action === "vendEnvironment") {
        setEnvironment(`env_${String(payload.clientId).trim().toLowerCase()}_${String(payload.environmentId).trim().toLowerCase()}`);
      }
      await refresh();
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      await refresh().catch(() => undefined);
      return false;
    }
  };

  function navigate(next: "home" | "proof" | "network") {
    const path = next === "proof" ? "/proof" : next === "network" ? "/network" : "/";
    window.history.pushState(null, "", path);
    setRoute(next);
  }

  async function switchMode(next: Mode) {
    setError(null);
    try {
      await setSession({ mode: next });
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }

  const matchesRoute =
    document?.experienceId ===
    (route === "proof" ? "provisioning.foundation-proof" : route === "network" ? "provisioning.network" : "provisioning.customer-environment");

  return (
    <div className="shell">
      <header className="nav">
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); navigate("home"); }}>
          <img src="/logo.png" alt="" />
          <span><b>Red Rover</b><small>Administration</small></span>
        </a>
        <nav className="nav-links" aria-label="Administration">
          <a href="/" aria-current={route === "home" ? "page" : undefined} onClick={(event) => { event.preventDefault(); navigate("home"); }}>Environments</a>
          <a href="/network" aria-current={route === "network" ? "page" : undefined} onClick={(event) => { event.preventDefault(); navigate("network"); }}>Network</a>
          <a href="/proof" aria-current={route === "proof" ? "page" : undefined} onClick={(event) => { event.preventDefault(); navigate("proof"); }}>Foundation proof</a>
        </nav>
        <form
          className="region-form"
          onSubmit={(event) => {
            event.preventDefault();
            setSession({ region }).then(() => refresh()).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)));
          }}
        >
          <label>
            Region
            <input
              value={region}
              aria-label="Home Region"
              onChange={(event) => setRegion(event.target.value)}
              onBlur={() => {
                setSession({ region }).then(() => refresh()).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)));
              }}
            />
          </label>
        </form>
        <div className="mode" role="group" aria-label="AWS mode">
          <button type="button" aria-pressed={document?.mode !== "live"} onClick={() => switchMode("rehearsal")}>Rehearsal</button>
          <button type="button" aria-pressed={document?.mode === "live"} onClick={() => switchMode("live")}>Live</button>
        </div>
      </header>
      <main className="page">
        {document?.mode === "live" ? (
          <p className="banner">Live mode calls AWS with this machine’s credential chain. Account Factory creates a real account.</p>
        ) : (
          <p className="banner">Rehearsal writes the operator record and lists the AWS calls. It does not send them.{document?.caller ? ` Session ${document.caller.account}.` : ""}</p>
        )}
        {document?.callerError ? <p className="banner" data-tone="error">{document.callerError}</p> : null}
        {error ? <p className="banner" data-tone="error" role="alert">{error}</p> : null}
        {!matchesRoute ? <p className="lede">Loading the provisioning record…</p> : null}
        {matchesRoute && route === "home" && document ? <EnvironmentPage document={document} onAction={onAction} /> : null}
        {matchesRoute && route === "proof" && document ? <ProofPage document={document} onAction={onAction} /> : null}
        {matchesRoute && route === "network" && document ? (
          <NetworkPage key={String(document.slots.plan.props.environmentEntityId || "list")} document={document} onAction={onAction} />
        ) : null}
      </main>
    </div>
  );
}

function isRunning(document: ExperienceDocument): boolean {
  if (document.slots.landing?.props.phase === "running") return true;
  const steps = document.slots.rail?.props.steps as { state?: string }[] | undefined;
  if (steps?.some((step) => step.state === "running")) return true;
  for (const name of ["vended", "owned"]) {
    const install = document.slots[name]?.props.install as { phase?: string } | undefined;
    if (install && ["reading-account", "deploying-role", "creating-change-set", "executing", "deleting"].includes(install.phase || "")) {
      return true;
    }
  }
  const network = document.slots.plan?.props.install as { phase?: string } | undefined;
  if (network && ["preparing", "publishing", "creating-change-set", "executing"].includes(network.phase || "")) return true;
  return false;
}

function routeOf(pathname: string): "home" | "proof" | "network" {
  if (pathname.startsWith("/proof")) return "proof";
  if (pathname.startsWith("/network")) return "network";
  return "home";
}
