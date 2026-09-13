from fastapi import APIRouter, Depends, File, Query, UploadFile
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.schemas.frog import (
    FrogChatLikeIn,
    FrogChatMessageOut,
    FrogChatPostIn,
    FrogFriendsOut,
    FrogGiftOut,
    FrogLeaderboardOut,
    FrogLiveOut,
    FrogPartnerCreateIn,
    FrogPartnerEnterOut,
    FrogPartnerLiveOut,
    FrogPartnerNotifyIn,
    FrogPartnerNotifyOut,
    FrogPartnerOut,
    FrogPartnerSlugCheckOut,
    FrogPartnerSosIn,
    FrogPartnerSosOut,
    FrogPartnerPlayersOut,
    FrogPartnerUpdateIn,
    FrogPulseIn,
    FrogScoreOut,
    FrogSyncIn,
)
from app.services import frog_live_service, frog_notify_service, frog_partner_service, frog_service
from app.services.auth_service import get_current_user, get_optional_user

router = APIRouter(tags=["frog"])


@router.get("/api/frog/leaderboard", response_model=FrogLeaderboardOut)
def get_frog_leaderboard(
    limit: int = Query(default=20, ge=1, le=50),
    sort: str = Query(default="score"),
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> FrogLeaderboardOut:
    return frog_service.leaderboard(db, limit=limit, sort=sort, viewer=viewer)


@router.get("/api/frog/week/leaderboard", response_model=FrogLeaderboardOut)
def get_frog_week_leaderboard(
    limit: int = Query(default=20, ge=1, le=50),
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> FrogLeaderboardOut:
    return frog_live_service.week_leaderboard(db, limit=limit, viewer=viewer)


@router.get("/api/frog/me", response_model=FrogScoreOut)
def get_my_frog_score(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FrogScoreOut:
    return frog_service.get_my_score(db, user)


@router.post("/api/frog/sync", response_model=FrogScoreOut)
def sync_frog_score(
    payload: FrogSyncIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FrogScoreOut:
    return frog_service.sync_score(db, user, payload)


@router.get("/api/frog/gifts", response_model=list[FrogGiftOut])
def get_frog_gifts(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[FrogGiftOut]:
    return frog_service.list_gifts(db, user)


@router.get("/api/frog/friends", response_model=FrogFriendsOut)
def get_frog_friends(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FrogFriendsOut:
    return frog_service.list_friends(db, user)


@router.get("/api/frog/live", response_model=FrogLiveOut)
def get_frog_live(
    session_key: str | None = Query(default=None, max_length=64),
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> FrogLiveOut:
    return frog_live_service.get_live(db, user=viewer, session_key=session_key)


@router.post("/api/frog/pulse", response_model=FrogLiveOut)
def post_frog_pulse(
    payload: FrogPulseIn,
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> FrogLiveOut:
    return frog_live_service.pulse(db, payload, user=viewer)


@router.get("/api/frog/chat", response_model=list[FrogChatMessageOut])
def get_frog_chat(
    after_id: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    session_key: str | None = Query(default=None, max_length=64),
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> list[FrogChatMessageOut]:
    return frog_live_service.list_chat(
        db, after_id=after_id, limit=limit, user=viewer, session_key=session_key
    )


@router.post("/api/frog/chat", response_model=FrogChatMessageOut)
def post_frog_chat(
    payload: FrogChatPostIn,
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> FrogChatMessageOut:
    return frog_live_service.post_chat(db, payload, user=viewer)


@router.post("/api/frog/chat/{message_id}/like", response_model=FrogChatMessageOut)
def like_frog_chat(
    message_id: int,
    payload: FrogChatLikeIn,
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> FrogChatMessageOut:
    return frog_live_service.toggle_chat_like(db, message_id, payload, user=viewer)


@router.post("/api/frog/partners", response_model=FrogPartnerOut, status_code=201)
def create_frog_partner(
    payload: FrogPartnerCreateIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FrogPartnerOut:
    partner = frog_partner_service.create_partner(db, user, payload)
    return frog_partner_service.partner_to_out(partner)


@router.get("/api/frog/partners", response_model=list[FrogPartnerOut])
def list_frog_partners(
    mine: bool = Query(default=False),
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> list[FrogPartnerOut]:
    if mine:
        if user is None:
            from fastapi import HTTPException

            raise HTTPException(status_code=401, detail="Нужна авторизация")
        rows = frog_partner_service.list_my_partners(db, user)
    else:
        rows = frog_partner_service.list_public_partners(db)
    return [frog_partner_service.partner_to_out(p) for p in rows]


@router.get("/api/frog/partners/slug-check", response_model=FrogPartnerSlugCheckOut)
def check_frog_partner_slug(
    name: str = Query(default="", max_length=120),
    db: Session = Depends(get_db),
) -> FrogPartnerSlugCheckOut:
    result = frog_partner_service.check_slug_for_name(db, name)
    return FrogPartnerSlugCheckOut(slug=str(result["slug"]), available=bool(result["available"]))


@router.get("/api/frog/partners/{slug}", response_model=FrogPartnerOut)
def get_frog_partner(slug: str, db: Session = Depends(get_db)) -> FrogPartnerOut:
    partner = frog_partner_service.get_partner_by_slug(db, slug)
    return frog_partner_service.partner_to_out(partner)


@router.patch("/api/frog/partners/{slug}", response_model=FrogPartnerOut)
def update_frog_partner(
    slug: str,
    payload: FrogPartnerUpdateIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FrogPartnerOut:
    partner = frog_partner_service.get_partner_by_slug(db, slug)
    partner = frog_partner_service.update_partner(db, partner, payload, actor=user)
    return frog_partner_service.partner_to_out(partner)


@router.get("/api/frog/partners/{slug}/live", response_model=FrogPartnerLiveOut)
def get_frog_partner_live(
    slug: str,
    session_key: str | None = Query(default=None, max_length=64),
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> FrogPartnerLiveOut:
    partner = frog_partner_service.get_partner_by_slug(db, slug)
    return frog_partner_service.get_live(db, partner, user=viewer, session_key=session_key)


@router.post("/api/frog/partners/{slug}/enter", response_model=FrogPartnerEnterOut)
def enter_frog_partner(
    slug: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FrogPartnerEnterOut:
    partner = frog_partner_service.get_partner_by_slug(db, slug)
    return frog_partner_service.enter_partner(db, partner, user)


@router.post("/api/frog/partners/{slug}/leave", response_model=FrogPartnerEnterOut)
def leave_frog_partner(
    slug: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FrogPartnerEnterOut:
    partner = frog_partner_service.get_partner_by_slug(db, slug)
    return frog_partner_service.leave_partner(db, partner, user)


@router.get("/api/frog/partners/{slug}/notify", response_model=FrogPartnerNotifyOut)
def get_frog_partner_notify(
    slug: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FrogPartnerNotifyOut:
    partner = frog_partner_service.get_partner_by_slug(db, slug)
    return frog_notify_service.notify_status(db, partner, user)


@router.put("/api/frog/partners/{slug}/notify", response_model=FrogPartnerNotifyOut)
def put_frog_partner_notify(
    slug: str,
    payload: FrogPartnerNotifyIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FrogPartnerNotifyOut:
    partner = frog_partner_service.get_partner_by_slug(db, slug)
    return frog_notify_service.set_notify_enabled(
        db, partner, user, enabled=bool(payload.enabled)
    )


@router.post("/api/frog/partners/{slug}/sos", response_model=FrogPartnerSosOut)
def post_frog_partner_sos(
    slug: str,
    payload: FrogPartnerSosIn | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FrogPartnerSosOut:
    partner = frog_partner_service.get_partner_by_slug(db, slug)
    body = payload or FrogPartnerSosIn()
    return frog_notify_service.request_sos(
        db,
        partner,
        user,
        session_key=body.session_key,
    )


@router.get("/api/frog/partners/{slug}/leaderboard", response_model=FrogLeaderboardOut)
def get_frog_partner_leaderboard(
    slug: str,
    limit: int = Query(default=20, ge=1, le=50),
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> FrogLeaderboardOut:
    partner = frog_partner_service.get_partner_by_slug(db, slug)
    return frog_partner_service.partner_leaderboard(db, partner, limit=limit, viewer=viewer)


@router.get("/api/frog/partners/{slug}/players", response_model=FrogPartnerPlayersOut)
def get_frog_partner_players(
    slug: str,
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> FrogPartnerPlayersOut:
    partner = frog_partner_service.get_partner_by_slug(db, slug)
    return frog_partner_service.partner_players(db, partner, viewer=viewer)


@router.post("/api/frog/partners/{slug}/pulse", response_model=FrogPartnerLiveOut)
def post_frog_partner_pulse(
    slug: str,
    payload: FrogPulseIn,
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> FrogPartnerLiveOut:
    partner = frog_partner_service.get_partner_by_slug(db, slug)
    return frog_partner_service.pulse(db, partner, payload, user=viewer)


@router.get("/api/frog/partners/{slug}/chat", response_model=list[FrogChatMessageOut])
def get_frog_partner_chat(
    slug: str,
    after_id: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    session_key: str | None = Query(default=None, max_length=64),
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> list[FrogChatMessageOut]:
    partner = frog_partner_service.get_partner_by_slug(db, slug)
    return frog_partner_service.list_chat(
        db, partner, after_id=after_id, limit=limit, user=viewer, session_key=session_key
    )


@router.post("/api/frog/partners/{slug}/chat", response_model=FrogChatMessageOut)
def post_frog_partner_chat(
    slug: str,
    payload: FrogChatPostIn,
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> FrogChatMessageOut:
    partner = frog_partner_service.get_partner_by_slug(db, slug)
    return frog_partner_service.post_chat(db, partner, payload, user=viewer)


@router.post("/api/frog/partners/{slug}/chat/{message_id}/like", response_model=FrogChatMessageOut)
def like_frog_partner_chat(
    slug: str,
    message_id: int,
    payload: FrogChatLikeIn,
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> FrogChatMessageOut:
    partner = frog_partner_service.get_partner_by_slug(db, slug)
    return frog_partner_service.toggle_chat_like(db, partner, message_id, payload, user=viewer)


@router.post("/api/frog/partners/{slug}/logo", response_model=FrogPartnerOut)
async def upload_frog_partner_logo(
    slug: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FrogPartnerOut:
    partner = frog_partner_service.get_partner_by_slug(db, slug)
    if partner.owner_user_id != user.id and not user.is_admin:
        from fastapi import HTTPException

        raise HTTPException(status_code=403, detail="Только владелец может загрузить логотип")
    partner = await frog_partner_service.save_partner_logo(db, partner, file)
    return frog_partner_service.partner_to_out(partner)


@router.post("/api/frog/partners/{slug}/settle", response_model=FrogPartnerOut)
def settle_frog_partner(
    slug: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FrogPartnerOut:
    partner = frog_partner_service.get_partner_by_slug(db, slug)
    if partner.owner_user_id != user.id and not user.is_admin:
        from fastapi import HTTPException

        raise HTTPException(status_code=403, detail="Только владелец может завершить пул")
    partner = frog_partner_service.settle_partner(db, partner, force=True)
    return frog_partner_service.partner_to_out(partner)
