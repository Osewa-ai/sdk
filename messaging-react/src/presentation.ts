import type { Message } from "@osewa/messaging";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

export const GROUP_WINDOW_MS = 5 * 60_000;

export interface MessageGroup {
  key: string;
  senderType: Message["senderType"];
  senderName: string;
  senderAvatarUrl?: string;
  isAI: boolean;
  messages: Message[];
}

export interface DaySection {
  key: string;
  day: Date;
  groups: MessageGroup[];
}

export function groupMessages(messages: Message[], windowMs = GROUP_WINDOW_MS): DaySection[] {
  const sections: DaySection[] = [];
  for (const m of messages) {
    const dayKey = localDayKey(m.createdAt);
    let section = sections.at(-1);
    if (!section || section.key !== dayKey) {
      section = { key: dayKey, day: startOfLocalDay(m.createdAt), groups: [] };
      sections.push(section);
    }
    const group = section.groups.at(-1);
    const prev = group?.messages.at(-1);
    if (
      group &&
      prev &&
      group.senderType === m.senderType &&
      group.senderName === m.senderName &&
      m.createdAt.getTime() - prev.createdAt.getTime() <= windowMs
    ) {
      group.messages.push(m);
      continue;
    }
    const next: MessageGroup = {
      key: m.clientMessageId ?? m.id,
      senderType: m.senderType,
      senderName: m.senderName,
      isAI: m.isAI,
      messages: [m],
    };
    if (m.senderAvatarUrl) next.senderAvatarUrl = m.senderAvatarUrl;
    section.groups.push(next);
  }
  return sections;
}

export function lastSeenMessageId(messages: Message[], agentLastReadAt: Date | undefined): string | undefined {
  const readAt = agentLastReadAt?.getTime();
  let answered = false;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m) continue;
    if (m.senderType !== "customer") {
      answered = true;
      continue;
    }
    if (m.status !== "sent") continue;
    if (answered || (readAt !== undefined && m.createdAt.getTime() <= readAt)) return m.id;
  }
  return undefined;
}

function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export interface ScrollAnchor {
  atBottom: boolean;
  unseen: number;
  scrollToBottom: (behavior?: ScrollBehavior) => void;
  onScroll: () => void;
}

export const BOTTOM_THRESHOLD_PX = 48;

export function useScrollAnchor(ref: RefObject<HTMLElement | null>, messages: Message[]): ScrollAnchor {
  const [atBottom, setAtBottom] = useState(true);
  const [unseen, setUnseen] = useState(0);
  const atBottomRef = useRef(true);
  const prev = useRef<{ first?: string; last?: string; count: number; height: number }>({ count: 0, height: 0 });

  const scrollToBottom = useCallback(
    (behavior: ScrollBehavior = "auto") => {
      const el = ref.current;
      if (!el) return;
      el.scrollTo({ top: el.scrollHeight, behavior });
      atBottomRef.current = true;
      setAtBottom(true);
      setUnseen(0);
    },
    [ref],
  );

  const onScroll = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight <= BOTTOM_THRESHOLD_PX;
    atBottomRef.current = bottom;
    setAtBottom(bottom);
    if (bottom) setUnseen(0);
  }, [ref]);

  useLayoutEffect(() => {
    const el = ref.current;
    const first = messages[0];
    const last = messages.at(-1);
    const before = prev.current;
    const firstKey = first ? (first.clientMessageId ?? first.id) : undefined;
    const lastKey = last ? (last.clientMessageId ?? last.id) : undefined;
    if (el) {
      const prepended = before.first !== undefined && firstKey !== before.first && lastKey === before.last;
      if (prepended) {
        el.scrollTop += el.scrollHeight - before.height;
      } else if (lastKey !== before.last) {
        const mine = last?.senderType === "customer";
        if (atBottomRef.current || mine || before.count === 0) {
          el.scrollTop = el.scrollHeight;
        } else {
          setUnseen((n) => n + Math.max(1, messages.length - before.count));
        }
      }
    }
    prev.current = { first: firstKey, last: lastKey, count: messages.length, height: el?.scrollHeight ?? 0 };
  }, [ref, messages]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [ref, onScroll]);

  return { atBottom, unseen, scrollToBottom, onScroll };
}
