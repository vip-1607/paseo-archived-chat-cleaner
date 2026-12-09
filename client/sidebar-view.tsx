import type { PluginTheme, PluginWorkspaceSnapshot } from "@getpaseo/plugin";
import {
  usePaseo,
  useProject,
  useProjects,
  useRpc,
  useSettings,
  useWorkspace,
  useWorkspaces,
  type PluginSidebarViewProps,
  type ProjectRef,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import {
  copyText,
  Icon,
  Modal,
  ScrollView,
  TextInput,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { deleteWorkspacePermanentlyRpc } from "../shared/archived-chats";
import { cleanerSettings } from "../shared/settings";
import { ARCHIVED_CHATS_QUERY_KEY } from "./archived-screen";
import { usePluginMessages } from "./messages";

type StringKey = string;
type NullableKey = string | null;
type KeySet = ReadonlySet<StringKey>;
type VoidResult = void;
type AsyncVoid = Promise<VoidResult>;

interface PendingWorkspaceTarget {
  ref: WorkspaceRef;
  id: string;
  name: string;
}

type NullableTarget = PendingWorkspaceTarget | null;

const PROJECT_BADGE_PALETTE = [
  "#10B981",
  "#3B82F6",
  "#8B5CF6",
  "#F59E0B",
  "#EC4899",
  "#06B6D4",
  "#6366F1",
] as const;

function projectBadgeColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % PROJECT_BADGE_PALETTE.length;
  return PROJECT_BADGE_PALETTE[index] ?? PROJECT_BADGE_PALETTE[0];
}

function formatCompactAge(iso: string | null): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "";
  const seconds = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (seconds < 60) return "now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;
  const months = Math.floor(days / 30);
  return `${months}mo`;
}

function indicatorColor(
  indicator: PluginWorkspaceSnapshot["indicator"],
  colors: PluginTheme["colors"],
): string {
  switch (indicator) {
    case "running":
      return colors.accent;
    case "needs_input":
    case "attention":
      return colors.statusWarning;
    case "failed":
      return colors.statusDanger;
    case "done":
    default:
      return colors.statusSuccess;
  }
}

