from pydantic import BaseModel, Field


class CreditPack(BaseModel):
    id: str
    credits: int
    price_rub: int
    label: str


class CreditsBalanceOut(BaseModel):
    balance: int
    lifetime_credited: int = 0
    credits_per_check: int
    credits_per_alternatives_shop: int = 1
    alternatives_discovery_cache_hours: float = 24.0
    packs: list[CreditPack]


class CreditTransactionOut(BaseModel):
    id: int
    amount: int
    balance_after: int
    reason: str
    reason_label: str = ""
    note: str | None = None
    watch_id: int | None = None
    created_at: str

    model_config = {"from_attributes": True}


class CreditsHistoryOut(BaseModel):
    balance: int
    transactions: list[CreditTransactionOut]


class PurchaseCreditsIn(BaseModel):
    pack_id: str = Field(min_length=1, max_length=64)


class PurchaseCreditsOut(BaseModel):
    balance: int
    credited: int
    pack_id: str
    price_rub: int


class DonateCreditsIn(BaseModel):
    amount: int = Field(ge=1, le=1_000_000)


class DonateCreditsOut(BaseModel):
    balance: int
    donated: int


class WithdrawCreditsIn(BaseModel):
    amount: int = Field(ge=1, le=1_000_000)


class WithdrawCreditsOut(BaseModel):
    balance: int
    requested: int
    message: str = "Заявка принята"