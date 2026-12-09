import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc, type PluginScreenProps } from "@getpaseo/plugin/client";
import {
  AgentChat,
  FlatList,
  Icon,
  Modal,
  ProviderIcon,
  TextInput,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import {
  deleteArchivedChatsRpc,
  listArchivedChatsRpc,
  restoreArchivedChatRpc,
  type ArchivedChat,
} from "../shared/archived-chats";
import { usePluginMessages } from "./messages";

export const ARCHIVED_CHATS_QUERY_KEY = ["archived-chat-cleaner", "list"] as const;

type StringId = string;
type NullableId = string | null;
type NullableChat = ArchivedChat | null;
type PendingBatch = readonly ArchivedChat[] | null;
type IdSet = ReadonlySet<StringId>;

function folderName(cwd: string): string {
  const trimmed = cwd.replace(/[\\/]+$/, "");
  const parts = trimmed.split(/[\\/]/).filter(Boolean);
  return parts.at(-1) || cwd;
}

export function ArchivedChatsScreen({ theme, layout, params }: PluginScreenProps) {
  const { t, locale } = usePluginMessages();
  const toast = useToast();
  const queryClient = useQueryClient();

  const listArchived = useRpc(listArchivedChatsRpc);
  const deleteArchived = useRpc(deleteArchivedChatsRpc);
  const restoreArchived = useRpc(restoreArchivedChatRpc);

  const [searchQuery, setSearchQuery] = useState("");
  const [includeBackground, setIncludeBackground] = useState(false);
  const [workspaceFilterId, setWorkspaceFilterId] = useState<NullableId>(
    params.workspaceId ? params.workspaceId : null,
  );
  const [selectedIds, setSelectedIds] = useState<IdSet>(() => new Set());
  const [inlineConfirmId, setInlineConfirmId] = useState<NullableId>(null);
  const [pendingBatch, setPendingBatch] = useState<PendingBatch>(null);
  const [previewChat, setPreviewChat] = useState<NullableChat>(null);
  const handledConfirmAllParam = useRef(false);

  useEffect(() => {
    setWorkspaceFilterId(params.workspaceId ? params.workspaceId : null);
  }, [params.workspaceId]);

  const archivedQuery = useQuery({
    queryKey: ARCHIVED_CHATS_QUERY_KEY,
    queryFn: () => listArchived({}),
  });

  const allChats = archivedQuery.data?.chats ?? [];
  const counts = archivedQuery.data?.counts ?? { userChats: 0, backgroundChats: 0, total: 0 };

  const visibleChats = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLowerCase();
    return allChats.filter((chat) => {
      if (!includeBackground && chat.background) return false;
      if (workspaceFilterId && chat.workspaceId !== workspaceFilterId) return false;
      if (!normalizedSearch) return true;

      const haystack = [
        chat.title ?? "",
        chat.provider,
        chat.model ?? "",
        chat.workspaceName ?? "",
        chat.cwd,
        chat.shortId,
        chat.id,
      ]
        .join(" ")
        .toLowerCase();

      return haystack.includes(normalizedSearch);
    });
  }, [allChats, includeBackground, workspaceFilterId, searchQuery]);

  // Keep selection pruned to existing visible/loaded items.
  useEffect(() => {
    if (selectedIds.size === 0) return;
    const existing = new Set(allChats.map((chat) => chat.id));
    let changed = false;
    const next = new Set<StringId>();
    for (const id of selectedIds) {
      if (existing.has(id)) {
        next.add(id);
      } else {
        changed = true;
      }
    }
    if (changed) setSelectedIds(next);
  }, [allChats, selectedIds]);

  // Support Command Center / slash command `confirmAll=1` launch parameter.
  useEffect(() => {
    if (params.confirmAll !== "1") {
      handledConfirmAllParam.current = false;
      return;
    }
    if (handledConfirmAllParam.current || !archivedQuery.data) return;
    handledConfirmAllParam.current = true;
    if (visibleChats.length > 0) {
      setPendingBatch(visibleChats);
    }
  }, [params.confirmAll, archivedQuery.data, visibleChats]);

  const deleteMutation = useMutation({
    mutationFn: (agentIds: string[]) => deleteArchived({ agentIds }),
    onSuccess: async (result) => {
      if (result.deletedIds.length > 0) {
        toast.show(t("toastDeleted", { count: result.deletedIds.length }), {
          variant: "success",
        });
      }
      if (result.skippedActiveIds.length > 0) {
        toast.show(t("toastSkippedActive", { count: result.skippedActiveIds.length }), {
          variant: "warning",
        });
      }
      if (result.failed.length > 0) {
        toast.error(
          t("toastDeleteFailed", {
            count: result.failed.length,
            detail: result.failed[0]?.error ?? "",
          }),
        );
      }

      const deletedSet = new Set(result.deletedIds);
      setSelectedIds((prev) => {
        if (prev.size === 0) return prev;
        const next = new Set<StringId>();
        for (const id of prev) {
          if (!deletedSet.has(id)) next.add(id);
        }
        return next;
      });
      setInlineConfirmId((prev) => (prev && deletedSet.has(prev) ? null : prev));
      setPreviewChat((prev) => (prev && deletedSet.has(prev.id) ? null : prev));
      setPendingBatch(null);

      await queryClient.invalidateQueries({ queryKey: ARCHIVED_CHATS_QUERY_KEY });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : String(error));
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (agentId: string) => restoreArchived({ agentId }),
    onSuccess: async ({ agentId }) => {
      toast.show(t("toastRestored"), { variant: "success" });
      setPreviewChat((prev) => (prev?.id === agentId ? null : prev));
      setSelectedIds((prev) => {
        if (!prev.has(agentId)) return prev;
        const next = new Set(prev);
        next.delete(agentId);
        return next;
      });
      await queryClient.invalidateQueries({ queryKey: ARCHIVED_CHATS_QUERY_KEY });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : String(error));
    },
  });

  const visibleSelectedChats = useMemo(
    () => visibleChats.filter((chat) => selectedIds.has(chat.id)),
    [visibleChats, selectedIds],
  );

  const allVisibleSelected =
    visibleChats.length > 0 && visibleSelectedChats.length === visibleChats.length;

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function toggleSelectAllVisible() {
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleChats.map((c) => c.id));
      setSelectedIds((prev) => {
        const next = new Set<StringId>();
        for (const id of prev) {
          if (!visibleSet.has(id)) next.add(id);
        }
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const chat of visibleChats) next.add(chat.id);
        return next;
      });
    }
  }

  function formatRelativeTime(iso: string): string {
    const parsed = Date.parse(iso);
    if (Number.isNaN(parsed)) return iso;
    const seconds = Math.max(0, Math.round((Date.now() - parsed) / 1000));
    if (seconds < 60) return t("justNow");
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return t("minutesAgo", { count: minutes });
    const hours = Math.round(minutes / 60);
    if (hours < 24) return t("hoursAgo", { count: hours });
    const days = Math.round(hours / 24);
    if (days < 30) return t("daysAgo", { count: days });
    return new Date(parsed).toLocaleDateString(locale);
  }

  const busy = deleteMutation.isPending || restoreMutation.isPending;
  const pad = layout.compact ? 14 : 24;
  const colors = theme.colors;
  const canPreviewTimeline = typeof AgentChat === "function";

  return (
    <View
      accessibilityLanguage={locale}
      style={{ flex: 1, backgroundColor: colors.surface0 }}
    >
      {/* Top header & controls */}
      <View
        style={{
          paddingHorizontal: pad,
          paddingTop: layout.compact ? 12 : 18,
          paddingBottom: 12,
          gap: 12,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
          backgroundColor: colors.surface0,
        }}
      >
        <View style={{ gap: 4 }}>
          <Text style={{ color: colors.foregroundMuted, fontSize: 13 }}>
            {t("headerSubtitle")}
          </Text>
          {archivedQuery.data ? (
            <Text style={{ color: colors.foreground, fontSize: 12, fontWeight: "600" }}>
              {counts.backgroundChats > 0
                ? t("summaryCounts", {
                    visible: visibleChats.length,
                    userCount: counts.userChats,
                    bgCount: counts.backgroundChats,
                  })
                : t("summaryUserOnly", { visible: visibleChats.length })}
            </Text>
          ) : null}
        </View>

        {/* Search & filter row */}
        <View
          style={{
            flexDirection: layout.compact ? "column" : "row",
            alignItems: layout.compact ? "stretch" : "center",
            gap: 8,
          }}
        >
          <View
            style={{
              flex: layout.compact ? undefined : 1,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 10,
              height: 36,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface1,
            }}
          >
            <Icon name="Search" size={15} color={colors.foregroundMuted} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={t("searchPlaceholder")}
              placeholderTextColor={colors.foregroundMuted}
              style={{
                flex: 1,
                color: colors.foreground,
                fontSize: 13,
                paddingVertical: 0,
              }}
            />
            {searchQuery.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("clearSearch")}
                onPress={() => setSearchQuery("")}
                hitSlop={6}
              >
                <Icon name="X" size={14} color={colors.foregroundMuted} />
              </Pressable>
            ) : null}
          </View>

          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            {workspaceFilterId ? (
              <ToolbarButton
                theme={theme}
                icon="X"
                label={t("workspaceFilterActive")}
                active
                onPress={() => setWorkspaceFilterId(null)}
              />
            ) : null}

            {counts.backgroundChats > 0 || includeBackground ? (
              <ToolbarButton
                theme={theme}
                icon="Bot"
                label={t("includeBackground", { count: counts.backgroundChats })}
                active={includeBackground}
                onPress={() => setIncludeBackground((value) => !value)}
              />
            ) : null}

            <ToolbarButton
              theme={theme}
              icon="RefreshCw"
              label={layout.compact ? undefined : t("refresh")}
              accessibilityLabel={t("refresh")}
              disabled={archivedQuery.isFetching || busy}
              onPress={() => void archivedQuery.refetch()}
            />
          </View>
        </View>

        {/* Bulk selection & delete bar */}
        {visibleChats.length > 0 ? (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              paddingTop: 2,
            }}
          >
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: allVisibleSelected }}
              disabled={busy}
              onPress={toggleSelectAllVisible}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingVertical: 4,
              }}
            >
              <CheckboxBox theme={theme} checked={allVisibleSelected} />
              <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "500" }}>
                {allVisibleSelected ? t("deselectAll") : t("selectAll")}
              </Text>
              {visibleSelectedChats.length > 0 ? (
                <Text style={{ color: colors.foregroundMuted, fontSize: 12 }}>
                  ({t("selectedCount", { count: visibleSelectedChats.length })})
                </Text>
              ) : null}
            </Pressable>

            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              {visibleSelectedChats.length > 0 ? (
                <DangerButton
                  theme={theme}
                  icon="Trash2"
                  label={t("deleteSelected", { count: visibleSelectedChats.length })}
                  disabled={busy}
                  solid={false}
                  onPress={() => setPendingBatch(visibleSelectedChats)}
                />
              ) : null}

              <DangerButton
                theme={theme}
                icon="Trash2"
                label={t("deleteAllVisible", { count: visibleChats.length })}
                disabled={busy}
                solid
                onPress={() => setPendingBatch(visibleChats)}
              />
            </View>
          </View>
        ) : null}
      </View>

      {/* Main list / empty / error states */}
      {archivedQuery.isError ? (
        <StateMessage
          theme={theme}
          icon="TriangleAlert"
          title={String(archivedQuery.error)}
        />
      ) : !archivedQuery.data ? (
        <StateMessage theme={theme} loading title={t("emptyLoading")} />
      ) : visibleChats.length === 0 ? (
        allChats.length === 0 ? (
          <StateMessage
            theme={theme}
            icon="Trash2"
            title={t("emptyNoArchivedTitle")}
            body={t("emptyNoArchivedBody")}
          />
        ) : !includeBackground &&
          !workspaceFilterId &&
          searchQuery.trim().length === 0 &&
          counts.backgroundChats > 0 ? (
          <StateMessage
            theme={theme}
            icon="Bot"
            title={t("emptyNoArchivedTitle")}
            body={t("emptyNoArchivedWithHiddenBg", { count: counts.backgroundChats })}
          />
        ) : (
          <StateMessage
            theme={theme}
            icon="Search"
            title={t("emptyNoMatchTitle")}
            body={t("emptyNoMatchBody")}
          />
        )
      ) : (
        <FlatList
          data={visibleChats}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{
            paddingHorizontal: pad,
            paddingVertical: 12,
            gap: 8,
          }}
          renderItem={({ item }) => (
            <ArchivedChatRow
              theme={theme}
              compact={layout.compact}
              chat={item}
              selected={selectedIds.has(item.id)}
              confirmingDelete={inlineConfirmId === item.id}
              deletingThis={
                deleteMutation.isPending &&
                (deleteMutation.variables?.includes(item.id) ?? false)
              }
              restoringThis={
                restoreMutation.isPending && restoreMutation.variables === item.id
              }
              disabled={busy}
              canPreview={canPreviewTimeline}
              archivedLabel={t("archivedAgo", { time: formatRelativeTime(item.archivedAt) })}
              untitledLabel={t("untitled")}
              backgroundLabel={t("backgroundBadge")}
              subagentLabel={t("subagentBadge")}
              previewLabel={t("preview")}
              restoreLabel={t("restore")}
              deleteLabel={t("delete")}
              confirmInlineLabel={t("confirmInline")}
              cancelLabel={t("cancel")}
              onToggleSelect={() => toggleSelect(item.id)}
              onPreview={() => setPreviewChat(item)}
              onRestore={() => restoreMutation.mutate(item.id)}
              onRequestDelete={() => setInlineConfirmId(item.id)}
              onCancelDelete={() => setInlineConfirmId(null)}
              onConfirmDelete={() => deleteMutation.mutate([item.id])}
            />
          )}
        />
      )}

      {/* Batch / Delete-all confirmation modal */}
      <Modal
        title={t("confirmModalTitle")}
        open={pendingBatch !== null}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setPendingBatch(null);
        }}
      >
        <Modal.Content>
          {pendingBatch ? (
            <View style={{ gap: 16 }}>
              <View
                style={{
                  padding: 12,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: colors.statusDanger,
                  backgroundColor: colors.surface1,
                  gap: 6,
                }}
              >
                <Text style={{ color: colors.foreground, fontSize: 13, lineHeight: 19 }}>
                  {t("confirmModalMessage", { count: pendingBatch.length })}
                </Text>
              </View>

              <View
                style={{
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.surface1,
                  padding: 10,
                  gap: 6,
                }}
              >
                {pendingBatch.slice(0, 5).map((chat) => (
                  <View
                    key={chat.id}
                    style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
                  >
                    <ProviderIcon provider={chat.provider} size={14} />
                    <Text
                      numberOfLines={1}
                      style={{ flex: 1, color: colors.foreground, fontSize: 12 }}
                    >
                      {chat.title?.trim() || t("untitled")}
                    </Text>
                    <Text style={{ color: colors.foregroundMuted, fontSize: 11 }}>
                      {chat.shortId}
                    </Text>
                  </View>
                ))}
                {pendingBatch.length > 5 ? (
                  <Text style={{ color: colors.foregroundMuted, fontSize: 12, paddingTop: 2 }}>
                    {t("confirmModalMore", { count: pendingBatch.length - 5 })}
                  </Text>
                ) : null}
              </View>

              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "flex-end",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <ToolbarButton
                  theme={theme}
                  label={t("cancel")}
                  disabled={deleteMutation.isPending}
                  onPress={() => setPendingBatch(null)}
                />
                <DangerButton
                  theme={theme}
                  icon="Trash2"
                  label={
                    deleteMutation.isPending
                      ? t("deleting")
                      : t("confirmModalAction", { count: pendingBatch.length })
                  }
                  busy={deleteMutation.isPending}
                  disabled={deleteMutation.isPending}
                  solid
                  onPress={() =>
                    deleteMutation.mutate(pendingBatch.map((chat) => chat.id))
                  }
                />
              </View>
            </View>
          ) : null}
        </Modal.Content>
      </Modal>

      {/* Archived conversation preview modal */}
      <Modal
        title={previewChat?.title?.trim() || t("untitled")}
        open={previewChat !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setPreviewChat(null);
        }}
      >
        <Modal.Content
          scrollable={false}
          contentContainerStyle={{
            padding: 0,
            gap: 0,
            height: layout.compact ? 460 : 560,
          }}
        >
          {previewChat ? (
            <View style={{ flex: 1, minHeight: 0 }}>
              <View
                style={{
                  paddingHorizontal: 16,
                  paddingVertical: 10,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.border,
                  backgroundColor: colors.surface1,
                  gap: 2,
                }}
              >
                <Text
                  numberOfLines={1}
                  style={{ color: colors.foreground, fontSize: 12, fontWeight: "500" }}
                >
                  {previewChat.model
                    ? `${previewChat.provider} · ${previewChat.model}`
                    : previewChat.provider}{" "}
                  · {t("archivedAgo", { time: formatRelativeTime(previewChat.archivedAt) })}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{ color: colors.foregroundMuted, fontSize: 11 }}
                >
                  {previewChat.cwd}
                </Text>
              </View>

              <View style={{ flex: 1, minHeight: 0, backgroundColor: colors.surface0 }}>
                {canPreviewTimeline ? (
                  <AgentChat agentId={previewChat.id} composer={false} />
                ) : (
                  <StateMessage
                    theme={theme}
                    icon="ArchiveRestore"
                    title={t("previewModalFallback")}
                  />
                )}
              </View>

              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "flex-end",
                  alignItems: "center",
                  gap: 8,
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  borderTopWidth: 1,
                  borderTopColor: colors.border,
                  backgroundColor: colors.surface1,
                }}
              >
                <ToolbarButton
                  theme={theme}
                  icon="RotateCcw"
                  label={restoreMutation.isPending ? t("restoring") : t("restore")}
                  disabled={busy}
                  onPress={() => restoreMutation.mutate(previewChat.id)}
                />
                <DangerButton
                  theme={theme}
                  icon="Trash2"
                  label={deleteMutation.isPending ? t("deleting") : t("confirmInline")}
                  busy={deleteMutation.isPending}
                  disabled={busy}
                  solid
                  onPress={() => deleteMutation.mutate([previewChat.id])}
                />
              </View>
            </View>
          ) : null}
        </Modal.Content>
      </Modal>
    </View>
  );
}

