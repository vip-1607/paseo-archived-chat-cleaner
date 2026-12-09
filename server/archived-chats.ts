import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { execCommand, type PluginHandlerContext } from "@getpaseo/plugin/server";
import type {
  ArchivedChat,
  deleteArchivedChatsRpc,
  deleteWorkspacePermanentlyRpc,
  listArchivedChatsRpc,
  restoreArchivedChatRpc,
} from "../shared/archived-chats";

type Paseo = PluginHandlerContext["paseo"];

const PARENT_AGENT_LABEL = "paseo.parent-agent-id";
const PAGE_SIZE = 200;
const MAX_SCAN_PAGES = 25;
const DELETE_CONCURRENCY = 4;
const DELETE_TIMEOUT_MS = 30_000;
const RESTORE_TIMEOUT_MS = 90_000;
const SAFE_ENTITY_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{3,127}$/;

const inFlightDeletes = new Set<string>();

export function resolvePaseoCli(): string {
  const configured = process.env.PASEO_CLI?.trim();
  if (configured && isAbsolute(configured) && existsSync(configured)) {
    return configured;
  }

  if (process.platform === "win32") {
    const candidates = [
      join(dirname(process.execPath), "resources", "bin", "paseo.cmd"),
      process.env.LOCALAPPDATA
        ? join(process.env.LOCALAPPDATA, "Programs", "Paseo", "resources", "bin", "paseo.cmd")
        : "",
    ];
    for (const candidate of candidates) {
      if (candidate && existsSync(candidate)) return candidate;
    }
  } else if (process.platform === "darwin") {
    const candidates = [
      join(dirname(process.execPath), "..", "Resources", "bin", "paseo"),
      "/Applications/Paseo.app/Contents/Resources/bin/paseo",
    ];
    for (const candidate of candidates) {
      if (existsSync(candidate)) return candidate;
    }
  } else {
    const bundled = join(dirname(process.execPath), "resources", "bin", "paseo");
    if (existsSync(bundled)) return bundled;
  }

  return configured || "paseo";
}

function daemonHome(): string {
  return process.env.PASEO_HOME?.trim() || join(homedir(), ".paseo");
}

function formatCliError(error: unknown, fallbackPrefix: string): string {
  if (error && typeof error === "object") {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      return "Paseo CLI executable was not found on the daemon machine.";
    }
    const stderr =
      "stderr" in error && typeof (error as { stderr?: unknown }).stderr === "string"
        ? (error as { stderr: string }).stderr.trim()
        : "";
    if (stderr) {
      const lastLine = stderr.split(/\r?\n/).filter(Boolean).at(-1);
      if (lastLine) return `${fallbackPrefix}: ${lastLine}`;
    }
  }
  const message = error instanceof Error ? error.message : String(error);
  return `${fallbackPrefix}: ${message}`;
}

async function loadWorkspaceNames(paseo: Paseo): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  try {
    let cursor: string | undefined;
    let pages = 0;
    do {
      const result = await paseo.workspaces.list({
        includeBackground: true,
        page: { limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
      });
      for (const workspace of result.entries) {
        const display = workspace.title?.trim() || workspace.name?.trim();
        if (display) names.set(workspace.id, display);
      }
      cursor = result.pageInfo.hasMore ? (result.pageInfo.nextCursor ?? undefined) : undefined;
      pages += 1;
    } while (cursor && pages < 10);
  } catch {
    // Active workspace lookup is optional enrichment; fallback uses cwd basename.
  }
  return names;
}

interface AgentDirectoryEntry {
  id: string;
  workspaceId: string | null;
  archivedAt: string | null;
  chat: ArchivedChat | null;
}

