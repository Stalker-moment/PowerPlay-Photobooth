# CAM. Platform Access Control & Permissions Matrix

This document defines the server-enforced access control policy and permission boundaries for CAM. (Capture at Moment).

In accordance with strict security standards:
- **Default Deny**: All operations and resource requests are denied unless explicitly allowed below.
- **Identity Derivation**: User identity is derived strictly from the cryptographically verified JWT bearer session (`req.user.userId`). Client-supplied query parameters (`?userId=...`) or JSON payloads (`{ "organizerId": "..." }`) are never trusted for authorization and cannot override session identity.
- **Server Enforcement**: All checks are executed on the backend API. Client-side navigation toggles or hidden buttons are for user experience only, never security boundaries.

---

## 1. Role Definitions

| Role | Description |
| :--- | :--- |
| **Guest (Unauthenticated)** | An anonymous visitor without an active bearer session token. |
| **Attendee** | A verified registered user (`role: 'ATTENDEE'`) who participates in events, takes photobooth strips, and views personal face matches. |
| **Organizer** | A verified creator account (`role: 'ORGANIZER'`) permitted to create events, manage collections, and ingest event media. |
| **Event Owner** | The specific Organizer (`organizerId === req.user.userId`) who created a particular event or collection. |
| **Invited Member** | An attendee granted explicit access to an unlisted/private event (CAM-P1-03). |
| **Admin** | System operator (`role: 'ADMIN'`) with comprehensive diagnostic, auditing, and maintenance capabilities. |

---

## 2. Resource Permissions Matrix

| Resource & Operation | Endpoint | Guest | Attendee | Organizer (Non-Owner) | Event Owner | Admin |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **View Public Events** | `GET /api/events` | Allowed (Sanitized) | Allowed (Sanitized) | Allowed (Sanitized) | Allowed (Includes private) | Allowed (All) |
| **View Event Details (Public)** | `GET /api/events/:slug` | Allowed (Sanitized) | Allowed (Sanitized) | Allowed (Sanitized) | Allowed | Allowed |
| **View Event Details (Private)** | `GET /api/events/:slug` | Denied (403) | Denied (403) | Denied (403) | Allowed | Allowed |
| **Create Event** | `POST /api/events` | Denied (401) | Denied (403) | Allowed | Allowed | Allowed |
| **Update Event** | `PUT /api/events/:slug` | Denied (401) | Denied (403) | Denied (403) | Allowed | Allowed |
| **Delete Event** | `DELETE /api/events/:slug` | Denied (401) | Denied (403) | Denied (403) | Allowed | Allowed |
| **Upload Media to Event** | `POST /api/events/:slug/upload` | Denied (401) | Denied (403) | Denied (403) | Allowed | Allowed |
| **Browse Event Media (Public)** | `GET /api/events/:slug/media` | Allowed | Allowed | Allowed | Allowed | Allowed |
| **Browse Event Media (Private)** | `GET /api/events/:slug/media` | Denied (403) | Denied (403) | Denied (403) | Allowed | Allowed |
| **Match Face in Event (Public)** | `GET /api/events/:slug/my-media` | Denied (401) | Allowed (Self) | Allowed (Self) | Allowed (Self) | Allowed (Self) |
| **Match Face in Event (Private)**| `GET /api/events/:slug/my-media` | Denied (401) | Denied (403) | Denied (403) | Allowed (Self) | Allowed (Self) |
| **View Public Collections** | `GET /api/collections` | Allowed (Sanitized) | Allowed (Sanitized) | Allowed (Sanitized) | Allowed | Allowed |
| **View Collection (Public Events)**| `GET /api/collections/:slug` | Allowed (Public only) | Allowed (Public only) | Allowed (Public only) | Allowed (Own events) | Allowed (All events) |
| **Create Collection** | `POST /api/collections` | Denied (401) | Denied (403) | Allowed | Allowed | Allowed |
| **Update Collection** | `PUT /api/collections/:slug` | Denied (401) | Denied (403) | Denied (403) | Allowed | Allowed |
| **Delete Collection** | `DELETE /api/collections/:slug` | Denied (401) | Denied (403) | Denied (403) | Allowed | Allowed |
| **Attach Event to Collection** | `POST /api/events` / `PUT /api/events/:slug` | Denied (401) | Denied (403) | Denied (403) | Allowed (Owned Coll.) | Allowed |
| **Global Media Catalog** | `GET /api/media/all` | Allowed (Public only) | Allowed (Public only) | Allowed (Public + Own) | Allowed (Public + Own) | Allowed (All) |
| **Global Face Matching** | `GET /api/media/my-media` | Denied (401) | Allowed (Self, Public) | Allowed (Self, Public+Own) | Allowed (Self, Public+Own) | Allowed (Self, All) |
| **Serve Thumbnail** | `GET /api/media/thumbnail/:filename` | Public media only | Public media only | Public + Own media | Public + Own media | Allowed (All) |
| **Serve Preview** | `GET /api/media/preview/:filename` | Public media only | Public media only | Public + Own media | Public + Own media | Allowed (All) |
| **HTTP 206 Video Stream** | `GET /api/media/stream/:filename` | Public media only | Public media only | Public + Own media | Public + Own media | Allowed (All) |
| **Delete Media Item** | `DELETE /api/media/:id` | Denied (401) | Denied (403) | Denied (403) | Allowed | Allowed |
| **Bulk Media Ingest (Catalog)** | `POST /api/media/upload` | Denied (401) | Denied (403) | Allowed | Allowed | Allowed |
| **System Statistics** | `GET /api/media/stats` | Allowed (Public stats)| Allowed (Public stats)| Allowed (Public + Own) | Allowed (Public + Own) | Allowed (System total) |
| **Upload Biometric Selfie** | `POST /api/user/:id/selfie` | Denied (401) | Allowed (Own ID only) | Allowed (Own ID only) | Allowed (Own ID only) | Allowed |
| **Reset Biometrics** | `POST /api/user/:id/reset-face` | Denied (401) | Allowed (Own ID only) | Allowed (Own ID only) | Allowed (Own ID only) | Allowed |
| **Bind Face Persona (Demo only)**| `POST /api/user/:id/bind-face-persona`| Denied (401) | Demo only (Own ID) | Demo only (Own ID) | Demo only (Own ID) | Allowed |
| **Create Offline Kiosk** | `POST /api/kiosks` | Denied (401) | Denied (403) | Denied (403) | Denied (403) | Allowed |
| **View Kiosk Locations** | `GET /api/kiosks` | Allowed | Allowed | Allowed | Allowed | Allowed |

---

## 3. Data Exposure Protections

1. **Organizer Privacy**:
   - `GET /api/events` and `GET /api/events/:slug` strictly exclude organizer email addresses from public responses (`select: { id: true, name: true, avatarUrl: true }`).
   - Organizer contact details are revealed only to administrative audits or within organizer authenticated sessions.

2. **Private Event Protection**:
   - Private events (`isPublic: false`) are filtered from public listings, unauthenticated lookups, other organizers, and non-owner attendees.
   - Thumbnails, previews, and HTTP 206 video range streaming endpoints query event visibility before streaming data. Unauthorized requests receive `403 Forbidden`.

3. **Face Biometric Isolation**:
   - Attendees can only register, modify, or erase face vectors for their own verified user record (`req.user.userId === req.params.id`). Tampered IDs receive `403 Forbidden`.
   - Raw 512-d embeddings are never returned across client endpoints.

