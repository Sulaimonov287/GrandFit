from decimal import Decimal
from typing import Annotated, Any, Optional

from pydantic import BaseModel, ConfigDict, PlainSerializer, create_model

# Decimal in DB, number in JSON (frontend friendly).
Money = Annotated[Decimal, PlainSerializer(lambda v: float(v), return_type=float, when_used="json")]


class Schema(BaseModel):
    model_config = ConfigDict(from_attributes=True, str_strip_whitespace=True)


class Message(Schema):
    detail: str


def partial_model(model: type[BaseModel], name: str | None = None) -> type[BaseModel]:
    """Build an 'Update' schema where every field of `model` is optional (for PATCH)."""
    fields: dict[str, Any] = {
        field_name: (Optional[field.annotation], None)  # noqa: UP045
        for field_name, field in model.model_fields.items()
    }
    return create_model(name or f"{model.__name__}Update", __base__=Schema, **fields)
