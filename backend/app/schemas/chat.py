from datetime import datetime

from pydantic import Field

from app.core.enums import Role
from app.schemas.common import Schema


class ChatUser(Schema):
    id: int
    full_name: str
    role: Role
    subtitle: str | None = None
    online: bool = False


class MessageRead(Schema):
    id: int
    thread_id: int  # < 0 for a team chat (-group_id)
    sender_id: int
    sender_name: str | None = None  # team chats: who wrote it
    body: str
    created_at: datetime
    read_at: datetime | None = None


class GroupBrief(Schema):
    id: int
    name: str
    members: int


class ThreadRead(Schema):
    id: int  # direct: thread id; team chat: -group_id
    kind: str = "direct"  # direct | group
    title: str | None = None
    peer: ChatUser | None = None
    group: GroupBrief | None = None
    last_message: MessageRead | None = None
    unread: int = 0
    last_message_at: datetime


class ThreadCreate(Schema):
    user_id: int


class MessageCreate(Schema):
    body: str = Field(min_length=1, max_length=4000)
