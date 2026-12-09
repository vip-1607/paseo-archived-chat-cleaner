import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const archivedChatSchema = z.object({
  id: z.string(),
  shortId: z.string(),
  title: z.string().nullable(),
  provider: z.string(),
  model: z.string().nullable(),
  cwd: z.string(),
  workspaceId: z.string().nullable(),
  workspaceName: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  archivedAt: z.string(),
  background: z.boolean(),
  isSubagent: z.boolean(),
});

export type ArchivedChat = z.infer<typeof archivedChatSchema>;

export const archivedChatCountsSchema = z.object({
  userChats: z.number(),
  backgroundChats: z.number(),
  total: z.number(),
});

export type ArchivedChatCounts = z.infer<typeof archivedChatCountsSchema>;

export const listArchivedChatsRpc = defineRpc({
  name: "archived-chats.list",
  input: z.object({}),
  output: z.object({
    chats: z.array(archivedChatSchema),
    counts: archivedChatCountsSchema,
  }),
});

export const deleteFailureSchema = z.object({
  id: z.string(),
  error: z.string(),
});

export const deleteArchivedChatsRpc = defineRpc({
  name: "archived-chats.delete",
  input: z.object({
    agentIds: z.array(z.string().min(1)).min(1).max(500),
  }),
  output: z.object({
    deletedIds: z.array(z.string()),
    skippedActiveIds: z.array(z.string()),
    failed: z.array(deleteFailureSchema),
  }),
});

export const restoreArchivedChatRpc = defineRpc({
  name: "archived-chats.restore",
  input: z.object({
    agentId: z.string().min(1),
  }),
  output: z.object({
    agentId: z.string(),
  }),
});

export const deleteWorkspacePermanentlyRpc = defineRpc({
  name: "archived-chats.delete-workspace",
  input: z.object({
    workspaceId: z.string().min(1),
  }),
  output: z.object({
    workspaceId: z.string(),
    deletedAgentIds: z.array(z.string()),
    failed: z.array(deleteFailureSchema),
  }),
});
