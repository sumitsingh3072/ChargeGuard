class Problem(Exception):
    """Something the caller should be told about."""

    def __init__(self, status: int, code: str, message: str = "", fields: dict[str, str] | None = None):
        super().__init__(message or code)
        self.status, self.code, self.message, self.fields = status, code, message, fields

    def body(self) -> dict:
        return {
            "error": {
                "code": self.code,
                **({"message": self.message} if self.message else {}),
                **({"fields": self.fields} if self.fields else {}),
            }
        }


NOT_FOUND = ("not_found", "We couldn’t find that.")
