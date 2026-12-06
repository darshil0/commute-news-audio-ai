/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from "react";

export type ShortcutAction =
  | "toggle_play_pause"
  | "next_track"
  | "prev_track"
  | "next_tab"
  | "prev_tab"
  | "toggle_help"
  | "close_help";

export type ActiveDialogState =
  | "none"
  | "expanded_player"
  | "shortcuts_help"
  | "other_modal";

export interface ShortcutEventInput {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  repeat?: boolean;
  defaultPrevented?: boolean;
  isEditableTarget: boolean;
  isInteractiveSpaceTarget: boolean;
  activeDialog: ActiveDialogState;
}

export interface KeybindingDefinition {
  keys: readonly string[];
  label: string;
  description: string;
}

export const GLOBAL_KEYBINDINGS: readonly KeybindingDefinition[] = [
  {
    keys: ["Space"],
    label: "Play / Pause",
    description: "Toggle audio playback for the active or first brief",
  },
  {
    keys: ["N"],
    label: "Next Track",
    description: "Skip forward to the next brief in your queue",
  },
  {
    keys: ["P"],
    label: "Previous Track",
    description: "Return to the previous brief or restart the current track",
  },
  {
    keys: ["J", "K"],
    label: "Switch Tabs",
    description: "Move forward (J) or backward (K) across navigation views",
  },
  {
    keys: ["?"],
    label: "Shortcuts Guide",
    description: "Open or close this keyboard shortcuts dialog",
  },
  {
    keys: ["Esc"],
    label: "Close Overlay",
    description: "Dismiss open dialogs or collapse the expanded player",
  },
] as const;

const EDITABLE_TAG_NAMES = new Set(["INPUT", "TEXTAREA", "SELECT"]);

const INTERACTIVE_SPACE_SELECTOR = [
  "button",
  "a[href]",
  "summary",
  '[role="button"]',
  '[role="link"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[role="slider"]',
].join(", ");

/**
 * Pure helper computing the next or previous tab key cleanly across a fixed list.
 */
export function getNextTabKey<T extends string>(
  tabs: readonly T[],
  currentTab: T,
  direction: 1 | -1,
): T {
  if (tabs.length === 0) return currentTab;
  const currentIndex = tabs.indexOf(currentTab);
  if (currentIndex === -1) {
    return tabs[0];
  }
  const nextIndex = (currentIndex + direction + tabs.length) % tabs.length;
  return tabs[nextIndex];
}

/**
 * Resolves a normalized keyboard event descriptor into an application shortcut action,
 * or returns null when the event should fall through to native browser/control handling.
 */
export function resolveShortcutAction(
  input: ShortcutEventInput,
): ShortcutAction | null {
  if (
    input.defaultPrevented ||
    input.repeat ||
    input.ctrlKey ||
    input.metaKey ||
    input.altKey
  ) {
    return null;
  }

  if (input.activeDialog === "shortcuts_help") {
    if (input.key === "Escape" || input.key === "?") {
      return "close_help";
    }
    return null;
  }

  if (input.isEditableTarget || input.activeDialog === "other_modal") {
    return null;
  }

  if (input.key === "?") {
    return "toggle_help";
  }

  const isSpaceKey = input.code === "Space" || input.key === " ";
  if (isSpaceKey) {
    if (!input.shiftKey && !input.isInteractiveSpaceTarget) {
      return "toggle_play_pause";
    }
    return null;
  }

  if (input.shiftKey) {
    return null;
  }

  switch (input.key.toLowerCase()) {
    case "n":
      return "next_track";
    case "p":
      return "prev_track";
    case "j":
      return input.activeDialog === "none" ? "next_tab" : null;
    case "k":
      return input.activeDialog === "none" ? "prev_tab" : null;
    default:
      return null;
  }
}

export function isEditableElement(target: EventTarget | null): boolean {
  if (typeof Element === "undefined" || !(target instanceof Element)) {
    return false;
  }

  if (EDITABLE_TAG_NAMES.has(target.tagName)) {
    return true;
  }

  if (
    typeof HTMLElement !== "undefined" &&
    target instanceof HTMLElement &&
    target.isContentEditable
  ) {
    return true;
  }

  return Boolean(
    target.closest('[contenteditable="true"], [contenteditable=""]'),
  );
}

export function isInteractiveSpaceElement(target: EventTarget | null): boolean {
  if (typeof Element === "undefined" || !(target instanceof Element)) {
    return false;
  }
  return Boolean(target.closest(INTERACTIVE_SPACE_SELECTOR));
}

export function detectActiveDialog(): ActiveDialogState {
  if (typeof document === "undefined") {
    return "none";
  }

  const dialogs = Array.from(
    document.querySelectorAll('[role="dialog"][aria-modal="true"]'),
  );
  if (dialogs.length === 0) {
    return "none";
  }

  if (dialogs.some((dialog) => dialog.id === "shortcuts-dialog")) {
    return "shortcuts_help";
  }

  const nonPlayerModalOpen = dialogs.some(
    (dialog) => dialog.id !== "player-expanded-overlay",
  );
  if (nonPlayerModalOpen) {
    return "other_modal";
  }

  return "expanded_player";
}

export interface UseKeyboardShortcutsOptions {
  onTogglePlayPause: () => void;
  onNextTrack: () => void;
  onPrevTrack: () => void;
  onNextTab: () => void;
  onPrevTab: () => void;
  onToggleHelp: () => void;
  onCloseHelp: () => void;
}

export function useKeyboardShortcuts({
  onTogglePlayPause,
  onNextTrack,
  onPrevTrack,
  onNextTab,
  onPrevTab,
  onToggleHelp,
  onCloseHelp,
}: UseKeyboardShortcutsOptions): void {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target =
        e.target instanceof Element
          ? e.target
          : typeof document !== "undefined"
            ? document.activeElement
            : null;

      const action = resolveShortcutAction({
        key: e.key,
        code: e.code,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        shiftKey: e.shiftKey,
        repeat: e.repeat,
        defaultPrevented: e.defaultPrevented,
        isEditableTarget: isEditableElement(target),
        isInteractiveSpaceTarget: isInteractiveSpaceElement(target),
        activeDialog: detectActiveDialog(),
      });

      if (!action) return;

      e.preventDefault();

      switch (action) {
        case "toggle_play_pause":
          onTogglePlayPause();
          break;
        case "next_track":
          onNextTrack();
          break;
        case "prev_track":
          onPrevTrack();
          break;
        case "next_tab":
          onNextTab();
          break;
        case "prev_tab":
          onPrevTab();
          break;
        case "toggle_help":
          onToggleHelp();
          break;
        case "close_help":
          onCloseHelp();
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    onTogglePlayPause,
    onNextTrack,
    onPrevTrack,
    onNextTab,
    onPrevTab,
    onToggleHelp,
    onCloseHelp,
  ]);
}
