import type { AuthUser } from "../lib/auth";
import { useEffect, useState } from "react";
import { miogamesAvatarColor, miogamesAvatarInitials } from "../lib/miogamesAvatar";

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

function labelFor(user: AuthUser): string {
  return miogamesAvatarInitials(user.display_name || user.email || "?");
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
  const color = miogamesAvatarColor(String(user.id || user.email || "0"));
  const fontSize =
    size != null ? Math.max(10, Math.round(size * 0.34)) : undefined;
  const style = size
    ? {
        width: size,
        height: size,
        background: photo && !broken ? undefined : color,
        color: "#fff",
        fontSize,
      }
    : {
        background: photo && !broken ? undefined : color,
        color: "#fff",
      };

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
        style={size ? { width: size, height: size } : undefined}
        referrerPolicy="no-referrer"
        data-testid="user-avatar-photo"
        onError={() => setBroken(true)}
      />
    );
  }

  return (
    <div className={className} style={style} aria-hidden data-testid="user-avatar-initials">
      {labelFor(user)}
    </div>
  );
}
