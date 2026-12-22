# VAMO Showcase Landing Page

A high-performance, dark-aesthetic showcase landing page for VAMO built with **Next.js (App Router) + Tailwind CSS**, statically exported for free hosting on **Vercel** or any static host.

---

## Quick Start

```bash
# 1. Navigate to the landing directory
cd landing

# 2. Run local development server
npm run dev

# 3. Test static build & export (generates out/)
npm run build
```

---

## 1. Demo video

- Video: `public/videos/vamo-app-preview.mp4`, poster: `public/videos/vamo-app-poster.webp`.
- `components/DemoPlayer.tsx` plays it only while it is on screen. Each step jumps to a time in the video, so update the `start` values in `STEPS` when you replace the file.

---

## 2. App screenshot

The trip plan section shows `public/images/app-screens/3-destination.webp` (720x1600). The values beside it (`BUDGETS` in `app/page.tsx`) come from the same result, so change them together.

---

## 3. Configuring the Waitlist

The landing page features a zero-backend waitlist form with client-side email validation and no email logging. It natively supports **Formspree**, **Google Forms**, and generic form webhooks (e.g., Tally).

If no waitlist environment variable is configured, the form displays a clear error informing you that configuration is required.

Create a `.env.local` file inside `landing/`:

### Option A: Formspree (Recommended)
1. Create a free form endpoint at [formspree.io](https://formspree.io).
2. Copy your form ID / submission URL.
3. Add to `landing/.env.local`:
   ```env
   NEXT_PUBLIC_FORMSPREE_URL=https://formspree.io/f/mblrgpzw
   ```
The form sends a clean JSON POST `{ email }` with `Accept: application/json` headers.

### Option B: Google Forms
1. Create a Google Form with a single "Email" short answer field.
2. Click the three dots (top right) -> **Get pre-filled link**.
3. Type a sample email (e.g., `test@example.com`) and click **Get link**.
4. Inspect the copied link:
   - Form URL: `https://docs.google.com/forms/d/e/1FAIpQLSc.../formResponse` (replace `/viewform` with `/formResponse`).
   - Entry ID: Look for `entry.123456789=test%40example.com`. The ID is `entry.123456789` (or just `123456789`).
5. Add to `landing/.env.local`:
   ```env
   NEXT_PUBLIC_GOOGLE_FORMS_URL=https://docs.google.com/forms/d/e/1FAIpQLSc.../formResponse
   NEXT_PUBLIC_GOOGLE_FORMS_ENTRY_ID=entry.123456789
   ```
The form submits with `mode: 'no-cors'` over URL-encoded form data.

### Option C: Generic / Tally Webhook
```env
NEXT_PUBLIC_WAITLIST_URL=https://tally.so/r/your-tally-id
```

### GitHub Link (Optional)
```env
NEXT_PUBLIC_GITHUB_URL=https://github.com/25Pradnyesh/Travel-AI-
```

The public contact address and site URL are in `lib/site.ts`. When the domain changes, also set `NEXT_PUBLIC_APP_URL`.

---

## 4. Asset Verification & Production Guard

The repository verifies all visual assets before building:
- **In Development (`npm run dev`)**: Assets are verified on startup and during builds.
- **In Production (`VERCEL_ENV=production` or `npm run verify-assets -- --production`)**: The build strictly **FAILS** if any of the five screenshots in `landing/public/shots/` or `landing/public/demo.mp4` are missing or below threshold file size.

### Running Asset Verification:
```bash
# Check current asset status (warns in dev, fails in prod):
npm run verify-assets

# Test strict production check locally:
npm run verify-assets -- --production
```

---

## 5. Deploying to Vercel (Free Tier)

This landing page is configured for static export (`output: 'export'`), producing a zero-maintenance `out/` directory.

### Method 1: Vercel CLI
```bash
# From landing/ directory:
npx vercel
```
- Set **Root Directory** to `landing`
- Framework Preset: **Next.js**
- Add Environment Variables:
  - Formspree: `NEXT_PUBLIC_FORMSPREE_URL`
  - Or Google Forms: `NEXT_PUBLIC_GOOGLE_FORMS_URL` & `NEXT_PUBLIC_GOOGLE_FORMS_ENTRY_ID`

### Method 2: GitHub Integration
1. Push the repository to GitHub.
2. Go to [vercel.com/new](https://vercel.com/new) and import the repository.
3. In **Project Settings**:
   - **Root Directory**: `landing`
   - **Build Command**: `next build`
   - **Output Directory**: `out`
4. In **Environment Variables**, add your waitlist variables.
5. Click **Deploy**.

---

## 6. Hero photos

The hero shows a 9:16 crop of a landscape photo, then opens it to the full place. To add a place, put a 2000px-wide WebP (400KB or less) in `public/photos/` and add it to `PLACES` in `components/HeroReveal.tsx`. Choose photos with the landmark about 60 to 75% from the left, so it sits inside the crop.

---

## 7. QR Code Route & Generator

- View the live QR code in the browser at `/qr` (e.g. `http://localhost:3000/qr` or `https://your-domain.vercel.app/qr`).
- Print an ASCII QR code in your terminal and generate `landing/public/qr.svg`:
  ```bash
  npm run qr
  # or with a custom URL:
  node scripts/print-qr.js https://my-custom-url.com
  ```
- Uses a **zero-dependency pure TypeScript/JavaScript QR matrix generator**.

