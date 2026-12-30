export type ChatCommand =
  | { kind: 'whisper'; target: string; body: string }
  | { kind: 'reply'; body: string }
  | { kind: 'block'; name: string };

/** `/pm Name message`, `/r message` and `/block Name`; null for anything else. What is missing comes empty. */
export function parseChatCommand(text: string): ChatCommand | null {
  const [, command, rest] = /^\/(\S+)\s*([\s\S]*)$/.exec(text.trimStart()) ?? [];
  switch (command?.toLowerCase()) {
    case 'pm': {
      const [, target, body] = /^(\S*)\s*([\s\S]*)$/.exec(rest)!;
      return { kind: 'whisper', target, body: body.trim() };
    }
    case 'r': return { kind: 'reply', body: rest.trim() };
    case 'block': return { kind: 'block', name: rest.trim().split(/\s+/)[0] };
    default: return null;
  }
}

/** Who a line still being written is for: known once the name and a space are there. */
export function whisperTargetWhileTyping(text: string, replyTo: string | null): string | null {
  if (/^\s*\/r\s/i.test(text)) return replyTo;
  return /^\s*\/pm\s+(\S+)\s/i.exec(text)?.[1] ?? null;
}
