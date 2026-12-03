"""Lightweight async Motor-compatible wrapper around mongomock for fast deterministic tests."""
from typing import Any, Dict, List, Optional
import mongomock


class AsyncMockCursor:
    def __init__(self, cursor: Any) -> None:
        self._cursor = cursor

    def sort(self, key_or_list: Any, direction: Optional[int] = None) -> "AsyncMockCursor":
        if direction is not None:
            self._cursor = self._cursor.sort(key_or_list, direction)
        else:
            self._cursor = self._cursor.sort(key_or_list)
        return self

    async def to_list(self, length: Optional[int] = None) -> List[Dict[str, Any]]:
        docs = list(self._cursor)
        if length is not None:
            return docs[:length]
        return docs


class AsyncMockCollection:
    def __init__(self, col: Any) -> None:
        self._col = col

    async def find_one(self, filter_dict: Optional[Dict[str, Any]] = None, *args: Any, **kwargs: Any) -> Any:
        return self._col.find_one(filter_dict or {}, *args, **kwargs)

    def find(self, filter_dict: Optional[Dict[str, Any]] = None, *args: Any, **kwargs: Any) -> AsyncMockCursor:
        return AsyncMockCursor(self._col.find(filter_dict or {}, *args, **kwargs))

    async def insert_one(self, doc: Dict[str, Any]) -> Any:
        return self._col.insert_one(doc)

    async def update_one(self, filter_dict: Dict[str, Any], update: Dict[str, Any], upsert: bool = False) -> Any:
        return self._col.update_one(filter_dict, update, upsert=upsert)

    async def update_many(self, filter_dict: Dict[str, Any], update: Dict[str, Any]) -> Any:
        return self._col.update_many(filter_dict, update)

    async def delete_one(self, filter_dict: Dict[str, Any]) -> Any:
        return self._col.delete_one(filter_dict)

    async def delete_many(self, filter_dict: Dict[str, Any]) -> Any:
        return self._col.delete_many(filter_dict)

    async def count_documents(self, filter_dict: Optional[Dict[str, Any]] = None) -> int:
        return self._col.count_documents(filter_dict or {})

    async def create_index(self, *args: Any, **kwargs: Any) -> str:
        return self._col.create_index(*args, **kwargs)


class AsyncMockDatabase:
    def __init__(self, name: str = "shesafe_test") -> None:
        self._client = mongomock.MongoClient(tz_aware=True)
        self._db = self._client[name]

    def __getattr__(self, item: str) -> AsyncMockCollection:
        return AsyncMockCollection(self._db[item])

    async def command(self, cmd: str) -> Dict[str, int]:
        return {"ok": 1}