function ArchivedChatRow({
  theme,
  compact,
  chat,
  selected,
  confirmingDelete,
  deletingThis,
  restoringThis,
  disabled,
  canPreview,
  archivedLabel,
  untitledLabel,
  backgroundLabel,
  subagentLabel,
  previewLabel,
  restoreLabel,
  deleteLabel,
  confirmInlineLabel,
  cancelLabel,
  onToggleSelect,
  onPreview,
  onRestore,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  theme: PluginTheme;
  compact: boolean;
  chat: ArchivedChat;
  selected: boolean;
  confirmingDelete: boolean;
  deletingThis: boolean;
  restoringThis: boolean;
  disabled: boolean;
  canPreview: boolean;
  archivedLabel: string;
  untitledLabel: string;
  backgroundLabel: string;
  subagentLabel: string;
  previewLabel: string;
  restoreLabel: string;
  deleteLabel: string;
  confirmInlineLabel: string;
  cancelLabel: string;
  onToggleSelect(): void;
  onPreview(): void;
  onRestore(): void;
  onRequestDelete(): void;
  onCancelDelete(): void;
  onConfirmDelete(): void;
}) {
  const colors = theme.colors;
  const displayTitle = chat.title?.trim() || untitledLabel;
  const modelText = chat.model ? `${chat.provider} · ${chat.model}` : chat.provider;
  const locationText = chat.workspaceName || folderName(chat.cwd);

  return (
    <View
      style={{
        flexDirection: compact ? "column" : "row",
        alignItems: compact ? "stretch" : "center",
        gap: compact ? 10 : 12,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: selected ? colors.accent : colors.border,
        backgroundColor: colors.surface1,
      }}
    >
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={displayTitle}
        disabled={disabled}
        onPress={onToggleSelect}
        style={{
          flex: compact ? undefined : 1,
          minWidth: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
        }}
      >
        <CheckboxBox theme={theme} checked={selected} />
        <ProviderIcon provider={chat.provider} size={18} />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text
              numberOfLines={1}
              style={{
                flexShrink: 1,
                color: colors.foreground,
                fontSize: 13,
                fontWeight: "600",
              }}
            >
              {displayTitle}
            </Text>
            {chat.background ? (
              <BadgePill theme={theme} label={backgroundLabel} />
            ) : null}
            {chat.isSubagent ? (
              <BadgePill theme={theme} label={subagentLabel} />
            ) : null}
          </View>
          <Text numberOfLines={1} style={{ color: colors.foregroundMuted, fontSize: 11 }}>
            {archivedLabel} · {modelText} · {locationText}
          </Text>
        </View>
      </Pressable>

      {/* Row actions */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: 6,
        }}
      >
        {deletingThis || restoringThis ? (
          <ActivityIndicator size="small" color={colors.foregroundMuted} />
        ) : confirmingDelete ? (
          <>
            <ToolbarButton
              theme={theme}
              label={cancelLabel}
              disabled={disabled}
              onPress={onCancelDelete}
            />
            <DangerButton
              theme={theme}
              icon="Trash2"
              label={confirmInlineLabel}
              disabled={disabled}
              solid
              onPress={onConfirmDelete}
            />
          </>
        ) : (
          <>
            {canPreview ? (
              <ToolbarButton
                theme={theme}
                icon="Eye"
                label={compact ? undefined : previewLabel}
                accessibilityLabel={previewLabel}
                disabled={disabled}
                onPress={onPreview}
              />
            ) : null}
            <ToolbarButton
              theme={theme}
              icon="RotateCcw"
              label={compact ? undefined : restoreLabel}
              accessibilityLabel={restoreLabel}
              disabled={disabled}
              onPress={onRestore}
            />
            <DangerButton
              theme={theme}
              icon="Trash2"
              label={compact ? undefined : deleteLabel}
              accessibilityLabel={deleteLabel}
              disabled={disabled}
              solid={false}
              onPress={onRequestDelete}
            />
          </>
        )}
      </View>
    </View>
  );
}

