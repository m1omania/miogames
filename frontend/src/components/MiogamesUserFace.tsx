import { useState } from "react";
import { miogamesAvatarColor, miogamesAvatarInitials } from "../lib/miogamesAvatar";

/** Colored circle + photo/initials — same look as board / profile / chips. */
export function MiogamesUserFace({
  name,
  photoUrl,
  userId,
  className,
}: {
  name: string;
  photoUrl?: string | null;
  userId: number | string;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  const showImg = Boolean(photoUrl) && !broken;
  return (
    <span
      className={className}
      style={showImg ? undefined : { background: miogamesAvatarColor(String(userId)) }}
      aria-hidden
    >
      {showImg ? (
        <img
          src={photoUrl!}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
        />
      ) : (
        miogamesAvatarInitials(name)
      )}
    </span>
  );
}
