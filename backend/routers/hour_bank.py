from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request

import db as _db
from auth.dependencies import get_current_user, require_header_auth
from config import _GET_RATE, month_last_day, validate_month_format, limiter
from models.auth import User
from models.hour_bank import (
    HourBankEntry, HourBankEntryCreate, HourBankEntryUpdate,
    Compensatory, CompensatoryCreate, CompensatoryUpdate,
    HourBankAudit, MovementType,
)

router = APIRouter()


async def _get_balance(user_id: str) -> int:
    pipeline = [
        {"$match": {"user_id": user_id}},
        {"$group": {"_id": None, "total": {"$sum": "$minutes"}}},
    ]
    result = await _db.db.hour_bank_entries.aggregate(pipeline).to_list(1)
    return result[0]["total"] if result else 0


async def _recalc_balances(user_id: str):
    entries = await _db.db.hour_bank_entries.find(
        {"user_id": user_id}, {"_id": 0}
    ).sort("date", 1).sort("created_at", 1).to_list(None)
    running = 0
    for entry in entries:
        running += entry["minutes"]
        if entry.get("balance_after") != running:
            await _db.db.hour_bank_entries.update_one(
                {"id": entry["id"], "user_id": user_id},
                {"$set": {"balance_after": running}},
            )


async def _audit(user_id: str, operation: str, **kwargs):
    entry = HourBankAudit(user_id=user_id, operation=operation, **kwargs)
    await _db.db.hour_bank_audit.insert_one(entry.model_dump())


# ─── Balance ──────────────────────────────────────────────────────────────────

@router.get("/hour-bank/balance")
@limiter.limit(_GET_RATE)
async def get_balance(request: Request, user: User = Depends(get_current_user)):
    balance = await _get_balance(user.user_id)
    credit_pipeline = [
        {"$match": {"user_id": user.user_id, "minutes": {"$gt": 0}}},
        {"$group": {"_id": None, "total": {"$sum": "$minutes"}}},
    ]
    debit_pipeline = [
        {"$match": {"user_id": user.user_id, "minutes": {"$lt": 0}}},
        {"$group": {"_id": None, "total": {"$sum": "$minutes"}}},
    ]
    comp_pipeline = [
        {"$match": {"user_id": user.user_id}},
        {"$count": "total"},
    ]
    credits = await _db.db.hour_bank_entries.aggregate(credit_pipeline).to_list(1)
    debits = await _db.db.hour_bank_entries.aggregate(debit_pipeline).to_list(1)
    comps = await _db.db.compensatories.aggregate(comp_pipeline).to_list(1)
    return {
        "balance_minutes": balance,
        "total_credited": credits[0]["total"] if credits else 0,
        "total_used": abs(debits[0]["total"]) if debits else 0,
        "compensatory_count": comps[0]["total"] if comps else 0,
    }


# ─── Hour Bank Entries ────────────────────────────────────────────────────────

@router.get("/hour-bank/entries", response_model=List[dict])
@limiter.limit(_GET_RATE)
async def get_entries(
    request: Request,
    month: Optional[str] = None,
    year: Optional[str] = None,
    movement_type: Optional[str] = None,
    user: User = Depends(get_current_user),
):
    query: dict = {"user_id": user.user_id}
    if month:
        validate_month_format(month)
        query["date"] = {"$gte": f"{month}-01", "$lte": month_last_day(month)}
    elif year:
        query["date"] = {"$gte": f"{year}-01-01", "$lte": f"{year}-12-31"}
    if movement_type:
        query["movement_type"] = movement_type
    entries = await _db.db.hour_bank_entries.find(
        query, {"_id": 0}
    ).sort("date", -1).to_list(500)
    return entries


@router.post("/hour-bank/entries", response_model=dict)
async def create_entry(
    data: HourBankEntryCreate,
    user: User = Depends(get_current_user),
):
    balance_before = await _get_balance(user.user_id)
    minutes = data.minutes
    if data.movement_type == MovementType.compensatory:
        raise HTTPException(400, "Use /hour-bank/compensatories to create compensatories")

    entry = HourBankEntry(
        user_id=user.user_id,
        date=data.date,
        movement_type=data.movement_type,
        minutes=minutes,
        reason=data.reason,
        observations=data.observations,
        balance_after=balance_before + minutes,
    )
    await _db.db.hour_bank_entries.insert_one(entry.model_dump())
    await _audit(
        user.user_id, f"create_{data.movement_type.value}",
        entry_id=entry.id, service_date=data.date,
        new_data=entry.model_dump(),
        balance_before=balance_before,
        balance_after=balance_before + minutes,
    )
    return entry.model_dump()


