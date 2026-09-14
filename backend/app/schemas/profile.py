from datetime import datetime
from typing import Optional

from pydantic import BaseModel


class PublicWatchOut(BaseModel):
    id: int
    title: str
    product_url: str
    marketplace: str
    product_id: Optional[int] = None
    image_url: Optional[str] = None
    last_price: Optional[float] = None
    card_price: Optional[float] = None
    regular_price: Optional[float] = None
    prev_card_price: Optional[float] = None
    in_stock: bool = True
    last_checked_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class PublicProfileOut(BaseModel):
    id: int
    display_name: str
    telegram_photo_url: Optional[str] = None
    is_public: bool
    is_owner: bool = False
    is_admin_viewer: bool = False
    is_bot: bool = False
    miogames_press_count: int = 0
    miogames_hold_ms: int = 0
    miogames_credits_earned: int = 0
    miogames_status_title: Optional[str] = None
    watches: list[PublicWatchOut] = []
