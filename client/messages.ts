import {
  defineTranslations,
  useSettings,
  useTranslation,
} from "@getpaseo/plugin/client";
import { useCallback } from "react";
import {
  cleanerSettings,
  type PluginLanguagePreference,
} from "../shared/settings";

const enMessages = {
  screenTitle: "Archived chats",
  sidebarTitle: "Archived chats",
  sidebarViewTitle: "Workspaces (with Delete)",
  sidebarViewDescription:
    "Project-grouped workspace list with a direct permanent Delete option in every row menu.",
  settingsTitle: "Archived chat cleaner",
  openManagerCommand: "Manage archived chats",
  deleteAllCommand: "Delete all archived chats",
  workspaceCleanCommand: "Clean archived chats in this workspace",
  deleteCurrentWorkspaceCommand: "Permanently delete current workspace and chats",
  slashDescription: "Open archived chat manager (pass 'all' to confirm deleting all)",
  slashHint: "[all]",
  headerSubtitle:
    "Permanently remove archived chats from Paseo History, or preview and restore them.",
  summaryCounts: "{{visible}} shown · {{userCount}} chats, {{bgCount}} background helpers",
  summaryUserOnly: "{{visible}} archived chats",
  searchPlaceholder: "Search by title, folder, model, or ID...",
  clearSearch: "Clear search",
  includeBackground: "Background ({{count}})",
  workspaceFilterActive: "Workspace filter",
  clearWorkspaceFilter: "Show all workspaces",
  refresh: "Refresh",
  selectAll: "Select all",
  deselectAll: "Clear selection",
  selectedCount: "{{count}} selected",
  deleteSelected: "Delete selected ({{count}})",
  deleteAllVisible: "Delete all ({{count}})",
  untitled: "Untitled chat",
  backgroundBadge: "Background",
  subagentBadge: "Subagent",
  archivedAgo: "Archived {{time}}",
  preview: "Preview",
  restore: "Restore",
  restoring: "Restoring...",
  delete: "Delete",
  confirmInline: "Confirm delete",
  cancel: "Cancel",
  deleting: "Deleting...",
  emptyLoading: "Loading archived chats...",
  emptyNoArchivedTitle: "No archived chats",
  emptyNoArchivedBody:
    "Chats that you archive in Paseo will appear here when you want to permanently delete them.",
  emptyNoArchivedWithHiddenBg:
    "No archived user chats found. Turn on the Background filter above to view {{count}} archived background helper items.",
  emptyNoMatchTitle: "No matching archived chats",
  emptyNoMatchBody: "Try clearing the search query or filters.",
  confirmModalTitle: "Permanently delete archived chats",
  confirmModalMessage:
    "You are about to permanently delete {{count}} archived chat(s). Deleted chats are removed from the daemon and cannot be recovered from History.",
  confirmModalMore: "+ {{count}} more archived chat(s)",
  confirmModalAction: "Delete permanently ({{count}})",
  previewModalFallback:
    "Conversation preview requires Paseo 0.20 or newer. You can still restore this chat to view it.",
  toastDeleted: "Permanently deleted {{count}} archived chat(s).",
  toastSkippedActive: "Skipped {{count}} active chat(s) for safety.",
  toastDeleteFailed: "Failed to delete {{count}} item(s): {{detail}}",
  toastRestored: "Restored chat to its workspace.",
  toastPathCopied: "Copied path to clipboard.",
  toastArchivedWorkspace: "Archived workspace.",
  toastDeletedWorkspace: "Permanently deleted workspace and {{count}} chat(s).",
  justNow: "just now",
  minutesAgo: "{{count}}m ago",
  hoursAgo: "{{count}}h ago",
  daysAgo: "{{count}}d ago",
  // Sidebar view & context menu
  sidebarPinnedSection: "Pinned",
  sidebarWorkspacesHeader: "Workspaces",
  sidebarNewWorkspace: "New workspace",
  sidebarEmpty: "No active workspaces",
  menuCopyPath: "Copy path",
  menuRenameWorkspace: "Rename workspace",
  menuPinTop: "Pin to top",
  menuUnpin: "Unpin",
  menuArchive: "Archive",
  menuDeletePermanently: "Delete permanently",
  renameModalTitle: "Rename workspace",
  renamePlaceholder: "Workspace title (leave empty to reset)",
  renameSave: "Save",
  deleteWorkspaceModalTitle: "Permanently delete workspace",
  deleteWorkspaceModalBody:
    "Archive '{{name}}' and permanently delete all of its chats from Paseo History? Local files on disk are kept.",
  deleteWorkspaceConfirmAction: "Delete permanently",
  // Settings screen
  settingsSectionGeneral: "Language",
  settingsLanguageLabel: "Plugin language",
  settingsLanguageHint:
    "Choose the display language for Archived Chat Cleaner screens, menus, and settings.",
  settingsLanguageSystem: "Follow Paseo app language",
  settingsLanguageKorean: "한국어 (Korean)",
  settingsLanguageEnglish: "English",
  settingsSectionBehavior: "Deletion behavior",
  settingsAutoDeleteLabel: "Auto-delete chats when archived",
  settingsAutoDeleteHint:
    "When turned on, clicking 'Archive' in Paseo's built-in sidebar menu immediately permanently deletes the archived chat(s) instead of keeping them in History.",
  settingsConfirmLabel: "Confirm before direct permanent delete",
  settingsConfirmHint:
    "Ask for confirmation before permanently deleting a workspace from the custom sidebar view.",
  settingsQuickAccessRowLabel: "Archived chat manager",
  settingsQuickAccessRowHint:
    "Browse, preview, restore, or permanently delete archived chats.",
  settingsQuickAccessButton: "Open manager",
  settingsGuideSection: "How to delete chats",
  settingsGuideBody:
    "1. Sidebar menu with Delete: Select 'Workspaces (with Delete)' in Settings → Sidebar → Sidebar view to show a 'Delete permanently' button inside every sidebar row's ⋮ menu.\n2. Built-in sidebar Archive: Enable 'Auto-delete chats when archived' above to make Paseo's default 'Archive' action permanently delete chats.\n3. Archived chat manager: Open 'Archived chats' at the top of the sidebar to clean up archived conversations individually or in bulk.",
} as const;

