"""Print the OpenAPI schema; the frontend generates its typed client from it."""

import json

from app.main import create_app

print(json.dumps(create_app().openapi(), indent=2, sort_keys=True))
