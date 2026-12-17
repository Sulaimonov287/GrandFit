"""Import all models so SQLAlchemy metadata knows every table."""

from app.models.applications import ClubApplication, CoachApplication
from app.models.assistant import AssistantConversation, AssistantMessage
from app.models.billing import Expense, Lead, Payment, PromoCode, Subscription, Tariff
from app.models.chat import ChatMessage, ChatThread, GroupChatMessage, GroupChatRead
from app.models.club import Branch, Hall, SportDirection
from app.models.marketplace import OnlineTransaction, Order, OrderItem, PaymentEvent, Product
from app.models.messaging import Broadcast, EmailLog
from app.models.notification import Notification
from app.models.people import Athlete, AthleteEvent, Coach, coach_branches, coach_directions, parent_links
from app.models.platform import Club, SaasPlan
from app.models.stats import MetricTemplate, StatRecord
from app.models.tournament import Match, Tournament, TournamentParticipant
from app.models.system import EmailCode, ErrorEvent, PushSubscription, SessionReminder
from app.models.training import Attendance, Booking, Group, GroupMember, TrainingSession, WaitlistEntry
from app.models.user import User
from app.models.wellness import DailyLog, NutritionPlan, PersonalEvent, TrainingPlan

__all__ = [
    "AssistantConversation",
    "AssistantMessage",
    "Athlete",
    "AthleteEvent",
    "Attendance",
    "Booking",
    "Broadcast",
    "Branch",
    "Club",
    "ChatMessage",
    "ClubApplication",
    "CoachApplication",
    "ChatThread",
    "GroupChatMessage",
    "GroupChatRead",
    "Coach",
    "DailyLog",
    "EmailCode",
    "EmailLog",
    "ErrorEvent",
    "Expense",
    "Group",
    "GroupMember",
    "Hall",
    "Lead",
    "Match",
    "MetricTemplate",
    "Notification",
    "NutritionPlan",
    "Payment",
    "PersonalEvent",
    "Order",
    "OrderItem",
    "OnlineTransaction",
    "PaymentEvent",
    "Product",
    "PushSubscription",
    "PromoCode",
    "SaasPlan",
    "SessionReminder",
    "SportDirection",
    "StatRecord",
    "Subscription",
    "Tariff",
    "Tournament",
    "WaitlistEntry",
    "TournamentParticipant",
    "TrainingPlan",
    "TrainingSession",
    "User",
    "coach_branches",
    "coach_directions",
    "parent_links",
]
