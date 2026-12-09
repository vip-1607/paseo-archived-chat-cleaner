# Archived chat cleaner

Archived chat cleaner adds permanent deletion and batch cleanup for archived chats in Paseo. It provides a dedicated management screen in the sidebar, an optional delete-enabled sidebar view, plugin settings with English and Korean language selection, Command Center actions, and a slash command.

## How it works

Closing or archiving a chat in Paseo soft-deletes the agent so it remains in History. The Paseo SDK lists archived agents, while the Paseo CLI performs hard deletion and restoration on the host daemon. This plugin queries the daemon's agent directory for archived entries and runs the local Paseo CLI on the daemon machine for verified target IDs.

## Setup

No external accounts or tokens are required. The plugin runs on Windows, macOS, and Linux with Paseo 0.20.2 or newer. Under Settings and Plugins, open Archived chat cleaner to choose the display language (Follow Paseo app language, Korean, or English) and configure deletion preferences.

## Capabilities and limits

- Reads the agent and workspace directory on the selected host to display archived chats, titles, providers, models, directories, and archive timestamps.
- Previews archived chat timelines in place using Paseo's built-in conversation view when supported by the client app.
- Permanently deletes selected or all archived chats on the daemon machine, restores archived chats, or optionally auto-deletes chats when archived.
- Provides an optional sidebar view under Settings and Sidebar with a permanent Delete action in each workspace row menu.
- Sends no data outside the local Paseo daemon and connected Paseo clients. Permanent deletion cannot be undone from Paseo History.
