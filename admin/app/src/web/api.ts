import type { ExperienceDocument, Mode } from "../shared/model";

export async function loadExperience(
  name: "customer-environment" | "foundation-proof" | "network",
  query = "",
): Promise<ExperienceDocument> {
  const response = await fetch(`/api/experiences/provisioning/${name}${query}`);
  if (!response.ok) throw new Error(await readError(response));
  return response.json() as Promise<ExperienceDocument>;
}

export async function act(action: string, payload: Record<string, unknown> = {}): Promise<void> {
  const response = await fetch("/api/experiences/provisioning/actions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, payload }),
  });
  if (!response.ok) throw new Error(await readError(response));
}

export async function setSession(body: { mode?: Mode; region?: string }): Promise<void> {
  const response = await fetch("/api/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(await readError(response));
}

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: string; title?: string };
    return body.detail || body.title || response.statusText;
  } catch {
    return response.statusText;
  }
}
