import {
  useSettings,
  type PluginSurfaceProps,
} from "@getpaseo/plugin/client";
import {
  Loading,
  ScrollView,
  SettingsAction,
  SettingsCard,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@getpaseo/plugin/client/ui";
import { Text, View } from "react-native";
import {
  cleanerSettings,
  DEFAULT_CLEANER_SETTINGS,
  type PluginLanguagePreference,
} from "../shared/settings";
import { usePluginMessages } from "./messages";

export function createCleanerSettingsScreen(onOpenManager: () => void) {
  return function CleanerSettingsScreen({ theme, layout }: PluginSurfaceProps) {
    const { t, locale } = usePluginMessages();
    const settings = useSettings(cleanerSettings);
    const colors = theme.colors;
    const pad = layout.compact ? 16 : 24;

    if (settings.status === "loading") {
      return <Loading />;
    }

    const values =
      settings.status === "ready" ? settings.values : DEFAULT_CLEANER_SETTINGS;
    const revision = settings.status === "ready" ? settings.revision : "";
    const controlsDisabled = settings.status !== "ready" || settings.saving;

    const languageOptions: readonly {
      label: string;
      value: PluginLanguagePreference;
    }[] = [
      { label: t("settingsLanguageSystem"), value: "system" },
      { label: t("settingsLanguageKorean"), value: "ko" },
      { label: t("settingsLanguageEnglish"), value: "en" },
    ];

    return (
      <ScrollView
        accessibilityLanguage={locale}
        style={{ flex: 1, backgroundColor: colors.surface0 }}
        contentContainerStyle={{ padding: pad, gap: 20 }}
      >
        <SettingsSection title={t("settingsSectionGeneral")}>
          <SettingsCard>
            <SettingsSelect
              label={t("settingsLanguageLabel")}
              hint={t("settingsLanguageHint")}
              value={values.language}
              options={languageOptions}
              disabled={controlsDisabled}
              error={settings.saveError}
              onValueChange={(nextLanguage) => {
                if (settings.status !== "ready") return;
                void settings.save(
                  { ...values, language: nextLanguage },
                  revision,
                );
              }}
            />
          </SettingsCard>
        </SettingsSection>

        <SettingsSection title={t("settingsSectionBehavior")}>
          <SettingsCard>
            <SettingsSwitch
              label={t("settingsAutoDeleteLabel")}
              hint={t("settingsAutoDeleteHint")}
              value={values.autoDeleteOnArchive}
              disabled={controlsDisabled}
              onValueChange={(next) => {
                if (settings.status !== "ready") return;
                void settings.save(
                  { ...values, autoDeleteOnArchive: next },
                  revision,
                );
              }}
            />
            <SettingsSwitch
              label={t("settingsConfirmLabel")}
              hint={t("settingsConfirmHint")}
              value={values.confirmBeforeDirectDelete}
              disabled={controlsDisabled}
              onValueChange={(next) => {
                if (settings.status !== "ready") return;
                void settings.save(
                  { ...values, confirmBeforeDirectDelete: next },
                  revision,
                );
              }}
            />
            <SettingsAction
              label={t("settingsQuickAccessRowLabel")}
              hint={t("settingsQuickAccessRowHint")}
              actionLabel={t("settingsQuickAccessButton")}
              onPress={onOpenManager}
            />
          </SettingsCard>
        </SettingsSection>

        <SettingsSection title={t("settingsGuideSection")}>
          <SettingsCard>
            <SettingsRow label={t("settingsTitle")}>
              <View style={{ paddingTop: 4 }}>
                <Text
                  selectable
                  style={{
                    color: colors.foregroundMuted,
                    fontSize: 12,
                    lineHeight: 19,
                  }}
                >
                  {t("settingsGuideBody")}
                </Text>
              </View>
            </SettingsRow>
          </SettingsCard>
        </SettingsSection>
      </ScrollView>
    );
  };
}
