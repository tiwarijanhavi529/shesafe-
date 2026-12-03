from datetime import datetime, timezone
import secrets
from typing import Any, List
from fastapi import APIRouter, Depends, HTTPException, status
from app.db import get_db
from app.models import ContactCreate, ContactUpdate
from app.security import get_current_user

router = APIRouter(prefix="/contacts", tags=["contacts"])

MAX_CONTACTS = 5


def _serialize_contact(doc: dict) -> dict:
    return {
        "contact_id": doc["contact_id"],
        "name": doc["name"],
        "phone": doc.get("phone"),
        "email": doc.get("email"),
        "relation": doc.get("relation", ""),
        "is_primary": bool(doc.get("is_primary", False)),
    }


@router.get("")
async def list_contacts(
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> List[dict]:
    docs = await db.contacts.find({"user_id": current_user["user_id"]}).to_list(length=10)
    # Primary first
    epoch = datetime.min.replace(tzinfo=timezone.utc)
    def _sort_key(c: dict):
        dt = c.get("created_at") or epoch
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return (0 if c.get("is_primary") else 1, dt)

    docs.sort(key=_sort_key)
    return [_serialize_contact(c) for c in docs]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_contact(
    payload: ContactCreate,
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> dict:
    user_id = current_user["user_id"]
    existing = await db.contacts.find({"user_id": user_id}).to_list(length=10)
    if len(existing) >= MAX_CONTACTS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Maximum {MAX_CONTACTS} emergency contacts allowed.",
        )

    is_primary = payload.is_primary or len(existing) == 0
    if is_primary:
        await db.contacts.update_many({"user_id": user_id}, {"$set": {"is_primary": False}})

    doc = {
        "contact_id": f"cnt_{secrets.token_urlsafe(10)}",
        "user_id": user_id,
        "name": payload.name,
        "phone": payload.phone,
        "email": str(payload.email) if payload.email else None,
        "relation": payload.relation.strip(),
        "is_primary": is_primary,
        "created_at": datetime.now(timezone.utc),
    }
    await db.contacts.insert_one(doc)
    return _serialize_contact(doc)


@router.put("/{contact_id}")
async def update_contact(
    contact_id: str,
    payload: ContactUpdate,
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> dict:
    user_id = current_user["user_id"]
    existing = await db.contacts.find_one({"contact_id": contact_id, "user_id": user_id})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contact not found")

    updates: dict = {}
    if payload.name is not None:
        updates["name"] = payload.name.strip()
    if "phone" in payload.model_fields_set:
        updates["phone"] = payload.phone
    if "email" in payload.model_fields_set:
        updates["email"] = str(payload.email) if payload.email else None
    if payload.relation is not None:
        updates["relation"] = payload.relation.strip()
    if payload.is_primary is not None:
        if payload.is_primary:
            await db.contacts.update_many({"user_id": user_id}, {"$set": {"is_primary": False}})
        updates["is_primary"] = payload.is_primary

    new_phone = updates.get("phone", existing.get("phone"))
    new_email = updates.get("email", existing.get("email"))
    if not new_phone and not new_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Contact must have at least a phone number or an email address.",
        )

    if updates:
        await db.contacts.update_one({"contact_id": contact_id, "user_id": user_id}, {"$set": updates})
        existing.update(updates)
    return _serialize_contact(existing)


@router.delete("/{contact_id}")
async def delete_contact(
    contact_id: str,
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> dict:
    user_id = current_user["user_id"]
    existing = await db.contacts.find_one({"contact_id": contact_id, "user_id": user_id})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contact not found")

    await db.contacts.delete_one({"contact_id": contact_id, "user_id": user_id})
    if existing.get("is_primary"):
        remaining = await db.contacts.find({"user_id": user_id}).to_list(length=5)
        if remaining:
            await db.contacts.update_one(
                {"contact_id": remaining[0]["contact_id"]},
                {"$set": {"is_primary": True}},
            )
    return {"deleted": True}
