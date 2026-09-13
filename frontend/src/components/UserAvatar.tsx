import type { AuthUser } from "../lib/auth";
import { useEffect, useState } from "react";

function initials(user: AuthUser): string {
  const raw = (user.display_name || user.email || "?").trim();
  const parts = raw.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return raw.slice(0, 2).toUpperCase();
}

function isEphemeralTelegramCdn(url: string): boolean {
  const v = url.toLowerCase();
  return v.includes("t.me/") || v.includes("telegram.org") || v.includes("telegram-cdn");
}

/** Prefer durable /media/avatars/{id}.jpg; never hotlink ephemeral Telegram CDN. */
function resolveAvatarSrc(user: AuthUser): string {
  const raw = (user.telegram_photo_url || "").trim();
  const local = user.id > 0 ? `/media/avatars/${user.id}.jpg` : "";
  if (!raw) return local;
  if (isEphemeralTelegramCdn(raw)) return local;
  return raw;
}

export function UserAvatar({
  user,
  className = "watches-user-avatar",
  size,
}: {
  user: AuthUser;
  className?: string;
  size?: number;
}) {
  const photo = resolveAvatarSrc(user);
  const [broken, setBroken] = useState(false);
  const style = size ? { width: size, height: size } : undefined;

  useEffect(() => {
    setBroken(false);
  }, [photo, user.id]);

  if (photo && !broken) {
    return (
      <img
        className={`${className} user-avatar-photo`}
        src={photo}
        alt=""
        width={size}
        height={size}
        style={style}
        referrerPolicy="no-referrer"
        data-testid="user-avatar-photo"
        onError={() => setBroken(true)}
      />
    );
  }

  return (
    <div className={className} style={style} aria-hidden data-testid="user-avatar-initials">
      {initials(user)}
    </div>
  );
}
