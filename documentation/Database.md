# QUEST Finder database
The initial MySQL 8 migration is database/schema.sql. Run it on an empty database before seed.sql. It creates missing tables and does not downgrade, alter or delete existing columns. Subsequent schema changes need their own migration. All timestamps use the MySQL server clock. Event dates and approximate times are entered as Pakistan campus local time.

## ER diagram
```mermaid
erDiagram
  departments ||--o{ users : includes
  departments o|--o{ offices : manages
  users ||--o{ sessions : owns
  users ||--o{ reports : posts
  categories ||--o{ reports : classifies
  locations ||--o{ reports : locates
  reports ||--o| handovers : records
  offices ||--o{ handovers : receives
  reports ||--o{ claims : attracts
  users ||--o{ claims : requests
  reports o|--o{ images : illustrates
  claims o|--o{ images : supports
  reports ||--o{ matches : lost
  reports ||--o{ matches : found
  reports ||--o{ conversations : anchors
  users ||--o{ conversations : visits
  conversations ||--o{ messages : contains
  users ||--o{ messages : sends
  users ||--o{ notifications : receives
  users ||--o{ blocks : initiates
  users ||--o{ blocks : blocked
  users ||--o{ abuse_reports : files
  reports ||--o{ abuse_reports : concerns
  conversations o|--o{ abuse_reports : concerns
  users o|--o{ activity_logs : acts
```
Email codes can exist before a user is registered, so they are independent.

## Data dictionary
Each table uses an auto-increment integer id unless a different key is stated. Exact types, nullability, foreign keys, checks and indexes are in schema.sql.

| Table | Fields and purpose |
|---|---|
| departments | Unique name. Used by people and offices. |
| categories | Unique name and in-person verification guide. |
| locations | Unique campus place where the item was last seen or found. |
| offices | Name, optional department_id, building, contact, hours, instructions, active and sample flags. |
| users | Unique email, full_name, private phone, role, department_id, roll_no, password_hash, verified, admin, active. Role and roll number are self-declared. |
| sessions | SHA-256 token digest as key, user_id and expiry. The random token stays in an HttpOnly cookie. |
| email_otps | Email + purpose key, Argon2 digest, expiry and failed attempts. |
| reports | user_id, kind, title, category_id, color, location_id, event_date, event_time, description, private_detail, status, hidden, created, active_since, reminded and closed_at. |
| handovers | report_id key, office_id, submitted_at, pickup and instructions. Null submission means planned. |
| images | Exactly one report_id or claim_id, scope, unique asset key and storage provider. Private proof is owner-only. |
| claims | Unique report_id + user_id pair, proof, state and created. One person's claim cannot close a listing. |
| matches | lost_id + found_id key, score. Derived suggestions only. |
| conversations | Unique report_id + visitor_id pair. The other participant is the report author. |
| messages | conversation_id, sender_id, body, created. |
| notifications | user_id, body, target, seen, created. |
| blocks | user_id + blocked_id key. Stops new messages in both directions. |
| abuse_reports | user_id, report_id, optional conversation_id, reason, resolved, created. |
| activity_logs | user_id, event and created. Report and administrative actions. |

## Design rationale
Common report fields live once. A Found report adds one handover. Claimants, photos and messages have their own rows. Names of departments, categories and offices are looked up by foreign key. Creating a report with its images and handover is a transaction. A failed insert rolls back the group. A claim can be collected while the Found listing remains active until its creator confirms return. Moderators can hide listings but cannot report an owner's recovery.

## Matching
Same category, different authors, active visible reports, found date from 0 to 30 days after loss. Category 30, same location 20, matching color 15, within three days 15, shared English word of four or more letters 20. Threshold 65 out of 100. These are heuristic points, not a probability. Never use a match as proof.
