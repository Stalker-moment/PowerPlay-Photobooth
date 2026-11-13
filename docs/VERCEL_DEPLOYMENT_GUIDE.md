# CAM. PowerPlay 3.0 — Vercel Deployment Guide for Client Web

This guide details how to deploy **`apps/client-web`** to **Vercel** as a standalone, high-performance public client application for event attendees and mobile QR claims.

---

## 1. Why Separate the Client Web from the Photobooth Stand?

| Feature / Aspect | Local Stand Photobooth (`apps/web`) | Vercel Client Web (`apps/client-web`) |
| :--- | :--- | :--- |
| **Target Audience** | Kiosk operator & guests standing at the booth | Guests on smartphones anywhere in the venue/home |
| **Hosting Location** | On-premise mini-PC / laptop at the venue | Vercel Global Edge Network (CDN) |
| **Hardware Access** | Requires USB webcam / DSLR, thermal printer | Zero hardware dependencies |
| **Included Features** | Countdown capture, frame shaders, printer spooler | AI Face Gallery, QR Claim Vault, Shared Albums |
| **Port / Domain** | `http://localhost:3000` | `https://gallery.yourdomain.com` |

By deploying `apps/client-web` separately to Vercel, you ensure that:
1. Attendees scanning QR codes on their mobile phones get an ultra-fast, responsive web experience hosted on Vercel's global CDN.
2. The local photobooth hardware controls, operator drawers, and camera drivers are never exposed to the public internet.

---

## 2. Prerequisites

1. A **Vercel Account** ([vercel.com](https://vercel.com)).
2. A Git repository hosting this project (GitHub, GitLab, or Bitbucket).
3. A publicly accessible URL for your CAM. API backend (e.g. `https://api.yourdomain.com` or an ngrok/Cloudflare tunnel during testing).

---

## 3. Step-by-Step Vercel Deployment

### Step 1: Import Project in Vercel
1. Log in to your Vercel Dashboard.
2. Click **"Add New…"** $\to$ **"Project"**.
3. Select your Git repository containing `PowerPlay-Photobooth`.

### Step 2: Configure Root Directory
In the Vercel project configuration screen:
1. Locate the **Root Directory** field.
2. Click **"Edit"** and select or type:
   ```
   apps/client-web
   ```
3. Click **"Continue"**.

### Step 3: Configure Build & Development Settings
Vercel will automatically detect **Next.js**:
- **Framework Preset**: `Next.js`
- **Build Command**: `next build` (or leave default)
- **Output Directory**: `.next` (leave default)
- **Install Command**: `npm install` (leave default)

### Step 4: Add Environment Variables
In the **Environment Variables** section, add:

| Key | Example Value | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_API_URL` | `https://api.yourdomain.com` | Publicly reachable HTTPS address of `apps/api`. |
| `NEXT_PUBLIC_SITE_NAME` | `CAM. Event Gallery` | Name displayed in browser title and meta tags. |
| `NEXT_PUBLIC_DEFAULT_LOCALE` | `id` | Default interface language (`id` for Indonesian, `en` for English). |

> [!IMPORTANT]
> Ensure that `NEXT_PUBLIC_API_URL` does NOT point to `http://localhost:4000` on production, as attendee smartphones scanning the QR code cannot access localhost on your kiosk machine. Use a public domain, VPS IP, or Cloudflare Tunnel.

### Step 5: Click "Deploy"
1. Click **"Deploy"**.
2. Vercel will install dependencies, compile the TypeScript code, and generate static and dynamic edge routes.
3. Once completed, your Vercel deployment URL will be live (e.g. `https://cam-gallery.vercel.app`).

---

## 4. Backend CORS Configuration

To allow your Vercel application to fetch media and submit claims to `apps/api`, ensure that your API server allows the Vercel domain in CORS:

In `apps/api/src/index.ts`:
```typescript
const allowedOrigins = [
  'http://localhost:3000',
  'http://localhost:3001',
  'https://cam-gallery.vercel.app',
  'https://gallery.yourdomain.com',
];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin) || origin.endsWith('.vercel.app')) {
      callback(null, true);
    } else {
      callback(new Error('Blocked by CORS'));
    }
  },
  credentials: true,
}));
```

---

## 5. Configuring the Photobooth Kiosk for Vercel QR Codes

To ensure the photobooth kiosk generates QR codes pointing to your Vercel client web application:

1. In the kiosk machine's `apps/web/.env.local`:
   ```env
   # Set the public claim URL to your Vercel domain
   NEXT_PUBLIC_CLAIM_BASE_URL=https://gallery.yourdomain.com
   ```
2. When a photobooth session completes, the QR code on the kiosk screen will encode:
   ```
   https://gallery.yourdomain.com/c/<claimToken>
   ```
3. Attendees scan the QR code with their mobile cameras, opening your Vercel-hosted gallery immediately.

