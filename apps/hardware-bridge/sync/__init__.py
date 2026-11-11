"""
Offline-First SQLite Outbox (Store-and-Forward) Subsystem.
Ensures zero data loss during network dropouts by persisting sessions locally and syncing with exponential backoff.
"""

from .outbox import OutboxQueue, OutboxItem, OutboxStats

__all__ = ["OutboxQueue", "OutboxItem", "OutboxStats"]