@router.put("/hour-bank/entries/{entry_id}", response_model=dict)
async def update_entry(
    entry_id: str,
    data: HourBankEntryUpdate,
    user: User = Depends(get_current_user),
):
    existing = await _db.db.hour_bank_entries.find_one(
        {"id": entry_id, "user_id": user.user_id}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(404, "Entry not found")
    if existing.get("movement_type") == "compensatory":
        raise HTTPException(400, "Edit compensatory entries via /hour-bank/compensatories")

    old_minutes = existing["minutes"]
    new_minutes = data.minutes if data.minutes is not None else old_minutes
    diff = new_minutes - old_minutes

    balance_before = await _get_balance(user.user_id)
    new_balance = balance_before + diff

    comps_used = await _db.db.hour_bank_entries.aggregate([
        {"$match": {"user_id": user.user_id, "minutes": {"$lt": 0}}},
        {"$group": {"_id": None, "total": {"$sum": "$minutes"}}},
    ]).to_list(1)
    total_debits = abs(comps_used[0]["total"]) if comps_used else 0
    credits_after = (balance_before - old_minutes + abs(total_debits)) + new_minutes if diff < 0 else None
    if credits_after is not None and credits_after < total_debits:
        raise HTTPException(
            400,
            f"Não é possível reduzir: saldo ficaria insuficiente para {total_debits} min já utilizados.",
        )

    update_data = {k: v for k, v in data.model_dump().items() if v is not None}
    update_data["minutes"] = new_minutes
    update_data["updated_at"] = datetime.now(timezone.utc)

    await _db.db.hour_bank_entries.update_one(
        {"id": entry_id, "user_id": user.user_id}, {"$set": update_data}
    )
    await _recalc_balances(user.user_id)

    updated = await _db.db.hour_bank_entries.find_one(
        {"id": entry_id, "user_id": user.user_id}, {"_id": 0}
    )
    await _audit(
        user.user_id, "edit_entry",
        entry_id=entry_id, service_date=updated.get("date"),
        old_data=existing, new_data=updated,
        balance_before=balance_before, balance_after=new_balance,
    )
    return updated


@router.delete("/hour-bank/entries/{entry_id}")
async def delete_entry(entry_id: str, user: User = Depends(get_current_user)):
    existing = await _db.db.hour_bank_entries.find_one(
        {"id": entry_id, "user_id": user.user_id}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(404, "Entry not found")
    if existing.get("movement_type") == "compensatory":
        raise HTTPException(400, "Delete compensatory entries via /hour-bank/compensatories")

    balance_before = await _get_balance(user.user_id)
    new_balance = balance_before - existing["minutes"]

    comps_used = await _db.db.hour_bank_entries.aggregate([
        {"$match": {"user_id": user.user_id, "minutes": {"$lt": 0}}},
        {"$group": {"_id": None, "total": {"$sum": "$minutes"}}},
    ]).to_list(1)
    total_debits = abs(comps_used[0]["total"]) if comps_used else 0
    if new_balance < 0 and total_debits > 0:
        raise HTTPException(
            400,
            f"Não é possível eliminar: saldo ficaria negativo ({new_balance} min) "
            f"com {total_debits} min já utilizados em compensatórias.",
        )

    await _db.db.hour_bank_entries.delete_one({"id": entry_id, "user_id": user.user_id})
    await _recalc_balances(user.user_id)
    await _audit(
        user.user_id, "delete_entry",
        entry_id=entry_id, service_date=existing.get("date"),
        old_data=existing,
        balance_before=balance_before, balance_after=new_balance,
    )
    return {"message": "Entry deleted"}


# ─── Compensatories ──────────────────────────────────────────────────────────

@router.get("/hour-bank/compensatories", response_model=List[dict])
@limiter.limit(_GET_RATE)
async def get_compensatories(
    request: Request,
    month: Optional[str] = None,
    year: Optional[str] = None,
    user: User = Depends(get_current_user),
):
    query: dict = {"user_id": user.user_id}
    if month:
        validate_month_format(month)
        query["date"] = {"$gte": f"{month}-01", "$lte": month_last_day(month)}
    elif year:
        query["date"] = {"$gte": f"{year}-01-01", "$lte": f"{year}-12-31"}
    comps = await _db.db.compensatories.find(query, {"_id": 0}).sort("date", -1).to_list(500)
    return comps


@router.post("/hour-bank/compensatories", response_model=dict)
async def create_compensatory(
    data: CompensatoryCreate,
    user: User = Depends(get_current_user),
):
    existing_comp = await _db.db.compensatories.find_one(
        {"user_id": user.user_id, "date": data.date}
    )
    if existing_comp:
        raise HTTPException(400, f"Já existe uma compensatória para {data.date}")

    balance = await _get_balance(user.user_id)
    if balance < data.minutes:
        raise HTTPException(
            400,
            f"Saldo insuficiente: {balance} min disponíveis, {data.minutes} min necessários.",
        )

    bank_entry = HourBankEntry(
        user_id=user.user_id,
        date=data.date,
        movement_type=MovementType.compensatory,
        minutes=-data.minutes,
        reason="Compensatória",
        balance_after=balance - data.minutes,
    )
    await _db.db.hour_bank_entries.insert_one(bank_entry.model_dump())

    comp = Compensatory(
        user_id=user.user_id,
        date=data.date,
        minutes=data.minutes,
        is_full=data.is_full,
        original_shift_type=data.original_shift_type,
        original_start_time=data.original_start_time,
        original_end_time=data.original_end_time,
        work_start_time=data.work_start_time,
        work_end_time=data.work_end_time,
        hour_bank_entry_id=bank_entry.id,
    )
    await _db.db.compensatories.insert_one(comp.model_dump())

    await _audit(
        user.user_id, "create_compensatory",
        entry_id=comp.id, service_date=data.date,
        new_data=comp.model_dump(),
        balance_before=balance, balance_after=balance - data.minutes,
    )
    return comp.model_dump()


@router.put("/hour-bank/compensatories/{comp_id}", response_model=dict)
async def update_compensatory(
    comp_id: str,
    data: CompensatoryUpdate,
    user: User = Depends(get_current_user),
):
    existing = await _db.db.compensatories.find_one(
        {"id": comp_id, "user_id": user.user_id}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(404, "Compensatory not found")

    old_minutes = existing["minutes"]
    new_minutes = data.minutes if data.minutes is not None else old_minutes
    diff = new_minutes - old_minutes

    if diff > 0:
        balance = await _get_balance(user.user_id)
        if balance < diff:
            raise HTTPException(
                400,
                f"Saldo insuficiente para aumentar: {balance} min disponíveis, {diff} min necessários.",
            )

    balance_before = await _get_balance(user.user_id)

    update_comp = {k: v for k, v in data.model_dump().items() if v is not None}
    update_comp["updated_at"] = datetime.now(timezone.utc)
    await _db.db.compensatories.update_one(
        {"id": comp_id, "user_id": user.user_id}, {"$set": update_comp}
    )

    if diff != 0:
        bank_entry_id = existing.get("hour_bank_entry_id")
        if bank_entry_id:
            await _db.db.hour_bank_entries.update_one(
                {"id": bank_entry_id, "user_id": user.user_id},
                {"$set": {"minutes": -new_minutes, "updated_at": datetime.now(timezone.utc)}},
            )
        await _recalc_balances(user.user_id)

    updated = await _db.db.compensatories.find_one(
        {"id": comp_id, "user_id": user.user_id}, {"_id": 0}
    )
    await _audit(
        user.user_id, "edit_compensatory",
        entry_id=comp_id, service_date=existing.get("date"),
        old_data=existing, new_data=updated,
        balance_before=balance_before, balance_after=await _get_balance(user.user_id),
    )
    return updated


@router.delete("/hour-bank/compensatories/{comp_id}")
async def delete_compensatory(comp_id: str, user: User = Depends(get_current_user)):
    existing = await _db.db.compensatories.find_one(
        {"id": comp_id, "user_id": user.user_id}, {"_id": 0}
    )
    if not existing:
        raise HTTPException(404, "Compensatory not found")

    balance_before = await _get_balance(user.user_id)
    minutes = existing["minutes"]

    bank_entry_id = existing.get("hour_bank_entry_id")
    if bank_entry_id:
        await _db.db.hour_bank_entries.delete_one(
            {"id": bank_entry_id, "user_id": user.user_id}
        )

    await _db.db.compensatories.delete_one({"id": comp_id, "user_id": user.user_id})
    await _recalc_balances(user.user_id)

    new_balance = await _get_balance(user.user_id)
    await _audit(
        user.user_id, "cancel_compensatory",
        entry_id=comp_id, service_date=existing.get("date"),
        old_data=existing,
        balance_before=balance_before, balance_after=new_balance,
        correction_reason="Compensatória cancelada — horas devolvidas",
    )
    return {"message": "Compensatory cancelled, hours restored"}


# ─── Audit log ────────────────────────────────────────────────────────────────

@router.get("/hour-bank/audit", response_model=List[dict])
@limiter.limit(_GET_RATE)
async def get_audit(
    request: Request,
    page: int = 1,
    per_page: int = 50,
    user: User = Depends(get_current_user),
):
    per_page = max(1, min(per_page, 200))
    page = max(1, page)
    skip = (page - 1) * per_page
    logs = await _db.db.hour_bank_audit.find(
        {"user_id": user.user_id}, {"_id": 0}
    ).sort("timestamp", -1).skip(skip).limit(per_page).to_list(None)
    return logs


# ─── Reset ────────────────────────────────────────────────────────────────────

@router.post("/hour-bank/reset")
@limiter.limit("2/minute")
async def reset_hour_bank(request: Request, user: User = Depends(require_header_auth)):
    r1 = await _db.db.hour_bank_entries.delete_many({"user_id": user.user_id})
    r2 = await _db.db.compensatories.delete_many({"user_id": user.user_id})
    r3 = await _db.db.hour_bank_audit.delete_many({"user_id": user.user_id})
    return {
        "message": "Hour bank reset",
        "entries_deleted": r1.deleted_count,
        "compensatories_deleted": r2.deleted_count,
        "audit_deleted": r3.deleted_count,
    }
