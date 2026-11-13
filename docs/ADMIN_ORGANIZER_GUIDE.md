# CAM. PowerPlay 3.0 — Admin & Organizer Studio Guide

This guide details all management capabilities in the **Organizer Studio** (`/organizer`) and **Staff Portal** (`/portal`), including Photobooth Session Monitoring, Physical Reprints, Event Photo Management, and Attendee Leads.

---

## 1. Quick Metrics & Studio Overview

At the top of the Organizer Studio, key real-time metrics summarize current event operations:
- **Events**: Total active events managed by the account.
- **Collections**: Curated collections grouping themed events.
- **Photos & Videos Managed**: Ingested media items indexed across all events.
- **Sesi Photobooth**: Total completed photobooth sessions recorded.
- **Total Cetak Fisik**: Cumulative count of physical photo strip prints.

---

## 2. Riwayat Photobooth (Session Monitor & Reprinting)

The **"Riwayat Photobooth"** tab provides comprehensive oversight of kiosk sessions:

### 2.1 Filtering & Search Capabilities
- **Filter by Event**: Filter sessions by a specific event or view all events together.
- **Filter by Claim Status**:
  - `Semua Status`: All sessions.
  - `Terklaim / Unlocked`: Sessions where participants filled their contact form and unlocked their gallery.
  - `Belum Diklaim / Locked`: Sessions waiting for QR scan.
- **Search Bar**: Real-time filtering by Session ID, Participant Name, Phone Number, or Event Title.
- **Layout Modes**: Toggle between **Grid Cards** (visual strip previews) and **Tabel** (dense operational list).
- **Export CSV**: Generates a complete UTF-8 CSV spreadsheet with Session IDs, timestamps, layouts, tone filters, claim status, participant names, WhatsApp numbers, email addresses, and print counts.

### 2.2 Visual Strip Preview & 30 FPS Video Player Modal
Clicking on any session card or table row opens the **Detail Sesi Modal**:
- **Strip Image (HD)**: View the full-resolution 300 DPI composite strip with download link.
- **Video 30 FPS**: Embedded HTML5 video player playing the exact 30 FPS animated video strip with animated frame borders.
- **GIF Loop**: Lightweight animated GIF preview.
- **Lead / Peserta**: Name, phone number with one-click WhatsApp chat link (`https://wa.me/...`), email, and consent version.
- **Direct Vault Link**: One-click button to open the attendee's mobile claim portal (`/c/[sessionId]`).

### 2.3 Physical Print Tracking & Reprints
- Each session displays a print badge (e.g. `1x Cetak`, `2x Cetak`).
- Operators can click **"Cetak Ulang (+1)"** to track physical reprint requests.
- The server validates operator authorization (`ADMIN` or `ORGANIZER`), updates the session audit trail, and increments the counter immediately without page reloading.

---

## 3. Event Photo Management & Cover Customization

Under the **Events** tab, each event card provides direct media controls:

### 3.1 Edit Event Details ("Edit")
Clicking **"Edit"** opens the event editor form:
- **Judul Acara**: Update event title.
- **Tanggal Acara**: Update scheduled event date.
- **Lokasi**: Venue or city name.
- **URL Foto Cover**: Direct image URL or path.
- **Deskripsi**: Event description and guest instructions.
- **Akses Galeri**:
  - `PUBLIC`: Accessible by any visitor.
  - `UNLISTED`: Hidden from directory; accessible only with direct link and access key.
  - `INVITED_ONLY`: Restricted to guests with email invitations.

### 3.2 Manage Event Media ("Foto")
Clicking **"Foto"** opens the dedicated media manager modal:
- **Photo Grid**: Displays all uploaded documentation photos for that event.
- **Set as Cover ("Set Cover")**: Click any photo to instantly make it the event's primary cover image. The card updates with a golden `★ COVER` badge.
- **Delete Photo ("Hapus")**: Permanently deletes unwanted or blurry photos with confirmation, updating the event's media count in real time.
- **Upload New Photos Shortcut**: Jumps straight to the chunked resumable upload tab with the current event pre-selected.

---

## 4. Attendee Leads & Privacy Compliance

Under the **"Data Peserta & Leads"** tab:
- Organizers can view attendee contact details submitted through the photobooth QR claim vault.
- View participant names, verified WhatsApp numbers, email addresses, and consent policy versions.
- Export all lead records to CSV for event marketing and guest follow-up.

