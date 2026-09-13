/** Cyrillic → latin for contest URL slugs (matches backend partner_slugify). */
const CYR_TO_LAT: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "e",
  ж: "zh",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "h",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "sch",
  ъ: "",
  ы: "y",
  ь: "",
  э: "e",
  ю: "yu",
  я: "ya",
};

export function slugifyContestName(name: string): string {
  const text = (name || "").trim().toLowerCase().replace(/ё/g, "е");
  const chars: string[] = [];
  for (const ch of text) {
    if (Object.prototype.hasOwnProperty.call(CYR_TO_LAT, ch)) {
      chars.push(CYR_TO_LAT[ch]);
      continue;
    }
    if ((ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9")) {
      chars.push(ch);
      continue;
    }
    if (ch === " " || ch === "-" || ch === "_" || ch === "." || ch === "/") {
      chars.push("-");
      continue;
    }
    const stripped = ch.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
    if (/^[a-z0-9]$/i.test(stripped)) {
      chars.push(stripped.toLowerCase());
    } else {
      chars.push("-");
    }
  }
  return (
    chars
      .join("")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 80) || "contest"
  );
}
