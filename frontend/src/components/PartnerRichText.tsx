import { Fragment, type ReactNode } from "react";

const TOKEN_RE =
  /(https?:\/\/[^\s<]+)|(www\.[^\s<]+)|(@[a-zA-Z][a-zA-Z0-9_]{4,32})/g;

function normalizeHref(raw: string): string {
  if (raw.startsWith("@")) return `https://t.me/${raw.slice(1)}`;
  if (raw.startsWith("www.")) return `https://${raw}`;
  return raw;
}

function trimTrailingPunctuation(token: string): { core: string; trail: string } {
  const match = token.match(/^(.*?)([),.!?;:]+)?$/);
  if (!match) return { core: token, trail: "" };
  return { core: match[1] || token, trail: match[2] || "" };
}

function linkifyLine(line: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  const re = new RegExp(TOKEN_RE.source, "g");
  while ((match = re.exec(line)) !== null) {
    if (match.index > last) {
      nodes.push(line.slice(last, match.index));
    }
    const raw = match[0];
    const { core, trail } = trimTrailingPunctuation(raw);
    const href = normalizeHref(core);
    nodes.push(
      <a
        key={`${keyPrefix}-${match.index}`}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="partner-rich-link"
      >
        {core}
      </a>,
    );
    if (trail) nodes.push(trail);
    last = match.index + raw.length;
  }
  if (last < line.length) nodes.push(line.slice(last));
  return nodes;
}

/** Preserve newlines; turn URLs and @handles into links. */
export function PartnerRichText({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  return (
    <>
      {lines.map((line, i) => (
        <Fragment key={`L${i}`}>
          {i > 0 ? <br /> : null}
          {line.length === 0 ? null : linkifyLine(line, `L${i}`)}
        </Fragment>
      ))}
    </>
  );
}
