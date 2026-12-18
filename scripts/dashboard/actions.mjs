import { loadDashboardSnapshot } from './snapshot.mjs';
import { removeAssociation, saveAssociation } from './associations.mjs';

export const dashboardHosts = new Set(['copilot', 'claude', 'codex']);

export function validAssociationIdentity(host, sessionId) {
  return dashboardHosts.has(host) && typeof sessionId === 'string' &&
    sessionId.trim().length > 0 && sessionId.length <= 256;
}

export function validAssociationBody(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value).sort();
  return keys.length === 3 && keys[0] === 'host' && keys[1] === 'runId' && keys[2] === 'sessionId' &&
    validAssociationIdentity(value.host, value.sessionId) && typeof value.runId === 'string';
}

function findCurrentAssociation(snapshot, { host, sessionId, runId }) {
  for (const workspace of snapshot.workspaces) {
    const session = workspace.sessions.find(item => item.host === host && item.id === sessionId);
    if (!session) continue;
    const run = workspace.runs.find(item => item.id === runId);
    if (run) return workspace;
  }
  return null;
}

// Results carry an HTTP-style status so the loopback server and the VS Code extension report the same outcomes.
export async function linkSession({ homeDir, env, body }) {
  if (!validAssociationBody(body)) return { status: 400, message: 'Invalid association' };
  const snapshot = await loadDashboardSnapshot({ homeDir, env });
  const workspace = findCurrentAssociation(snapshot, body);
  if (!workspace) return { status: 409, message: 'Session and run must belong to the same current workspace' };
  await saveAssociation({
    homeDir,
    env,
    host: body.host,
    sessionId: body.sessionId,
    workspaceRoot: workspace.id,
    runId: body.runId
  });
  return { status: 200, value: { host: body.host, sessionId: body.sessionId, runId: body.runId } };
}

export async function unlinkSession({ homeDir, env, host, sessionId }) {
  if (!validAssociationIdentity(host, sessionId)) return { status: 400, message: 'Invalid association identity' };
  await removeAssociation({ homeDir, env, host, sessionId });
  return { status: 200, value: { removed: true } };
}
