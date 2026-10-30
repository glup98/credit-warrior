import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.base import RefundDestinationEnum
from app.models.refund import Refund
from app.schemas.refund import RefundCreate, RefundResponse, RefundUpdate
from app.services.refund_service import RefundService

router = APIRouter(prefix="/refunds", tags=["refunds"])

DbSession = Annotated[Session, Depends(get_db)]


@router.get("", response_model=list[RefundResponse])
def list_refunds(
    db: DbSession,
    card_id: uuid.UUID | None = None,
    expense_id: uuid.UUID | None = None,
    destination: RefundDestinationEnum | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> list[Refund]:
    return RefundService(db).list_refunds(
        card_id=card_id,
        expense_id=expense_id,
        destination=destination,
        date_from=date_from,
        date_to=date_to,
    )


@router.post("", response_model=RefundResponse, status_code=status.HTTP_201_CREATED)
def create_refund(payload: RefundCreate, db: DbSession) -> Refund:
    return RefundService(db).create_refund(payload)


@router.get("/{refund_id}", response_model=RefundResponse)
def get_refund(refund_id: uuid.UUID, db: DbSession) -> Refund:
    return RefundService(db).get_refund(refund_id)


@router.patch("/{refund_id}", response_model=RefundResponse)
def update_refund(refund_id: uuid.UUID, payload: RefundUpdate, db: DbSession) -> Refund:
    return RefundService(db).update_refund(refund_id, payload)


@router.delete("/{refund_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_refund(refund_id: uuid.UUID, db: DbSession) -> Response:
    RefundService(db).delete_refund(refund_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
