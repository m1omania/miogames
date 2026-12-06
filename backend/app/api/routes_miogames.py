from fastapi import APIRouter, Depends, File, Query, UploadFile
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.schemas.miogames import (
    MiogamesChatLikeIn,
    MiogamesChatMessageOut,
    MiogamesChatPostIn,
    MiogamesFriendsOut,
    MiogamesGiftOut,
    MiogamesLeaderboardOut,
    MiogamesLiveOut,
    MiogamesMyGamesOut,
    MiogamesPartnerCreateIn,
    MiogamesPartnerEnterOut,
    MiogamesPartnerLiveOut,
    MiogamesPartnerNotifyIn,
    MiogamesPartnerNotifyOut,
    MiogamesPartnerOut,
    MiogamesPartnerSlugCheckOut,
    MiogamesPartnerSosIn,
    MiogamesPartnerSosOut,
    MiogamesPartnerPlayersOut,
    MiogamesPartnerUpdateIn,
    MiogamesPulseIn,
    MiogamesQuizAnswerIn,
    MiogamesQuizAnswerOut,
    MiogamesQuizStateOut,
    MiogamesScoreOut,
    MiogamesSyncIn,
)
from app.services import miogames_live_service, miogames_notify_service, miogames_partner_service, miogames_service, quiz_service
from app.services.auth_service import get_current_user, get_optional_user

router = APIRouter(tags=["miogames"])