export function DeleteEnabledSidebarView(view: PluginSidebarViewProps) {
  const { t, locale } = usePluginMessages();
  const paseo = usePaseo();
  const toast = useToast();
  const queryClient = useQueryClient();
  const settings = useSettings(cleanerSettings);

  const confirmRequired =
    settings.status === "ready" ? settings.values.confirmBeforeDirectDelete : true;

  const projects = useProjects({ orderBy: "displayName" });
  const pinnedRefs = useWorkspaces({
    where: (item) => Boolean(item.pinnedAt) && !item.background && !item.archivingAt,
    orderBy: ["lastPromptAt", "desc"],
  });

  const [openMenuKey, setOpenMenuKey] = useState<NullableKey>(null);
  const [collapsedProjects, setCollapsedProjects] = useState<KeySet>(() => new Set());
  const [renameTarget, setRenameTarget] = useState<NullableTarget>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<NullableTarget>(null);

  const deleteWorkspaceRpc = useRpc(deleteWorkspacePermanentlyRpc);

  const deleteMutation = useMutation({
    mutationFn: (workspaceId: string) => deleteWorkspaceRpc({ workspaceId }),
    onSuccess: async (res) => {
      toast.show(
        t("toastDeletedWorkspace", { count: res.deletedAgentIds.length }),
        { variant: "success" },
      );
      setDeleteTarget(null);
      setOpenMenuKey(null);
      await queryClient.invalidateQueries({ queryKey: ARCHIVED_CHATS_QUERY_KEY });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : String(err));
    },
  });

  const renameMutation = useMutation({
    mutationFn: async ({ ref, title }: { ref: WorkspaceRef; title: string }) => {
      const normalized = title.trim();
      await paseo.workspaces.ref(ref).setTitle(normalized.length > 0 ? normalized : null);
    },
    onSuccess: () => {
      setRenameTarget(null);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : String(err));
    },
  });

  function toggleProjectCollapse(projectKey: string) {
    setCollapsedProjects((prev) => {
      const next = new Set<StringKey>(prev);
      if (next.has(projectKey)) next.delete(projectKey);
      else next.add(projectKey);
      return next;
    });
  }

  function requestPermanentDelete(target: PendingWorkspaceTarget) {
    setOpenMenuKey(null);
    if (confirmRequired) {
      setDeleteTarget(target);
    } else {
      deleteMutation.mutate(target.id);
    }
  }

  async function handleArchive(ref: WorkspaceRef) {
    setOpenMenuKey(null);
    try {
      await paseo.workspaces.ref(ref).archive();
      toast.show(t("toastArchivedWorkspace"), { variant: "info" });
      await queryClient.invalidateQueries({ queryKey: ARCHIVED_CHATS_QUERY_KEY });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleTogglePin(ref: WorkspaceRef, currentlyPinned: boolean) {
    setOpenMenuKey(null);
    try {
      await paseo.workspaces.ref(ref).setPinned(!currentlyPinned);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleCopyPath(directory: string) {
    setOpenMenuKey(null);
    try {
      await copyText(directory);
      toast.show(t("toastPathCopied"), { variant: "success" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  const colors = view.theme.colors;

  return (
    <View
      accessibilityLanguage={locale}
      style={{ flex: 1, backgroundColor: "transparent" }}
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 6, paddingVertical: 8, gap: 6 }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 8,
            paddingBottom: 2,
          }}
        >
          <Text
            style={{
              color: colors.foregroundMuted,
              fontSize: 11,
              fontWeight: "600",
            }}
          >
            {t("sidebarWorkspacesHeader")}
          </Text>
        </View>

        {pinnedRefs.length > 0 ? (
          <View style={{ gap: 2, paddingBottom: 4 }}>
            <Text
              style={{
                color: colors.foregroundMuted,
                fontSize: 11,
                fontWeight: "600",
                paddingHorizontal: 8,
                paddingVertical: 2,
              }}
            >
              {t("sidebarPinnedSection")}
            </Text>
            {pinnedRefs.map((reference) => (
              <SidebarWorkspaceItem
                key={`pinned-${reference.key}`}
                reference={reference}
                view={view}
                menuOpen={openMenuKey === `pinned-${reference.key}`}
                deleting={
                  deleteMutation.isPending && deleteMutation.variables === reference.id
                }
                onToggleMenu={() =>
                  setOpenMenuKey((prev) =>
                    prev === `pinned-${reference.key}` ? null : `pinned-${reference.key}`,
                  )
                }
                onCopyPath={handleCopyPath}
                onRename={(target) => {
                  setOpenMenuKey(null);
                  setRenameTarget(target);
                  setRenameDraft(target.name);
                }}
                onTogglePin={handleTogglePin}
                onArchive={handleArchive}
                onDelete={requestPermanentDelete}
              />
            ))}
          </View>
        ) : null}

        {projects.map((projectRef) => (
          <SidebarProjectGroup
            key={projectRef.key}
            reference={projectRef}
            view={view}
            collapsed={collapsedProjects.has(projectRef.key)}
            openMenuKey={openMenuKey}
            deletingWorkspaceId={
              deleteMutation.isPending ? (deleteMutation.variables ?? null) : null
            }
            newWorkspaceLabel={t("sidebarNewWorkspace")}
            onToggleCollapse={() => toggleProjectCollapse(projectRef.key)}
            onSetMenuKey={setOpenMenuKey}
            onCopyPath={handleCopyPath}
            onRename={(target) => {
              setOpenMenuKey(null);
              setRenameTarget(target);
              setRenameDraft(target.name);
            }}
            onTogglePin={handleTogglePin}
            onArchive={handleArchive}
            onDelete={requestPermanentDelete}
          />
        ))}

        {projects.length === 0 && pinnedRefs.length === 0 ? (
          <View style={{ padding: 20, alignItems: "center" }}>
            <Text style={{ color: colors.foregroundMuted, fontSize: 12 }}>
              {t("sidebarEmpty")}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      {/* Rename workspace modal */}
      <Modal
        title={t("renameModalTitle")}
        open={renameTarget !== null}
        onOpenChange={(open) => {
          if (!open && !renameMutation.isPending) setRenameTarget(null);
        }}
      >
        <Modal.Content>
          {renameTarget ? (
            <View style={{ gap: 14 }}>
              <TextInput
                value={renameDraft}
                onChangeText={setRenameDraft}
                placeholder={t("renamePlaceholder")}
                placeholderTextColor={colors.foregroundMuted}
                style={{
                  color: colors.foreground,
                  fontSize: 13,
                  paddingHorizontal: 12,
                  paddingVertical: 9,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.surface1,
                }}
              />
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "flex-end",
                  gap: 8,
                }}
              >
                <ModalActionButton
                  colors={colors}
                  label={t("cancel")}
                  disabled={renameMutation.isPending}
                  onPress={() => setRenameTarget(null)}
                />
                <ModalActionButton
                  colors={colors}
                  label={t("renameSave")}
                  primary
                  busy={renameMutation.isPending}
                  disabled={renameMutation.isPending}
                  onPress={() =>
                    renameMutation.mutate({
                      ref: renameTarget.ref,
                      title: renameDraft,
                    })
                  }
                />
              </View>
            </View>
          ) : null}
        </Modal.Content>
      </Modal>

      {/* Permanent delete confirmation modal */}
      <Modal
        title={t("deleteWorkspaceModalTitle")}
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setDeleteTarget(null);
        }}
      >
        <Modal.Content>
          {deleteTarget ? (
            <View style={{ gap: 16 }}>
              <Text style={{ color: colors.foreground, fontSize: 13, lineHeight: 19 }}>
                {t("deleteWorkspaceModalBody", { name: deleteTarget.name })}
              </Text>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "flex-end",
                  gap: 8,
                }}
              >
                <ModalActionButton
                  colors={colors}
                  label={t("cancel")}
                  disabled={deleteMutation.isPending}
                  onPress={() => setDeleteTarget(null)}
                />
                <ModalActionButton
                  colors={colors}
                  label={
                    deleteMutation.isPending
                      ? t("deleting")
                      : t("deleteWorkspaceConfirmAction")
                  }
                  danger
                  busy={deleteMutation.isPending}
                  disabled={deleteMutation.isPending}
                  onPress={() => deleteMutation.mutate(deleteTarget.id)}
                />
              </View>
            </View>
          ) : null}
        </Modal.Content>
      </Modal>
    </View>
  );
}

