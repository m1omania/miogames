from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class MiogamesStatusOut(BaseModel):
    id: str
    title: str
    description: str
    min_score: int
    next_id: str | None = None
    next_title: str | None = None
    next_min_score: int | None = None
    progress: float = Field(ge=0, le=1)


class MiogamesGiftIn(BaseModel):
    client_id: str = Field(min_length=4, max_length=64)
    title: str = Field(min_length=1, max_length=200)
    partner: str = Field(default="", max_length=64)
    promo_code: str = Field(default="", max_length=64)
    kind: str = Field(default="promo", max_length=32)


class MiogamesGiftOut(BaseModel):
    id: int | None = None
    client_id: str
    title: str
    partner: str
    promo_code: str
    kind: str
    created_at: datetime | None = None


class MiogamesScoreOut(BaseModel):
    press_count: int
    hold_ms: int
    score: int
    rank: int | None = None
    status: MiogamesStatusOut
    referral_code: str | None = None
    miogames_credits_earned: int = 0
    credits_balance: int | None = None


class MiogamesSyncIn(BaseModel):
    presses_added: int = Field(default=0, ge=0, le=2_000)
    hold_ms_added: int = Field(default=0, ge=0, le=3_600_000)
    credits_added: int = Field(default=0, ge=0, le=200)
    gifts: list[MiogamesGiftIn] = Field(default_factory=list, max_length=50)
    ref_code: str | None = Field(default=None, max_length=32)
    partner_slug: str | None = Field(default=None, max_length=80)


class MiogamesLeaderboardEntryOut(BaseModel):
    rank: int
    user_id: int
    display_name: str
    photo_url: str | None = None
    press_count: int
    hold_ms: int
    score: int
    status: MiogamesStatusOut
    is_me: bool = False
    # Partner game board: hold share of total + estimated/settled credit reward
    contribution_pct: float | None = None
    estimated_share: float | None = None


class MiogamesLeaderboardOut(BaseModel):
    sort: str
    entries: list[MiogamesLeaderboardEntryOut]
    me: MiogamesScoreOut | None = None
    global_press_count: int
    global_hold_ms: int


class MiogamesFriendOut(BaseModel):
    user_id: int
    display_name: str
    press_count: int
    hold_ms: int
    miogames_credits_earned: int
    score: int
    status: MiogamesStatusOut


class MiogamesFriendsOut(BaseModel):
    referral_code: str
    referral_percent: int
    partner_referral_percent: int = 5
    friends: list[MiogamesFriendOut]
    total_referral_credits: int


class MiogamesPulseIn(BaseModel):
    session_key: str = Field(min_length=4, max_length=64)
    pressing: bool = False
    hold_delta_ms: int = Field(default=0, ge=0, le=10_000)
    display_name: str | None = Field(default=None, max_length=80)
    # Normalized scene coords 0..1 (Figma-like remote cursors)
    pointer_x: float | None = Field(default=None, ge=0, le=1)
    pointer_y: float | None = Field(default=None, ge=0, le=1)


class MiogamesPresserOut(BaseModel):
    session_key: str
    user_id: int | None = None
    display_name: str
    photo_url: str | None = None
    is_me: bool = False
    hold_ms: int = 0
    estimated_share: float = 0
    pointer_x: float | None = None
    pointer_y: float | None = None


class MiogamesParticipantOut(BaseModel):
    user_id: int
    display_name: str
    photo_url: str | None = None
    is_me: bool = False


class MiogamesLiveOut(BaseModel):
    week_key: str
    pool_value: float
    pressers_count: int
    pressers: list[MiogamesPresserOut]
    grow_per_presser_per_sec: float
    deflate_per_sec: float
    week_ends_at: datetime
    min_hold_ms_for_payout: int
    my_week_hold_ms: int = 0
    eligible_for_payout: bool = False


class MiogamesChatPostIn(BaseModel):
    text: str = Field(min_length=1, max_length=400)
    session_key: str | None = Field(default=None, max_length=64)
    display_name: str | None = Field(default=None, max_length=80)


class MiogamesChatMessageOut(BaseModel):
    id: int
    user_id: int | None = None
    display_name: str
    text: str
    created_at: datetime
    likes_count: int = 0
    liked_by_me: bool = False
    photo_url: str | None = None


class MiogamesChatLikeIn(BaseModel):
    session_key: str | None = Field(default=None, max_length=64)


class MiogamesPartnerSlugCheckOut(BaseModel):
    slug: str
    available: bool


MIOGAMES_PARTNER_THEMES = ("frog", "whale", "airship", "tappy", "quiz")


class MiogamesQuizQuestionIn(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    text: str = Field(min_length=3, max_length=500)
    options: list[str] = Field(min_length=2, max_length=6)
    correct_index: int = Field(ge=0, le=5)
    hint: str = Field(default="", max_length=240)
    reward_credits: int = Field(default=50, ge=1, le=100_000)


class MiogamesQuizConfigIn(BaseModel):
    attempts_per_question: int = Field(default=1, ge=1, le=5)
    questions: list[MiogamesQuizQuestionIn] = Field(min_length=1, max_length=20)


class MiogamesPartnerCreateIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=1000)
    theme: str = Field(default="frog", max_length=16)
    pool_size: int = Field(ge=100, le=10_000_000)
    guaranteed_amount: int = Field(default=0, ge=0)
    entry_fee: int = Field(default=0, ge=0, le=100_000)
    min_players: int = Field(default=1, ge=1, le=10_000)
    max_players: int = Field(default=0, ge=0, le=100_000)
    duration_days: int = Field(default=7, ge=1, le=90)
    duration_minutes: int | None = Field(default=None, ge=1, le=90 * 24 * 60)
    logo_url: str | None = Field(default=None, max_length=1024)
    ref_code: str | None = Field(default=None, max_length=32)
    quiz: MiogamesQuizConfigIn | None = None


