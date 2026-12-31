from datetime import datetime, timezone
from typing import Optional
import uuid

from pydantic import BaseModel, Field, field_validator

from config import DATE_RE


class Note(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    date: Optional[str] = None
    title: Optional[str] = None
    content: str
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class NoteCreate(BaseModel):
    date: Optional[str] = None
    title: Optional[str] = Field(None, max_length=200)
    content: str = Field(..., max_length=5000)

    @field_validator('date')
    @classmethod
    def validate_date(cls, v):
        if v is not None and not DATE_RE.match(v):
            raise ValueError(f"Formato de data inválido: {v}. Use YYYY-MM-DD")
        return v


class NoteUpdate(BaseModel):
    date: Optional[str] = None
    title: Optional[str] = Field(None, max_length=200)
    content: Optional[str] = Field(None, max_length=5000)

    @field_validator('date')
    @classmethod
    def validate_date(cls, v):
        if v is not None and not DATE_RE.match(v):
            raise ValueError(f"Formato de data inválido: {v}. Use YYYY-MM-DD")
        return v
