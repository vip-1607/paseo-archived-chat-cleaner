import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  deleteAllArchivedForWorkspace,
  deleteArchivedChats,
  deleteWorkspacePermanently,
  hardDeleteAgentIds,
  listArchivedChats,
  restoreArchivedChat,
} from "./server/archived-chats";
import {
  deleteArchivedChatsRpc,
  deleteWorkspacePermanentlyRpc,
  listArchivedChatsRpc,
  restoreArchivedChatRpc,
} from "./shared/archived-chats";
import { cleanerSettings } from "./shared/settings";

const AUTO_DELETE_SETTLE_MS = 350;

export default function contribute(server: PluginServerContext) {
  const shutdown = new AbortController();
  const pendingTimers = new Set<ReturnType<typeof setTimeout>>();
  const settings = server.registerSettings(cleanerSettings);

  let autoDeleteOnArchive = false;

  void settings
    .read()
    .then((state) => {
      if (state.status === "ready") {
        autoDeleteOnArchive = state.values.autoDeleteOnArchive;
      }
    })
    .catch(() => {});

  const unsubscribeSettings = settings.subscribe((state) => {
    if (state.status === "ready") {
      autoDeleteOnArchive = state.values.autoDeleteOnArchive;
    }
  });

  function scheduleTask(fn: () => Promise<void>) {
    if (shutdown.signal.aborted) return;
    const timer = setTimeout(() => {
      pendingTimers.delete(timer);
      if (!shutdown.signal.aborted) {
        void fn().catch((error) => {
          console.warn("[archived-chat-cleaner] Auto-delete hook failed:", error);
        });
      }
    }, AUTO_DELETE_SETTLE_MS);
    pendingTimers.add(timer);
  }

  const removeAgentArchiveHook = server.addHook("agent.archive.after", async ({ agent }) => {
    if (!autoDeleteOnArchive || agent.background || shutdown.signal.aborted) return;
    scheduleTask(async () => {
      await hardDeleteAgentIds([agent.id], shutdown.signal);
    });
  });

  const removeWorkspaceArchiveHook = server.addHook(
    "workspace.archive.after",
    async ({ workspace }, { paseo }) => {
      if (!autoDeleteOnArchive || shutdown.signal.aborted) return;
      scheduleTask(async () => {
        await deleteAllArchivedForWorkspace(paseo, workspace.id, shutdown.signal);
      });
    },
  );

  server.handle(listArchivedChatsRpc, listArchivedChats);
  server.handle(deleteArchivedChatsRpc, (input, context) =>
    deleteArchivedChats(input, context, shutdown.signal),
  );
  server.handle(restoreArchivedChatRpc, (input, context) =>
    restoreArchivedChat(input, context, shutdown.signal),
  );
  server.handle(deleteWorkspacePermanentlyRpc, (input, context) =>
    deleteWorkspacePermanently(input, context, shutdown.signal),
  );

  return async () => {
    shutdown.abort();
    for (const timer of pendingTimers) clearTimeout(timer);
    pendingTimers.clear();
    removeAgentArchiveHook();
    removeWorkspaceArchiveHook();
    await unsubscribeSettings();
  };
}