function SidebarProjectGroup({
  reference,
  view,
  collapsed,
  openMenuKey,
  deletingWorkspaceId,
  newWorkspaceLabel,
  onToggleCollapse,
  onSetMenuKey,
  onCopyPath,
  onRename,
  onTogglePin,
  onArchive,
  onDelete,
}: {
  reference: ProjectRef;
  view: PluginSidebarViewProps;
  collapsed: boolean;
  openMenuKey: NullableKey;
  deletingWorkspaceId: NullableKey;
  newWorkspaceLabel: string;
  onToggleCollapse(): void;
  onSetMenuKey(key: NullableKey): void;
  onCopyPath(dir: string): AsyncVoid;
  onRename(target: PendingWorkspaceTarget): void;
  onTogglePin(ref: WorkspaceRef, currentlyPinned: boolean): AsyncVoid;
  onArchive(ref: WorkspaceRef): AsyncVoid;
  onDelete(target: PendingWorkspaceTarget): void;
}) {
  const project = useProject(reference);
  const workspaces = useWorkspaces({
    where: (item) =>
      item.project.key === reference.key &&
      !item.pinnedAt &&
      !item.background &&
      !item.archivingAt,
    orderBy: ["lastPromptAt", "desc"],
  });

  if (!project || workspaces.length === 0) return null;

  const colors = view.theme.colors;
  const initial = Array.from(project.displayName.trim())[0] ?? "P";
  const badgeBg = projectBadgeColor(project.displayName);

  return (
    <View style={{ gap: 2 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          minHeight: 28,
          paddingHorizontal: 6,
          gap: 6,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={project.displayName}
          onPress={onToggleCollapse}
          style={{
            flex: 1,
            minWidth: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 7,
            paddingVertical: 4,
          }}
        >
          <View
            style={{
              width: 16,
              height: 16,
              borderRadius: 4,
              backgroundColor: badgeBg,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: "#FFFFFF", fontSize: 10, fontWeight: "700" }}>
              {initial}
            </Text>
          </View>
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              color: colors.foregroundMuted,
              fontSize: 12,
              fontWeight: "600",
            }}
          >
            {project.displayName}
          </Text>
          <Icon
            name={collapsed ? "ChevronRight" : "ChevronDown"}
            size={13}
            color={colors.foregroundMuted}
          />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${newWorkspaceLabel}: ${project.displayName}`}
          onPress={() => view.navigation.openProject(reference)}
          hitSlop={4}
          style={(state) => ({
            width: 22,
            height: 22,
            borderRadius: 5,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor:
              (state as { hovered?: boolean }).hovered || state.pressed
                ? colors.surface2
                : "transparent",
          })}
        >
          <Icon name="Plus" size={13} color={colors.foregroundMuted} />
        </Pressable>
      </View>

      {!collapsed
        ? workspaces.map((wsRef) => (
            <SidebarWorkspaceItem
              key={wsRef.key}
              reference={wsRef}
              view={view}
              menuOpen={openMenuKey === wsRef.key}
              deleting={deletingWorkspaceId === wsRef.id}
              onToggleMenu={() =>
                onSetMenuKey(openMenuKey === wsRef.key ? null : wsRef.key)
              }
              onCopyPath={onCopyPath}
              onRename={onRename}
              onTogglePin={onTogglePin}
              onArchive={onArchive}
              onDelete={onDelete}
            />
          ))
        : null}
    </View>
  );
}

function SidebarWorkspaceItem({
  reference,
  view,
  menuOpen,
  deleting,
  onToggleMenu,
  onCopyPath,
  onRename,
  onTogglePin,
  onArchive,
  onDelete,
}: {
  reference: WorkspaceRef;
  view: PluginSidebarViewProps;
  menuOpen: boolean;
  deleting: boolean;
  onToggleMenu(): void;
  onCopyPath(dir: string): AsyncVoid;
  onRename(target: PendingWorkspaceTarget): void;
  onTogglePin(ref: WorkspaceRef, currentlyPinned: boolean): AsyncVoid;
  onArchive(ref: WorkspaceRef): AsyncVoid;
  onDelete(target: PendingWorkspaceTarget): void;
}) {
  const { t } = usePluginMessages();
  const workspace = useWorkspace(reference);
  const [rowHovered, setRowHovered] = useState(false);

  if (!workspace) return null;

  const colors = view.theme.colors;
  const isActive = view.active.workspace?.key === reference.key;
  const title = workspace.title ?? workspace.name;
  const ageText = formatCompactAge(
    workspace.lastPromptAt ?? workspace.statusEnteredAt ?? workspace.createdAt,
  );
  const showQuickControls = view.layout.compact || rowHovered || menuOpen;
  const target: PendingWorkspaceTarget = {
    ref: reference,
    id: workspace.id,
    name: title,
  };

  return (
    <View style={{ gap: 4 }}>
      <View
        onPointerEnter={() => setRowHovered(true)}
        onPointerLeave={() => setRowHovered(false)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          minHeight: 30,
          paddingLeft: 10,
          paddingRight: 6,
          borderRadius: 6,
          backgroundColor: isActive
            ? colors.surface2
            : rowHovered || menuOpen
              ? colors.surface1
              : "transparent",
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={title}
          onPress={() => {
            view.navigation.openWorkspace(reference);
          }}
          onLongPress={onToggleMenu}
          style={{
            flex: 1,
            minWidth: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingVertical: 6,
          }}
        >
          <View
            style={{
              width: 6,
              height: 6,
              borderRadius: 3,
              backgroundColor: indicatorColor(workspace.indicator, colors),
            }}
          />
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              color: colors.foreground,
              fontSize: 12,
              lineHeight: 16,
              fontWeight: isActive ? "600" : "400",
            }}
          >
            {title}
          </Text>
        </Pressable>

        {deleting ? (
          <ActivityIndicator size="small" color={colors.statusDanger} />
        ) : showQuickControls ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
            <RowIconButton
              colors={colors}
              accessibilityLabel={t("menuArchive")}
              onPress={() => void onArchive(reference)}
            >
              <Icon name="Archive" size={13} color={colors.foregroundMuted} />
            </RowIconButton>
            <RowIconButton
              colors={colors}
              accessibilityLabel={t("menuDeletePermanently")}
              onPress={() => onDelete(target)}
            >
              <Icon name="Trash2" size={13} color={colors.statusDanger} />
            </RowIconButton>
            <RowIconButton
              colors={colors}
              accessibilityLabel="Menu"
              active={menuOpen}
              onPress={onToggleMenu}
            >
              <VerticalDots color={colors.foregroundMuted} />
            </RowIconButton>
          </View>
        ) : ageText ? (
          <Text
            style={{
              color: colors.foregroundMuted,
              fontSize: 11,
              paddingLeft: 6,
              paddingRight: 4,
            }}
          >
            {ageText}
          </Text>
        ) : null}
      </View>

      {/* Context menu matching Paseo's sidebar ⋮ menu + Permanent Delete */}
      {menuOpen ? (
        <View
          style={{
            marginLeft: 16,
            marginRight: 4,
            marginBottom: 4,
            paddingVertical: 4,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface1,
          }}
        >
          <ContextMenuRow
            colors={colors}
            icon="Copy"
            label={t("menuCopyPath")}
            onPress={() => void onCopyPath(workspace.directory)}
          />
          <ContextMenuRow
            colors={colors}
            icon="Pencil"
            label={t("menuRenameWorkspace")}
            onPress={() => onRename(target)}
          />
          <ContextMenuRow
            colors={colors}
            icon="Pin"
            label={workspace.pinnedAt ? t("menuUnpin") : t("menuPinTop")}
            onPress={() => void onTogglePin(reference, Boolean(workspace.pinnedAt))}
          />
          <ContextMenuRow
            colors={colors}
            icon="Archive"
            label={t("menuArchive")}
            onPress={() => void onArchive(reference)}
          />
          <View
            style={{
              height: 1,
              backgroundColor: colors.border,
              marginVertical: 3,
              marginHorizontal: 8,
            }}
          />
          <ContextMenuRow
            colors={colors}
            icon="Trash2"
            label={t("menuDeletePermanently")}
            danger
            onPress={() => onDelete(target)}
          />
        </View>
      ) : null}
    </View>
  );
}

function RowIconButton({
  colors,
  accessibilityLabel,
  active,
  onPress,
  children,
}: {
  colors: PluginTheme["colors"];
  accessibilityLabel: string;
  active?: boolean;
  onPress(): void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={3}
      style={(state) => ({
        width: 22,
        height: 22,
        borderRadius: 5,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor:
          active || (state as { hovered?: boolean }).hovered || state.pressed
            ? colors.surface2
            : "transparent",
      })}
    >
      {children}
    </Pressable>
  );
}

function VerticalDots({ color }: { color: string }) {
  return (
    <View style={{ alignItems: "center", justifyContent: "center", gap: 2 }}>
      <View style={{ width: 2.5, height: 2.5, borderRadius: 1.5, backgroundColor: color }} />
      <View style={{ width: 2.5, height: 2.5, borderRadius: 1.5, backgroundColor: color }} />
      <View style={{ width: 2.5, height: 2.5, borderRadius: 1.5, backgroundColor: color }} />
    </View>
  );
}

function ContextMenuRow({
  colors,
  icon,
  label,
  danger,
  onPress,
}: {
  colors: PluginTheme["colors"];
  icon: string;
  label: string;
  danger?: boolean;
  onPress(): void;
}) {
  const fg = danger ? colors.statusDanger : colors.foreground;
  const iconColor = danger ? colors.statusDanger : colors.foregroundMuted;

  return (
    <Pressable
      accessibilityRole="menuitem"
      onPress={onPress}
      style={(state) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        paddingHorizontal: 10,
        paddingVertical: 7,
        marginHorizontal: 4,
        borderRadius: 6,
        backgroundColor:
          (state as { hovered?: boolean }).hovered || state.pressed
            ? colors.surface2
            : "transparent",
      })}
    >
      <Icon name={icon} size={13} color={iconColor} />
      <Text
        style={{
          color: fg,
          fontSize: 12,
          fontWeight: danger ? "600" : "400",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function ModalActionButton({
  colors,
  label,
  primary,
  danger,
  busy,
  disabled,
  onPress,
}: {
  colors: PluginTheme["colors"];
  label: string;
  primary?: boolean;
  danger?: boolean;
  busy?: boolean;
  disabled?: boolean;
  onPress(): void;
}) {
  const bg = danger
    ? colors.statusDanger
    : primary
      ? colors.accent
      : colors.surface1;
  const fg = danger
    ? "#FFFFFF"
    : primary
      ? colors.accentForeground
      : colors.foreground;

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={(state) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 13,
        paddingVertical: 8,
        borderRadius: 7,
        borderWidth: danger || primary ? 0 : 1,
        borderColor: colors.border,
        backgroundColor: bg,
        opacity: disabled ? 0.55 : state.pressed ? 0.85 : 1,
      })}
    >
      {busy ? <ActivityIndicator size="small" color={fg} /> : null}
      <Text style={{ color: fg, fontSize: 12, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}
