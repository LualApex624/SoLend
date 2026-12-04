"""JSON schemas shared with the program tooling and the web application."""

import json
import math
from pathlib import Path

import jsonschema

CONTRACTS = Path(__file__).resolve().parents[2] / "contracts"


class ContractError(ValueError):
    """A document that does not follow its schema."""


def _finite(literal: str) -> float:
    value = float(literal)
    if not math.isfinite(value):
        raise ContractError(f"every number must be finite, found {literal}")
    return value


def validate(document: object, schema_name: str) -> None:
    schema = json.loads((CONTRACTS / schema_name).read_text())
    try:
        jsonschema.validate(document, schema)
    except jsonschema.ValidationError as error:
        raise ContractError(f"{error.json_path}: {error.message}") from error


def read_json(path: Path, schema_name: str) -> dict:
    try:
        text = Path(path).read_text()
        # NaN slips through every schema bound because it compares false to everything.
        document = json.loads(text, parse_constant=_finite, parse_float=_finite)
    except (OSError, json.JSONDecodeError) as error:
        raise ContractError(f"cannot read {path}: {error}") from error
    validate(document, schema_name)
    return document