@router.get("/api/miogames/leaderboard", response_model=MiogamesLeaderboardOut)
def get_miogames_leaderboard(
    limit: int = Query(default=20, ge=1, le=50),
    sort: str = Query(default="score"),
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> MiogamesLeaderboardOut:
    return miogames_service.leaderboard(db, limit=limit, sort=sort, viewer=viewer)


@router.get("/api/miogames/week/leaderboard", response_model=MiogamesLeaderboardOut)
def get_miogames_week_leaderboard(
    limit: int = Query(default=20, ge=1, le=50),
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> MiogamesLeaderboardOut:
    return miogames_live_service.week_leaderboard(db, limit=limit, viewer=viewer)


@router.get("/api/miogames/me", response_model=MiogamesScoreOut)
def get_my_miogames_score(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MiogamesScoreOut:
    return miogames_service.get_my_score(db, user)


@router.get("/api/miogames/my-games", response_model=MiogamesMyGamesOut)
def get_my_miogames_games(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MiogamesMyGamesOut:
    return miogames_partner_service.list_my_games(db, user)


@router.post("/api/miogames/sync", response_model=MiogamesScoreOut)
def sync_miogames_score(
    payload: MiogamesSyncIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MiogamesScoreOut:
    return miogames_service.sync_score(db, user, payload)


@router.get("/api/miogames/gifts", response_model=list[MiogamesGiftOut])
def get_miogames_gifts(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[MiogamesGiftOut]:
    return miogames_service.list_gifts(db, user)


@router.get("/api/miogames/friends", response_model=MiogamesFriendsOut)
def get_miogames_friends(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MiogamesFriendsOut:
    return miogames_service.list_friends(db, user)


@router.get("/api/miogames/live", response_model=MiogamesLiveOut)
def get_miogames_live(
    session_key: str | None = Query(default=None, max_length=64),
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> MiogamesLiveOut:
    return miogames_live_service.get_live(db, user=viewer, session_key=session_key)


@router.post("/api/miogames/pulse", response_model=MiogamesLiveOut)
def post_miogames_pulse(
    payload: MiogamesPulseIn,
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> MiogamesLiveOut:
    return miogames_live_service.pulse(db, payload, user=viewer)


@router.get("/api/miogames/chat", response_model=list[MiogamesChatMessageOut])
def get_miogames_chat(
    after_id: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    session_key: str | None = Query(default=None, max_length=64),
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> list[MiogamesChatMessageOut]:
    return miogames_live_service.list_chat(
        db, after_id=after_id, limit=limit, user=viewer, session_key=session_key
    )


@router.post("/api/miogames/chat", response_model=MiogamesChatMessageOut)
def post_miogames_chat(
    payload: MiogamesChatPostIn,
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> MiogamesChatMessageOut:
    return miogames_live_service.post_chat(db, payload, user=viewer)


@router.post("/api/miogames/chat/{message_id}/like", response_model=MiogamesChatMessageOut)
def like_miogames_chat(
    message_id: int,
    payload: MiogamesChatLikeIn,
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> MiogamesChatMessageOut:
    return miogames_live_service.toggle_chat_like(db, message_id, payload, user=viewer)


@router.post("/api/miogames/partners", response_model=MiogamesPartnerOut, status_code=201)
def create_miogames_partner(
    payload: MiogamesPartnerCreateIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MiogamesPartnerOut:
    partner = miogames_partner_service.create_partner(db, user, payload)
    return miogames_partner_service.partner_to_out(partner)


@router.get("/api/miogames/partners", response_model=list[MiogamesPartnerOut])
def list_miogames_partners(
    mine: bool = Query(default=False),
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> list[MiogamesPartnerOut]:
    if mine:
        if user is None:
            from fastapi import HTTPException

            raise HTTPException(status_code=401, detail="Нужна авторизация")
        rows = miogames_partner_service.list_my_partners(db, user)
    else:
        rows = miogames_partner_service.list_public_partners(db)
    return [miogames_partner_service.partner_to_out(p) for p in rows]


@router.get("/api/miogames/partners/slug-check", response_model=MiogamesPartnerSlugCheckOut)
def check_miogames_partner_slug(
    name: str = Query(default="", max_length=120),
    db: Session = Depends(get_db),
) -> MiogamesPartnerSlugCheckOut:
    result = miogames_partner_service.check_slug_for_name(db, name)
    return MiogamesPartnerSlugCheckOut(slug=str(result["slug"]), available=bool(result["available"]))


@router.get("/api/miogames/partners/{slug}", response_model=MiogamesPartnerOut)
def get_miogames_partner(slug: str, db: Session = Depends(get_db)) -> MiogamesPartnerOut:
    partner = miogames_partner_service.get_partner_by_slug(db, slug)
    return miogames_partner_service.partner_to_out(partner)


@router.patch("/api/miogames/partners/{slug}", response_model=MiogamesPartnerOut)
def update_miogames_partner(
    slug: str,
    payload: MiogamesPartnerUpdateIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MiogamesPartnerOut:
    partner = miogames_partner_service.get_partner_by_slug(db, slug)
    partner = miogames_partner_service.update_partner(db, partner, payload, actor=user)
    return miogames_partner_service.partner_to_out(partner)


@router.get("/api/miogames/partners/{slug}/quiz", response_model=MiogamesQuizStateOut)
def get_miogames_partner_quiz(
    slug: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MiogamesQuizStateOut:
    partner = miogames_partner_service.get_partner_by_slug(db, slug)
    return quiz_service.get_quiz_state(db, partner, user)


@router.post("/api/miogames/partners/{slug}/quiz/answer", response_model=MiogamesQuizAnswerOut)
def post_miogames_partner_quiz_answer(
    slug: str,
    payload: MiogamesQuizAnswerIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MiogamesQuizAnswerOut:
    partner = miogames_partner_service.get_partner_by_slug(db, slug)
    return quiz_service.submit_answer(db, partner, user, payload)


@router.get("/api/miogames/partners/{slug}/live", response_model=MiogamesPartnerLiveOut)
def get_miogames_partner_live(
    slug: str,
    session_key: str | None = Query(default=None, max_length=64),
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> MiogamesPartnerLiveOut:
    partner = miogames_partner_service.get_partner_by_slug(db, slug)
    return miogames_partner_service.get_live(db, partner, user=viewer, session_key=session_key)


@router.post("/api/miogames/partners/{slug}/enter", response_model=MiogamesPartnerEnterOut)
def enter_miogames_partner(
    slug: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MiogamesPartnerEnterOut:
    partner = miogames_partner_service.get_partner_by_slug(db, slug)
    return miogames_partner_service.enter_partner(db, partner, user)


@router.post("/api/miogames/partners/{slug}/leave", response_model=MiogamesPartnerEnterOut)
def leave_miogames_partner(
    slug: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MiogamesPartnerEnterOut:
    partner = miogames_partner_service.get_partner_by_slug(db, slug)
    return miogames_partner_service.leave_partner(db, partner, user)


@router.get("/api/miogames/partners/{slug}/notify", response_model=MiogamesPartnerNotifyOut)
def get_miogames_partner_notify(
    slug: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MiogamesPartnerNotifyOut:
    partner = miogames_partner_service.get_partner_by_slug(db, slug)
    return miogames_notify_service.notify_status(db, partner, user)


@router.put("/api/miogames/partners/{slug}/notify", response_model=MiogamesPartnerNotifyOut)
def put_miogames_partner_notify(
    slug: str,
    payload: MiogamesPartnerNotifyIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MiogamesPartnerNotifyOut:
    partner = miogames_partner_service.get_partner_by_slug(db, slug)
    return miogames_notify_service.set_notify_enabled(
        db, partner, user, enabled=bool(payload.enabled)
    )


@router.post("/api/miogames/partners/{slug}/sos", response_model=MiogamesPartnerSosOut)
def post_miogames_partner_sos(
    slug: str,
    payload: MiogamesPartnerSosIn | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MiogamesPartnerSosOut:
    partner = miogames_partner_service.get_partner_by_slug(db, slug)
    body = payload or MiogamesPartnerSosIn()
    return miogames_notify_service.request_sos(
        db,
        partner,
        user,
        session_key=body.session_key,
    )


@router.get("/api/miogames/partners/{slug}/leaderboard", response_model=MiogamesLeaderboardOut)
def get_miogames_partner_leaderboard(
    slug: str,
    limit: int = Query(default=20, ge=1, le=50),
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> MiogamesLeaderboardOut:
    partner = miogames_partner_service.get_partner_by_slug(db, slug)
    return miogames_partner_service.partner_leaderboard(db, partner, limit=limit, viewer=viewer)


@router.get("/api/miogames/partners/{slug}/players", response_model=MiogamesPartnerPlayersOut)
def get_miogames_partner_players(
    slug: str,
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> MiogamesPartnerPlayersOut:
    partner = miogames_partner_service.get_partner_by_slug(db, slug)
    return miogames_partner_service.partner_players(db, partner, viewer=viewer)


@router.post("/api/miogames/partners/{slug}/pulse", response_model=MiogamesPartnerLiveOut)
def post_miogames_partner_pulse(
    slug: str,
    payload: MiogamesPulseIn,
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> MiogamesPartnerLiveOut:
    partner = miogames_partner_service.get_partner_by_slug(db, slug)
    return miogames_partner_service.pulse(db, partner, payload, user=viewer)


@router.get("/api/miogames/partners/{slug}/chat", response_model=list[MiogamesChatMessageOut])
def get_miogames_partner_chat(
    slug: str,
    after_id: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    session_key: str | None = Query(default=None, max_length=64),
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> list[MiogamesChatMessageOut]:
    partner = miogames_partner_service.get_partner_by_slug(db, slug)
    return miogames_partner_service.list_chat(
        db, partner, after_id=after_id, limit=limit, user=viewer, session_key=session_key
    )


@router.post("/api/miogames/partners/{slug}/chat", response_model=MiogamesChatMessageOut)
def post_miogames_partner_chat(
    slug: str,
    payload: MiogamesChatPostIn,
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> MiogamesChatMessageOut:
    partner = miogames_partner_service.get_partner_by_slug(db, slug)
    return miogames_partner_service.post_chat(db, partner, payload, user=viewer)


@router.post("/api/miogames/partners/{slug}/chat/{message_id}/like", response_model=MiogamesChatMessageOut)
def like_miogames_partner_chat(
    slug: str,
    message_id: int,
    payload: MiogamesChatLikeIn,
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> MiogamesChatMessageOut:
    partner = miogames_partner_service.get_partner_by_slug(db, slug)
    return miogames_partner_service.toggle_chat_like(db, partner, message_id, payload, user=viewer)


@router.post("/api/miogames/partners/{slug}/logo", response_model=MiogamesPartnerOut)
async def upload_miogames_partner_logo(
    slug: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MiogamesPartnerOut:
    partner = miogames_partner_service.get_partner_by_slug(db, slug)
    if partner.owner_user_id != user.id and not user.is_admin:
        from fastapi import HTTPException

        raise HTTPException(status_code=403, detail="Только владелец может загрузить логотип")
    partner = await miogames_partner_service.save_partner_logo(db, partner, file)
    return miogames_partner_service.partner_to_out(partner)


@router.post("/api/miogames/partners/{slug}/settle", response_model=MiogamesPartnerOut)
def settle_miogames_partner(
    slug: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MiogamesPartnerOut:
    partner = miogames_partner_service.get_partner_by_slug(db, slug)
    if partner.owner_user_id != user.id and not user.is_admin:
        from fastapi import HTTPException

        raise HTTPException(status_code=403, detail="Только владелец может завершить пул")
    partner = miogames_partner_service.settle_partner(db, partner, force=True)
    return miogames_partner_service.partner_to_out(partner)
