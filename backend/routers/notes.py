from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request

import db as _db
from auth.dependencies import get_current_user, require_header_auth
from config import _GET_RATE, month_last_day, validate_month_format, limiter
from models.auth import User
from models.notes import Note, NoteCreate, NoteUpdate

router = APIRouter()


@router.get("/notes", response_model=List[dict])
@limiter.limit(_GET_RATE)
async def get_notes(
    request: Request,
    month: Optional[str] = None,
    page: int = 1,
    per_page: int = 100,
    user: User = Depends(get_current_user),
):
    per_page = max(1, min(per_page, 500))
    page = max(1, page)
    query: dict = {"user_id": user.user_id}
    if month:
        validate_month_format(month)
        query["date"] = {"$gte": f"{month}-01", "$lte": month_last_day(month)}
    skip = (page - 1) * per_page
    notes = await _db.db.notes.find(query, {"_id": 0}).sort("created_at", -1).skip(skip).limit(per_page).to_list(length=None)
    return notes


@router.get("/notes/{note_id}", response_model=dict)
async def get_note(note_id: str, user: User = Depends(get_current_user)):
    note = await _db.db.notes.find_one({"id": note_id, "user_id": user.user_id}, {"_id": 0})
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")
    return note


@router.post("/notes", response_model=dict)
async def create_note(note_data: NoteCreate, user: User = Depends(get_current_user)):
    note = Note(
        user_id=user.user_id,
        date=note_data.date,
        title=note_data.title,
        content=note_data.content,
    )
    await _db.db.notes.insert_one(note.model_dump())
    return note.model_dump()


@router.post("/notes/reset")
@limiter.limit("2/minute")
async def reset_all_notes(request: Request, user: User = Depends(require_header_auth)):
    result = await _db.db.notes.delete_many({"user_id": user.user_id})
    return {"message": f"Reset: deleted {result.deleted_count} notes"}


@router.put("/notes/{note_id}", response_model=dict)
async def update_note(note_id: str, note_data: NoteUpdate, user: User = Depends(get_current_user)):
    existing = await _db.db.notes.find_one({"id": note_id, "user_id": user.user_id})
    if not existing:
        raise HTTPException(status_code=404, detail="Note not found")
    update_data = {k: v for k, v in note_data.model_dump().items() if v is not None}
    update_data["updated_at"] = datetime.now(timezone.utc)
    await _db.db.notes.update_one({"id": note_id, "user_id": user.user_id}, {"$set": update_data})
    updated = await _db.db.notes.find_one({"id": note_id, "user_id": user.user_id}, {"_id": 0})
    return updated


@router.delete("/notes/{note_id}")
async def delete_note(note_id: str, user: User = Depends(get_current_user)):
    result = await _db.db.notes.delete_one({"id": note_id, "user_id": user.user_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Note not found")
    return {"message": "Note deleted"}