async function scanAgentDirectory(paseo: Paseo): Promise<Map<string, AgentDirectoryEntry>> {
  const workspaceNames = await loadWorkspaceNames(paseo);
  const directory = new Map<string, AgentDirectoryEntry>();

  let cursor: string | undefined;
  let pages = 0;
  do {
    const result = await paseo.agents.list({
      includeBackground: true,
      filter: {
        includeArchived: true,
        includeBackground: true,
      },
      page: { limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
    });

    for (const { agent } of result.entries) {
      if (agent.internal) continue;
      const archivedAt = agent.archivedAt ?? null;
      const workspaceId = agent.workspaceId ?? null;
      const isSubagent = Boolean(agent.labels?.[PARENT_AGENT_LABEL]);
      const background = Boolean(agent.background);

      directory.set(agent.id, {
        id: agent.id,
        workspaceId,
        archivedAt,
        chat: archivedAt
          ? {
              id: agent.id,
              shortId: agent.id.slice(0, 7),
              title: agent.title ?? null,
              provider: agent.provider,
              model: agent.model ?? null,
              cwd: agent.cwd,
              workspaceId,
              workspaceName: workspaceId ? (workspaceNames.get(workspaceId) ?? null) : null,
              createdAt: agent.createdAt,
              updatedAt: agent.updatedAt,
              archivedAt,
              background,
              isSubagent,
            }
          : null,
      });
    }

    cursor = result.pageInfo.hasMore ? (result.pageInfo.nextCursor ?? undefined) : undefined;
    pages += 1;
  } while (cursor && pages < MAX_SCAN_PAGES);

  return directory;
}

export async function hardDeleteAgentIds(
  targetIds: readonly string[],
  signal: AbortSignal,
): Promise<{
  deletedIds: string[];
  failed: { id: string; error: string }[];
}> {
  const deletedIds: string[] = [];
  const failed: { id: string; error: string }[] = [];
  const queue: string[] = [];

  for (const rawId of targetIds) {
    const id = rawId.trim();
    if (!id) continue;
    if (!SAFE_ENTITY_ID.test(id)) {
      failed.push({ id, error: "Invalid agent ID format." });
      continue;
    }
    if (inFlightDeletes.has(id)) continue;
    inFlightDeletes.add(id);
    queue.push(id);
  }

  if (queue.length === 0) {
    return { deletedIds, failed };
  }

  const cli = resolvePaseoCli();
  const home = daemonHome();
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (!signal.aborted) {
      const current = nextIndex;
      nextIndex += 1;
      if (current >= queue.length) return;
      const targetId = queue[current];

      try {
        await execCommand(cli, ["--home", home, "agent", "delete", targetId, "--json"], {
          cwd: homedir(),
          timeout: DELETE_TIMEOUT_MS,
          maxBuffer: 1024 * 1024,
          signal,
        });
        deletedIds.push(targetId);
      } catch (error) {
        if (signal.aborted) return;
        const message = formatCliError(error, "Could not delete chat");
        if (/not found|unknown agent|no agent/i.test(message)) {
          deletedIds.push(targetId);
        } else {
          failed.push({ id: targetId, error: message });
        }
      } finally {
        inFlightDeletes.delete(targetId);
      }
    }
  }

  try {
    const workerCount = Math.min(DELETE_CONCURRENCY, queue.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  } finally {
    for (const id of queue) inFlightDeletes.delete(id);
  }

  return { deletedIds, failed };
}

export async function listArchivedChats(
  _input: RpcInput<typeof listArchivedChatsRpc>,
  { paseo }: PluginHandlerContext,
): Promise<RpcOutput<typeof listArchivedChatsRpc>> {
  const directory = await scanAgentDirectory(paseo);
  const chats: ArchivedChat[] = [];
  let userChats = 0;
  let backgroundChats = 0;

  for (const entry of directory.values()) {
    if (!entry.chat) continue;
    chats.push(entry.chat);
    if (entry.chat.background) {
      backgroundChats += 1;
    } else {
      userChats += 1;
    }
  }

  chats.sort((a, b) => Date.parse(b.archivedAt) - Date.parse(a.archivedAt));

  return {
    chats,
    counts: {
      userChats,
      backgroundChats,
      total: chats.length,
    },
  };
}

export async function deleteArchivedChats(
  { agentIds }: RpcInput<typeof deleteArchivedChatsRpc>,
  { paseo }: PluginHandlerContext,
  signal: AbortSignal,
): Promise<RpcOutput<typeof deleteArchivedChatsRpc>> {
  const uniqueIds = Array.from(new Set(agentIds.map((id) => id.trim()).filter(Boolean)));
  const preDeletedIds: string[] = [];
  const skippedActiveIds: string[] = [];
  const preFailed: { id: string; error: string }[] = [];
  const verifiedArchivedIds: string[] = [];

  const directory = await scanAgentDirectory(paseo);

  for (const id of uniqueIds) {
    if (!SAFE_ENTITY_ID.test(id)) {
      preFailed.push({ id, error: "Invalid agent ID format." });
      continue;
    }
    const found = directory.get(id);
    if (!found) {
      preDeletedIds.push(id);
      continue;
    }
    if (!found.archivedAt) {
      skippedActiveIds.push(id);
      continue;
    }
    verifiedArchivedIds.push(id);
  }

  const batchResult = await hardDeleteAgentIds(verifiedArchivedIds, signal);

  return {
    deletedIds: [...preDeletedIds, ...batchResult.deletedIds],
    skippedActiveIds,
    failed: [...preFailed, ...batchResult.failed],
  };
}

export async function deleteWorkspacePermanently(
  { workspaceId }: RpcInput<typeof deleteWorkspacePermanentlyRpc>,
  { paseo }: PluginHandlerContext,
  signal: AbortSignal,
): Promise<RpcOutput<typeof deleteWorkspacePermanentlyRpc>> {
  const id = workspaceId.trim();
  if (!SAFE_ENTITY_ID.test(id)) {
    throw new Error("Invalid workspace ID format.");
  }

  const targetAgentIds = new Set<string>();
  const beforeDirectory = await scanAgentDirectory(paseo);
  for (const entry of beforeDirectory.values()) {
    if (entry.workspaceId === id) targetAgentIds.add(entry.id);
  }

  try {
    await paseo.workspaces.archive(id);
  } catch {
    // Workspace may already be archived; continue cleaning up its agents.
  }

  const afterDirectory = await scanAgentDirectory(paseo);
  for (const entry of afterDirectory.values()) {
    if (entry.workspaceId === id) targetAgentIds.add(entry.id);
  }

  const { deletedIds, failed } = await hardDeleteAgentIds(Array.from(targetAgentIds), signal);

  return {
    workspaceId: id,
    deletedAgentIds: deletedIds,
    failed,
  };
}

export async function deleteAllArchivedForWorkspace(
  paseo: Paseo,
  workspaceId: string,
  signal: AbortSignal,
): Promise<void> {
  if (!SAFE_ENTITY_ID.test(workspaceId)) return;
  const directory = await scanAgentDirectory(paseo);
  const targets: string[] = [];
  for (const entry of directory.values()) {
    if (entry.workspaceId === workspaceId && entry.archivedAt) {
      targets.push(entry.id);
    }
  }
  if (targets.length > 0) {
    await hardDeleteAgentIds(targets, signal);
  }
}

export async function restoreArchivedChat(
  { agentId }: RpcInput<typeof restoreArchivedChatRpc>,
  { paseo }: PluginHandlerContext,
  signal: AbortSignal,
): Promise<RpcOutput<typeof restoreArchivedChatRpc>> {
  const id = agentId.trim();
  if (!SAFE_ENTITY_ID.test(id)) {
    throw new Error("Invalid agent ID format.");
  }

  const directory = await scanAgentDirectory(paseo);
  const found = directory.get(id);
  if (!found) {
    throw new Error("The archived chat no longer exists.");
  }

  const cli = resolvePaseoCli();
  const home = daemonHome();

  try {
    await execCommand(cli, ["--home", home, "agent", "reload", id, "--json"], {
      cwd: homedir(),
      timeout: RESTORE_TIMEOUT_MS,
      maxBuffer: 1024 * 1024,
      signal,
    });
    return { agentId: id };
  } catch (error) {
    throw new Error(formatCliError(error, "Could not restore archived chat"));
  }
}