class MiogamesQuizQuestionPublicOut(BaseModel):
    id: str
    text: str
    options: list[str]
    hint: str = ""
    reward_credits: int = 0
    attempts_used: int = 0
    attempts_left: int = 0
    solved: bool = False
    locked: bool = False
    earned_credits: int = 0


class MiogamesQuizStateOut(BaseModel):
    partner_slug: str
    partner_name: str
    status: str
    attempts_per_question: int
    questions: list[MiogamesQuizQuestionPublicOut]
    earned_total: int = 0
    solved_count: int = 0
    questions_count: int = 0
    pool_remaining: int = 0
    ends_at: datetime | None = None


class MiogamesQuizAnswerIn(BaseModel):
    question_id: str = Field(min_length=1, max_length=64)
    option_index: int = Field(ge=0, le=5)


class MiogamesQuizAnswerOut(BaseModel):
    question_id: str
    correct: bool
    credits_awarded: int = 0
    attempts_used: int = 0
    attempts_left: int = 0
    solved: bool = False
    locked: bool = False
    balance: int | None = None
    pool_remaining: int = 0
    message: str = ""


class MiogamesPartnerUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    duration_days: int | None = Field(default=None, ge=1, le=90)
    entry_fee: int | None = Field(default=None, ge=0, le=100_000)


class MiogamesPartnerOut(BaseModel):
    id: int
    name: str
    slug: str
    description: str
    theme: str = "frog"
    logo_url: str | None = None
    pool_size: int
    guaranteed_amount: int
    guaranteed_unlocked: bool = False
    entry_fee: int = 0
    min_players: int = 1
    max_players: int = 0
    pool_value: float
    status: str
    ends_at: datetime
    settled_at: datetime | None = None
    created_at: datetime
    url: str
    owner_user_id: int
    referral_bonus_credits: int = 0


class MiogamesMyGameOut(BaseModel):
    """A contest the current user plays / played."""

    id: int
    name: str
    slug: str
    logo_url: str | None = None
    theme: str = "frog"
    status: str
    pool_size: int
    pool_value: float
    ends_at: datetime
    settled_at: datetime | None = None
    my_hold_ms: int = 0
    my_payout_credits: int = 0
    my_estimated_share: float | None = None
    my_entered: bool = False


class MiogamesMyGamesOut(BaseModel):
    active: list[MiogamesMyGameOut] = Field(default_factory=list)
    past: list[MiogamesMyGameOut] = Field(default_factory=list)


class MiogamesPartnerEnterOut(BaseModel):
    entered: bool = True
    entry_fee: int = 0
    charged: int = 0
    balance: int | None = None
    pool_value: float


class MiogamesPartnerPayoutOut(BaseModel):
    user_id: int
    display_name: str
    payout_credits: int
    is_me: bool = False


class MiogamesPartnerLiveOut(BaseModel):
    partner: MiogamesPartnerOut
    pool_value: float
    pool_size: int
    guaranteed_amount: int
    guaranteed_unlocked: bool = False
    entry_fee: int = 0
    pressers_count: int
    pressers: list[MiogamesPresserOut]
    participants_count: int = 0
    participants: list[MiogamesParticipantOut] = []
    grow_per_presser_per_sec: float
    deflate_per_sec: float
    ends_at: datetime
    min_hold_ms_for_payout: int
    my_hold_ms: int = 0
    # Sum of hold time across the roster — the pool is split by this.
    total_hold_ms: int = 0
    # Общий вклад C = F − remaining (drain_only G1). Settled: sum of payouts.
    total_estimated_share: float = 0
    fund_mode: str = "drain_only"
    drain_per_hold_sec: float = 0
    eligible_for_payout: bool = False
    estimated_share: float | None = None
    my_entered: bool = False
    notify_enabled: bool = False
    sos_available_in_sec: int = 0
    contribution_pct: float | None = None
    status: str
    payouts: list[MiogamesPartnerPayoutOut] = []


class MiogamesPartnerNotifyIn(BaseModel):
    enabled: bool


class MiogamesPartnerNotifyOut(BaseModel):
    enabled: bool
    sos_available_in_sec: int = 0


class MiogamesPartnerSosIn(BaseModel):
    session_key: str = Field(default="", max_length=64)


class MiogamesPartnerSosOut(BaseModel):
    ok: bool = True
    notified: int = 0
    sos_available_in_sec: int = 0
    notify_enabled: bool = True
    chat: MiogamesChatMessageOut | None = None
    bots_invited: int = 0


class MiogamesPartnerPlayerOut(BaseModel):
    user_id: int
    display_name: str
    photo_url: str | None = None
    hold_ms: int = 0
    contribution_pct: float | None = None
    estimated_share: float | None = None
    is_me: bool = False
    is_bot: bool = False
    profile_path: str


class MiogamesPartnerPlayersOut(BaseModel):
    partner_slug: str
    partner_name: str
    status: str
    players: list[MiogamesPartnerPlayerOut]
    players_count: int