export type MessageKey = keyof typeof enMessages;
type MessageTable = Record<MessageKey, string>;

const koMessages: MessageTable = {
  screenTitle: "보관된 채팅 정리",
  sidebarTitle: "보관된 채팅 정리",
  sidebarViewTitle: "워크스페이스 (삭제 메뉴 포함)",
  sidebarViewDescription:
    "프로젝트별 워크스페이스 목록과 각 행의 ⋮ 메뉴에 '영구 삭제' 버튼을 함께 제공합니다.",
  settingsTitle: "보관된 채팅 정리",
  openManagerCommand: "보관된 채팅 관리 열기",
  deleteAllCommand: "보관된 채팅 모두 영구 삭제",
  workspaceCleanCommand: "이 워크스페이스의 보관된 채팅 정리",
  deleteCurrentWorkspaceCommand: "현재 워크스페이스 및 채팅 영구 삭제",
  slashDescription: "보관된 채팅 정리 화면 열기 ('all' 입력 시 전체 삭제 확인)",
  slashHint: "[all]",
  headerSubtitle:
    "보관(아카이브)된 채팅을 미리보거나 복원하고, 불필요한 기록을 영구 삭제합니다.",
  summaryCounts: "{{visible}}개 표시 중 · 일반 채팅 {{userCount}}개, 백그라운드 {{bgCount}}개",
  summaryUserOnly: "보관된 채팅 {{visible}}개",
  searchPlaceholder: "제목, 폴더 경로, 모델, ID로 검색...",
  clearSearch: "검색 지우기",
  includeBackground: "백그라운드 포함 ({{count}})",
  workspaceFilterActive: "현재 워크스페이스만",
  clearWorkspaceFilter: "전체 워크스페이스 보기",
  refresh: "새로고침",
  selectAll: "전체 선택",
  deselectAll: "선택 해제",
  selectedCount: "{{count}}개 선택됨",
  deleteSelected: "선택 삭제 ({{count}})",
  deleteAllVisible: "모두 삭제 ({{count}})",
  untitled: "제목 없는 채팅",
  backgroundBadge: "백그라운드",
  subagentBadge: "서브에이전트",
  archivedAgo: "{{time}} 보관됨",
  preview: "미리보기",
  restore: "복원",
  restoring: "복원 중...",
  delete: "삭제",
  confirmInline: "영구 삭제",
  cancel: "취소",
  deleting: "삭제 중...",
  emptyLoading: "보관된 채팅 목록을 불러오는 중...",
  emptyNoArchivedTitle: "보관된 채팅이 없습니다",
  emptyNoArchivedBody:
    "파세오에서 보관(아카이브) 처리한 채팅이 생기면 이곳에서 영구 삭제할 수 있습니다.",
  emptyNoArchivedWithHiddenBg:
    "보관된 일반 채팅이 없습니다. 상단의 '백그라운드 포함' 필터를 켜면 백그라운드 항목 {{count}}개를 확인·정리할 수 있습니다.",
  emptyNoMatchTitle: "조건에 맞는 보관 채팅이 없습니다",
  emptyNoMatchBody: "검색어나 필터 조건을 초기화해 보세요.",
  confirmModalTitle: "보관된 채팅 영구 삭제",
  confirmModalMessage:
    "보관된 채팅 {{count}}개를 영구 삭제합니다. 삭제된 채팅은 데몬에서 완전히 제거되며 기록(History)에서 복구할 수 없습니다.",
  confirmModalMore: "외 {{count}}개의 보관된 채팅",
  confirmModalAction: "{{count}}개 영구 삭제",
  previewModalFallback:
    "현재 앱 버전에서는 대화 미리보기를 지원하지 않습니다. 복원 버튼을 눌러 워크스페이스에서 열 수 있습니다.",
  toastDeleted: "보관된 채팅 {{count}}개를 영구 삭제했습니다.",
  toastSkippedActive: "활성 상태인 채팅 {{count}}개는 안전을 위해 건너뛰었습니다.",
  toastDeleteFailed: "{{count}}개 삭제 실패: {{detail}}",
  toastRestored: "채팅을 워크스페이스로 복원했습니다.",
  toastPathCopied: "경로를 클립보드에 복사했습니다.",
  toastArchivedWorkspace: "워크스페이스를 보관했습니다.",
  toastDeletedWorkspace: "워크스페이스와 채팅 {{count}}개를 영구 삭제했습니다.",
  justNow: "방금 전",
  minutesAgo: "{{count}}분 전",
  hoursAgo: "{{count}}시간 전",
  daysAgo: "{{count}}일 전",
  // Sidebar view & context menu
  sidebarPinnedSection: "고정됨",
  sidebarWorkspacesHeader: "Workspaces",
  sidebarNewWorkspace: "새 워크스페이스",
  sidebarEmpty: "활성 워크스페이스가 없습니다",
  menuCopyPath: "경로 복사",
  menuRenameWorkspace: "워크스페이스 이름 변경",
  menuPinTop: "상단에 고정",
  menuUnpin: "상단 고정 해제",
  menuArchive: "보관",
  menuDeletePermanently: "영구 삭제",
  renameModalTitle: "워크스페이스 이름 변경",
  renamePlaceholder: "새 이름 입력 (비워두면 기본 이름으로 초기화)",
  renameSave: "저장",
  deleteWorkspaceModalTitle: "워크스페이스 영구 삭제",
  deleteWorkspaceModalBody:
    "'{{name}}' 워크스페이스를 닫고 내부 채팅 기록을 파세오 기록(History)에서 모두 영구 삭제할까요? PC의 실제 폴더·파일은 삭제되지 않습니다.",
  deleteWorkspaceConfirmAction: "영구 삭제",
  // Settings screen
  settingsSectionGeneral: "언어 (Language)",
  settingsLanguageLabel: "플러그인 표시 언어",
  settingsLanguageHint:
    "보관된 채팅 정리 화면, 사이드바 메뉴, 설정 화면의 표시 언어를 선택합니다.",
  settingsLanguageSystem: "파세오 앱 언어 따르기 (Auto)",
  settingsLanguageKorean: "한국어 (Korean)",
  settingsLanguageEnglish: "English (영어)",
  settingsSectionBehavior: "삭제 동작 설정",
  settingsAutoDeleteLabel: "보관(아카이브) 처리 시 즉시 영구 삭제",
  settingsAutoDeleteHint:
    "켜면 기본 사이드바의 '⋮ → 보관' 메뉴나 보관 아이콘을 눌렀을 때 기록(History)에 남기지 않고 곧바로 영구 삭제합니다.",
  settingsConfirmLabel: "즉시 영구 삭제 전 확인 단계 사용",
  settingsConfirmHint:
    "커스텀 사이드바 뷰에서 영구 삭제 버튼을 눌렀을 때 확인 창을 먼저 표시합니다.",
  settingsQuickAccessRowLabel: "보관된 채팅 정리 화면",
  settingsQuickAccessRowHint:
    "보관된 채팅을 조회·미리보기·복원하거나 선택 및 일괄 영구 삭제합니다.",
  settingsQuickAccessButton: "관리 화면 열기",
  settingsGuideSection: "채팅 삭제 방법 안내",
  settingsGuideBody:
    "1. 사이드바 ⋮ 메뉴에 삭제 버튼 표시: 파세오 '설정 → 사이드바 → 사이드바 보기'에서 '워크스페이스 (삭제 메뉴 포함)'을 선택하면 각 항목의 ⋮ 메뉴와 우측 아이콘에 '영구 삭제' 버튼이 나타납니다.\n2. 기본 사이드바 그대로 사용: 위 '보관(아카이브) 처리 시 즉시 영구 삭제'를 켜면 기본 사이드바의 '보관' 버튼이 즉시 영구 삭제로 동작합니다.\n3. 보관된 채팅 관리: 좌측 사이드바 상단의 '보관된 채팅 정리'에서 보관된 대화를 개별 또는 일괄 삭제할 수 있습니다.",
};

