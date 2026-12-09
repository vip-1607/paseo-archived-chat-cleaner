import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const pluginLanguageSchema = z.enum(["system", "ko", "en"]);
export type PluginLanguagePreference = z.output<typeof pluginLanguageSchema>;

export const cleanerSettingsSchema = z.object({
  language: pluginLanguageSchema.default("system"),
  autoDeleteOnArchive: z.boolean().default(false),
  confirmBeforeDirectDelete: z.boolean().default(true),
});

export type CleanerSettings = z.output<typeof cleanerSettingsSchema>;

export const DEFAULT_CLEANER_SETTINGS: CleanerSettings = {
  language: "system",
  autoDeleteOnArchive: false,
  confirmBeforeDirectDelete: true,
};

export const cleanerSettings = defineSettings({
  id: "preferences",
  scope: "host",
  version: 2,
  schema: cleanerSettingsSchema,
  migrate(values) {
    if (typeof values === "object" && values !== null) {
      return {
        language: "system",
        ...(values as Record<string, unknown>),
      };
    }
    return DEFAULT_CLEANER_SETTINGS;
  },
});
