from datetime import datetime, timezone
from enum import Enum
from typing import Optional
import uuid

from pydantic import BaseModel, Field, field_validator

from config import DATE_RE


class MovementType(str, Enum):
    credit = "credit"
    compensatory = "compensatory"
    initial_balance = "initial_balance"
    correction = "correction"


class HourBankEntry(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    date: str
    movement_type: MovementType
    minutes: int
    reason: str
    observations: Optional[str] = None
    balance_after: int = 0
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class HourBankEntryCreate(BaseModel):
    date: str
    movement_type: MovementType
    minutes: int = Field(..., gt=0, le=1440)
    reason: str = Field(..., min_length=1, max_length=300)
    observations: Optional[str] = Field(None, max_length=1000)

    @field_validator("date")
    @classmethod
    def validate_date(cls, v):
        if not DATE_RE.match(v):
            raise ValueError(f"Formato de data inválido: {v}. Use YYYY-MM-DD")
        return v


class HourBankEntryUpdate(BaseModel):
    date: Optional[str] = None
    minutes: Optional[int] = Field(None, gt=0, le=1440)
    reason: Optional[str] = Field(None, min_length=1, max_length=300)
    observations: Optional[str] = Field(None, max_length=1000)

    @field_validator("date")
    @classmethod
    def validate_date(cls, v):
        if v is not None and not DATE_RE.match(v):
            raise ValueError(f"Formato de data inválido: {v}. Use YYYY-MM-DD")
        return v


class Compensatory(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    date: str
    minutes: int
    is_full: bool = True
    original_shift_type: Optional[str] = None
    original_start_time: Optional[str] = None
    original_end_time: Optional[str] = None
    work_start_time: Optional[str] = None
    work_end_time: Optional[str] = None
    hour_bank_entry_id: Optional[str] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class CompensatoryCreate(BaseModel):
    date: str
    minutes: int = Field(..., gt=0, le=1440)
    is_full: bool = True
    original_shift_type: Optional[str] = None
    original_start_time: Optional[str] = None
    original_end_time: Optional[str] = None
    work_start_time: Optional[str] = None
    work_end_time: Optional[str] = None

    @field_validator("date")
    @classmethod
    def validate_date(cls, v):
        if not DATE_RE.match(v):
            raise ValueError(f"Formato de data inválido: {v}. Use YYYY-MM-DD")
        return v


class CompensatoryUpdate(BaseModel):
    minutes: Optional[int] = Field(None, gt=0, le=1440)
    is_full: Optional[bool] = None
    work_start_time: Optional[str] = None
    work_end_time: Optional[str] = None


class HourBankAudit(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    operation: str
    entry_id: Optional[str] = None
    service_date: Optional[str] = None
    old_data: Optional[dict] = None
    new_data: Optional[dict] = None
    balance_before: int = 0
    balance_after: int = 0
    correction_reason: Optional[str] = None
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