export const messages = defineTranslations({
  resources: {
    en: enMessages,
    ko: koMessages,
  },
});

export type ResolvedPluginLocale = "en" | "ko";
type ParamName = string;
type ParamValue = string | number;
type InterpolationParams = Readonly<Record<ParamName, ParamValue>>;

export function resolvePluginLocale(
  preference: PluginLanguagePreference,
  appLocale: string,
): ResolvedPluginLocale {
  if (preference === "en") return "en";
  if (preference === "ko") return "ko";
  return appLocale.toLowerCase().startsWith("ko") ? "ko" : "en";
}

function interpolateTemplate(
  template: string,
  params?: InterpolationParams,
): string {
  if (!params) return template;
  return template.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (match, key: string) => {
    const value = params[key];
    return value === undefined ? match : String(value);
  });
}

export function usePluginMessages(): {
  locale: ResolvedPluginLocale;
  t: (key: MessageKey, params?: InterpolationParams) => string;
} {
  const { locale: appLocale } = useTranslation(messages);
  const settings = useSettings(cleanerSettings);
  const preference: PluginLanguagePreference =
    settings.status === "ready" ? settings.values.language : "system";
  const locale = resolvePluginLocale(preference, appLocale);

  const t = useCallback(
    (key: MessageKey, params?: InterpolationParams): string => {
      const table = locale === "ko" ? koMessages : enMessages;
      const raw = table[key] ?? enMessages[key];
      return interpolateTemplate(raw, params);
    },
    [locale],
  );

  return { locale, t };
}
