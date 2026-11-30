"use client";

import { useEffect, useRef } from "react";
import {
  clearQueuedVoiceUiAction,
  consumeQueuedVoiceUiAction,
  PlatformUiActionName,
  VOICE_UI_ACTION_EVENT,
  VoiceUiActionPayload,
} from "@/lib/voice/ui-actions";

/**
 * Subscribes a page to voice-triggered UI button actions.
 * Waits until `ready` is true before consuming queued cross-page navigation actions
 * so entity lists (suppliers, leads, materials, products) are loaded.
 */
export function useVoiceUiAction(
  allowedActions: PlatformUiActionName[],
  handler: (payload: VoiceUiActionPayload) => void,
  ready = true
) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  const allowedRef = useRef(allowedActions);
  allowedRef.current = allowedActions;

  useEffect(() => {
    if (!ready) return;
    const queued = consumeQueuedVoiceUiAction(allowedRef.current);
    if (queued) {
      handlerRef.current(queued);
    }
  }, [ready]);

  useEffect(() => {
    const onAction = (ev: Event) => {
      const detail = (ev as CustomEvent<VoiceUiActionPayload>).detail;
      if (!detail || !allowedRef.current.includes(detail.action)) return;
      if (ready) {
        clearQueuedVoiceUiAction(detail.action);
        handlerRef.current(detail);
      }
    };

    window.addEventListener(VOICE_UI_ACTION_EVENT, onAction);
    return () => {
      window.removeEventListener(VOICE_UI_ACTION_EVENT, onAction);
    };
  }, [ready]);
}
