from typing import Annotated

from pydantic import AfterValidator


def validate_page_size(value: int) -> int:
    if value not in (10, 20, 50, 100):
        raise ValueError("page_size must be 10, 20, 50 or 100")
    return value


PageSize = Annotated[int, AfterValidator(validate_page_size)]