function CheckboxBox({ theme, checked }: { theme: PluginTheme; checked: boolean }) {
  const colors = theme.colors;
  return (
    <View
      style={{
        width: 18,
        height: 18,
        borderRadius: 5,
        borderWidth: 1.5,
        borderColor: checked ? colors.accent : colors.border,
        backgroundColor: checked ? colors.accent : colors.surface0,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {checked ? <Icon name="Check" size={12} color={colors.accentForeground} /> : null}
    </View>
  );
}

function BadgePill({ theme, label }: { theme: PluginTheme; label: string }) {
  return (
    <View
      style={{
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface2,
      }}
    >
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 10 }}>{label}</Text>
    </View>
  );
}

function ToolbarButton({
  theme,
  icon,
  label,
  accessibilityLabel,
  active,
  disabled,
  onPress,
}: {
  theme: PluginTheme;
  icon?: string;
  label?: string;
  accessibilityLabel?: string;
  active?: boolean;
  disabled?: boolean;
  onPress(): void;
}) {
  const colors = theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={onPress}
      style={(state) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: 32,
        paddingHorizontal: label ? 10 : 8,
        borderRadius: 7,
        borderWidth: 1,
        borderColor: active ? colors.accent : colors.border,
        backgroundColor: active
          ? colors.surface2
          : (state as { hovered?: boolean }).hovered || state.pressed
            ? colors.surface2
            : colors.surface1,
        opacity: disabled ? 0.5 : 1,
      })}
    >
      {icon ? (
        <Icon
          name={icon}
          size={14}
          color={active ? colors.accent : colors.foreground}
        />
      ) : null}
      {label ? (
        <Text
          style={{
            color: active ? colors.accent : colors.foreground,
            fontSize: 12,
            fontWeight: "500",
          }}
        >
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
}

function DangerButton({
  theme,
  icon,
  label,
  accessibilityLabel,
  busy,
  disabled,
  solid,
  onPress,
}: {
  theme: PluginTheme;
  icon?: string;
  label?: string;
  accessibilityLabel?: string;
  busy?: boolean;
  disabled?: boolean;
  solid: boolean;
  onPress(): void;
}) {
  const colors = theme.colors;
  const fg = solid ? "#FFFFFF" : colors.statusDanger;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={onPress}
      style={(state) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: 32,
        paddingHorizontal: label ? 11 : 8,
        borderRadius: 7,
        borderWidth: 1,
        borderColor: colors.statusDanger,
        backgroundColor: solid
          ? colors.statusDanger
          : (state as { hovered?: boolean }).hovered || state.pressed
            ? colors.surface2
            : colors.surface1,
        opacity: disabled ? 0.55 : state.pressed ? 0.85 : 1,
      })}
    >
      {busy ? (
        <ActivityIndicator size="small" color={fg} />
      ) : icon ? (
        <Icon name={icon} size={14} color={fg} />
      ) : null}
      {label ? (
        <Text style={{ color: fg, fontSize: 12, fontWeight: "600" }}>{label}</Text>
      ) : null}
    </Pressable>
  );
}

function StateMessage({
  theme,
  icon,
  title,
  body,
  loading,
}: {
  theme: PluginTheme;
  icon?: string;
  title: string;
  body?: string;
  loading?: boolean;
}) {
  const colors = theme.colors;
  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        padding: 32,
        gap: 10,
      }}
    >
      {loading ? <ActivityIndicator color={colors.foregroundMuted} /> : null}
      {icon ? <Icon name={icon} size={28} color={colors.foregroundMuted} /> : null}
      <Text
        selectable
        style={{
          color: colors.foreground,
          fontSize: 14,
          fontWeight: "600",
          textAlign: "center",
          maxWidth: 420,
        }}
      >
        {title}
      </Text>
      {body ? (
        <Text
          selectable
          style={{
            color: colors.foregroundMuted,
            fontSize: 12,
            lineHeight: 18,
            textAlign: "center",
            maxWidth: 420,
          }}
        >
          {body}
        </Text>
      ) : null}
    </View>
  );
}
