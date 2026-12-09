import {
  useRpc,
  type PluginClientContext,
  type PluginSidebarItemProps,
} from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { Text, View } from "react-native";
import { ARCHIVED_CHATS_QUERY_KEY, ArchivedChatsScreen } from "./client/archived-screen";
import { messages, usePluginMessages } from "./client/messages";
import { createCleanerSettingsScreen } from "./client/settings-screen";
import { DeleteEnabledSidebarView } from "./client/sidebar-view";
import {
  deleteWorkspacePermanentlyRpc,
  listArchivedChatsRpc,
} from "./shared/archived-chats";

const SCREEN_ID = "archived-chats";

function ArchivedChatsSidebarItem({
  theme,
  currentScreen,
  openScreen,
}: PluginSidebarItemProps) {
  const { t } = usePluginMessages();
  const listArchived = useRpc(listArchivedChatsRpc);
  const query = useQuery({
    queryKey: ARCHIVED_CHATS_QUERY_KEY,
    queryFn: () => listArchived({}),
    staleTime: 15_000,
    refetchInterval: 30_000,
  });

  const userCount = query.data?.counts.userChats ?? 0;

  return (
    <SidebarRow
      icon="Trash2"
      label={t("sidebarTitle")}
      active={currentScreen?.screenId === SCREEN_ID}
      onPress={() => openScreen({ screenId: SCREEN_ID })}
      trailing={
        userCount > 0 ? (
          <View
            style={{
              paddingHorizontal: 6,
              paddingVertical: 1,
              borderRadius: 999,
              backgroundColor: theme.colors.surface2,
              borderWidth: 1,
              borderColor: theme.colors.border,
            }}
          >
            <Text
              style={{
                color: theme.colors.foregroundMuted,
                fontSize: 11,
                fontWeight: "600",
              }}
            >
              {userCount}
            </Text>
          </View>
        ) : undefined
      }
    />
  );
}

export default function contribute(client: PluginClientContext) {
  const CleanerSettingsScreen = createCleanerSettingsScreen(() =>
    client.openScreen({ screenId: SCREEN_ID }),
  );

  client.addScreen({
    id: SCREEN_ID,
    title: messages.message("screenTitle"),
    Component: ArchivedChatsScreen,
  });

  client.addSidebarHeaderItem({
    id: SCREEN_ID,
    title: messages.message("sidebarTitle"),
    Component: ArchivedChatsSidebarItem,
  });

  client.addSidebarView({
    id: "workspaces-with-delete",
    title: messages.message("sidebarViewTitle"),
    description: messages.message("sidebarViewDescription"),
    Component: DeleteEnabledSidebarView,
  });

  client.addSettingsScreen({
    id: "settings",
    title: messages.message("settingsTitle"),
    icon: "Trash2",
    Component: CleanerSettingsScreen,
  });

  client.addCommandCenterItem({
    id: "open-archived-chats",
    title: messages.message("openManagerCommand"),
    icon: "Trash2",
    keywords: [
      "archive",
      "archived",
      "delete",
      "clean",
      "trash",
      "history",
      "보관",
      "아카이브",
      "삭제",
      "정리",
    ],
    context: "global",
    onSelect({ openScreen }) {
      openScreen({ screenId: SCREEN_ID });
    },
  });

  client.addCommandCenterItem({
    id: "delete-all-archived-chats",
    title: messages.message("deleteAllCommand"),
    icon: "Trash2",
    keywords: [
      "archive",
      "archived",
      "delete",
      "all",
      "purge",
      "clear",
      "보관",
      "전체",
      "삭제",
    ],
    context: "global",
    onSelect({ openScreen }) {
      openScreen({ screenId: SCREEN_ID, params: { confirmAll: "1" } });
    },
  });

  client.addCommandCenterItem({
    id: "workspace-archived-chats",
    title: messages.message("workspaceCleanCommand"),
    icon: "Trash2",
    keywords: ["archive", "archived", "delete", "workspace", "보관", "워크스페이스", "삭제"],
    context: "workspace",
    onSelect({ workspace, openScreen }) {
      openScreen({
        screenId: SCREEN_ID,
        params: { workspaceId: workspace.id },
      });
    },
  });

  client.addCommandCenterItem({
    id: "delete-current-workspace-permanently",
    title: messages.message("deleteCurrentWorkspaceCommand"),
    icon: "Trash2",
    keywords: ["delete", "permanent", "workspace", "remove", "영구", "삭제", "워크스페이스"],
    context: "workspace",
    async onSelect({ workspace, rpc }) {
      await rpc(deleteWorkspacePermanentlyRpc, { workspaceId: workspace.id });
    },
  });

  client.addSlashCommand({
    name: "archived-clean",
    description: messages.message("slashDescription"),
    argumentHint: messages.message("slashHint"),
    context: "agent",
    onSubmit({ args, openScreen }) {
      const normalized = args.trim().toLowerCase();
      if (normalized === "all") {
        openScreen({ screenId: SCREEN_ID, params: { confirmAll: "1" } });
      } else {
        openScreen({ screenId: SCREEN_ID });
      }
    },
  });

  return () => {};
}
