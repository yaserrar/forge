"""Writes the OpenAPI schema to openapi.json: python -m app.openapi

Frontends generate their types from it (npx openapi-typescript openapi.json -o src/types/api.gen.ts).
Commit it: a breaking change to the API then shows up in review.
"""

import json
from pathlib import Path

from app.main import app


def main() -> None:
    Path("openapi.json").write_text(json.dumps(app.openapi(), indent=2) + "\n")


if __name__ == "__main__":
    main()
