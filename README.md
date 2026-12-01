# ChatWave

A real-time, WhatsApp-inspired messaging web app built with **Next.js (App Router) + JavaScript + Tailwind CSS + Node.js + Socket.IO + MongoDB**, with Cloudinary for media and WebRTC for calls. It runs in any modern browser on desktop, tablet and mobile.

> **Security note:** ChatWave is **not end-to-end encrypted**. Traffic is encrypted in transit when you deploy behind HTTPS/WSS. Messages are stored in MongoDB and media in Cloudinary, so anyone with database or Cloudinary access can read them. WebRTC call media is encrypted between peers (DTLS-SRTP).

The project is **100% JavaScript**: no `.ts`/`.tsx` files and no TypeScript dependencies.

---

## Contents

1. [Features](#features)
2. [Architecture](#architecture)
3. [Quick start (local)](#quick-start-local)
4. [Environment variables](#environment-variables)
5. [MongoDB setup](#mongodb-setup)
6. [Cloudinary setup](#cloudinary-setup)
7. [SMS / OTP setup](#sms--otp-setup)
8. [Admin accounts](#admin-accounts)
9. [Testing](#testing)
10. [Production deployment](#production-deployment)
11. [Socket.IO events](#socketio-events)
12. [REST API](#rest-api)
13. [Known limitations](#known-limitations)

---

## Features

**Messaging (Socket.IO)**
- One-to-one and group chats with instant delivery.
- Sent → delivered → read ticks.
- Typing indicators, online status and last seen.
- Messages are saved to MongoDB *before* the server acknowledges them.
- Optimistic UI. A failed send can be retried, and the retry is idempotent: each message carries a `clientId` with a unique index on `(sender, clientId)`, so reconnects and retries never create duplicates.
- Reply, forward (up to 5 chats), edit (within 15 min), delete for me, and delete for everyone (within 48 h).
- Copy, emoji reactions, pin (up to 3 per chat), star.
- Unread counts and an unread separator. Infinite scroll uses cursor pagination and a virtualized list (react-virtuoso).
- Search inside a chat, plus a jump to any message (including ones not yet loaded).
- Global search across chats, people and messages.
- Per-user chat actions: archive, pin, mute (8 h / 1 week / always), clear, delete chat.
- Block and unblock, enforced both ways on the server.
- Report users, messages and groups. The report stores a snapshot of the message.
- Gap filling after a reconnect, plus Socket.IO connection-state recovery.

**Media (Cloudinary)**
- Images (JPG/PNG/WEBP/GIF), videos (MP4/WEBM/MOV), audio, voice notes and documents (PDF, Word, Excel, PowerPoint, TXT, CSV, ZIP).
- Server-side validation of size and **real MIME type from magic bytes**. The extension or browser-provided type alone is never trusted, and executable/HTML/SVG files are rejected.
- Upload progress with cancel, a full-screen viewer, downloads, drag-and-drop, and pasting images from the clipboard.
- Voice notes are recorded in the browser (MediaRecorder) with a live and a stored waveform, and play back with seeking.
- Uploads are recorded per owner in the `Upload` model. Messages can only attach uploads that belong to the sender, never arbitrary URLs.

**Groups**
- Create a group with name, photo and description; add and remove participants; leave.
- Promote and demote admins. Ownership transfers automatically when the owner leaves.
- Permissions: only admins can send / edit info & pin / add participants.
- @mentions with autocomplete, which create a notification.
- System messages for group events, a member list and shared media.

**Accounts**
- **No public sign-up.** An admin creates each user in *Admin → Users → Create user* (full name, username, password, optional phone). `/register` redirects to login and `POST /api/auth/register` returns 403.
- Users sign in with **username** (or phone) and password. Passwords have no complexity rules.
- Admins can reset any user's password; this signs the user out of all devices.

**Contacts, profile & privacy**
- Add or remove contacts.
- Search by @username or name, or by **verified** phone number (exact match only).
- Profile photo, name and about.
- Privacy for last seen/online, profile photo and about (Everyone / My contacts / Nobody), **enforced on the server**.
- Read receipts toggle. When it's off, the user neither sends nor sees read receipts in one-to-one chats.
- Phone numbers are only shown to people the owner has saved as contacts.

**Status (stories)**
- Text, image and video statuses with captions, visible to "My contacts" or "Contacts & chats".
- Viewer list, viewed/unviewed rings, and a story viewer with progress bars.
- Expire after 24 h: a cleanup job deletes the Cloudinary media, and a TTL index acts as a safety net.

**Calls (WebRTC)**
- One-to-one audio and video calls. Socket.IO carries only signaling (SDP and ICE); media is peer-to-peer or relayed through TURN.
- Incoming-call ringtone and banner; accept, decline, end.
- Mute, camera on/off, switch camera, call timer.
- Busy detection, a 45 s ring timeout, missed-call notifications and call history.

**Notifications**
- Browser notifications and synthesized sounds, which respect per-type settings, mute and focus.
- A notification center for mentions, group adds and missed calls.
- Unread count in the tab title.

**Settings**
- Change password (signs out other devices), privacy, notifications, light/dark/system theme, 7 chat wallpapers, blocked contacts, logout.

**Admin panel (`/admin`)**
- Separate login, cookie, JWT secret and collection. **There is no public admin registration.**
- Roles: `superadmin` > `admin` > `moderator`. Every admin API checks the role on the server. Pages are guarded by a server layout that re-verifies the token against the database.
- Login rate limiting and account lockout after 5 failures. Token versioning invalidates sessions on a password reset or deactivation.
- Dashboard: registered/active/online users, conversations, messages, groups, media uploads, suspended and reported users, open reports, and a sign-ups chart.
- Users: **create users**, set a user's password, search and filter, view details, suspend (revokes sessions and disconnects sockets immediately), reactivate, verify phone, verified badge, permanent delete.
- Groups: search, view members, remove inappropriate groups.
- Reports: review, resolve or dismiss, with actions (delete message, suspend user, remove group).
- Admin accounts: create, reset password, activate/deactivate. Every sensitive action is written to the **activity log**.

---

## Architecture

```
server.js                     ← one Node process: Next.js + Socket.IO on the same port
scripts/
  seed-admin.js               ← creates the initial superadmin from env vars
  smoke-test.js               ← end-to-end test against the real production server
src/
  middleware.js               ← page-level redirects (UX only; real auth is server-side)
  app/
    (auth)/login|register|verify|forgot-password/page.js
    (user)/chat/page.js       ← the messaging app (profile/settings open as side panels)
    admin/login/page.js
    admin/(panel)/layout.js   ← server-side admin guard
    admin/(panel)/dashboard|users|groups|reports|admins|logs|settings/page.js
    api/…/route.js            ← REST route handlers (auth, users, contacts, chats, messages,
                                groups, media, status, notifications, calls, reports, search, admin)
  components/                 ← .jsx UI (ui, auth, sidebar, chat, messages, modals, settings,
                                status, calls, admin, layout)
  hooks/                      ← *.hook.js (socket event registry, voice recorder, debounce, theme…)
  store/                      ← Zustand stores (*.hook.js)
  lib/                        ← client utilities (API client w/ refresh, socket client,
                                chat actions, WebRTC manager, formatting, sounds)
  validations/                ← Zod schemas shared by client forms and server
  server/
    config.utility.js
    database/db.utility.js
    models/*.model.js         ← 14 Mongoose models
    middleware/auth.middleware.js
    services/*.service.js     ← business logic shared by REST and Socket.IO
    socket/*.controller.js    ← Socket.IO handlers (messages, presence, calls)
    utils/*.utility.js        ← api wrapper, errors, tokens, cookies, rate limit, security
tests/*.test.js               ← Vitest + mongodb-memory-server + real socket.io clients
```

**Key design points**

- **One identity source.** REST and Socket.IO authenticate with the same HTTP-only access-token cookie and call the same services. Socket handlers never trust a client-supplied sender id.
- **REST ↔ socket bridge.** Next bundles route handlers separately from `server.js`, so the `io` instance and the Mongo connection live on `globalThis`. `mongoose`, `cloudinary` and similar packages are marked as `serverExternalPackages` so both sides share the same module instance.
- **Rooms.** `user:<id>` (all of a user's tabs and devices) carries messages and notifications. `conv:<id>` carries typing indicators and is joined only after a server-side membership check.
- **Sessions.** A short-lived JWT access cookie (15 min) and an opaque refresh cookie scoped to `/api/auth`, stored hashed and rotated on every use. **Reuse detection** revokes the whole session family. Refresh is single-flight on the client.
- **CSRF.** SameSite cookies, plus an Origin check on every mutating request.
- **Models** (in `src/server/models`): User, Admin, Conversation, Message, Group, Contact, BlockedUser, Status, Notification, Call, Report, RefreshSession, AdminActivityLog, Upload. Indexes cover cursor pagination `(conversation, createdAt, _id)`, idempotency `(sender, clientId)`, direct-chat uniqueness (`directKey`), a text index for message search, and TTL indexes for sessions, statuses and notifications.

---

## Quick start (local)

Requirements: **Node.js 20.10+** (tested on 24), a MongoDB database, and optionally a Cloudinary account for media.

```bash
cd chatwave
npm install
cp .env.example .env          # Windows: copy .env.example .env
```

Fill in `.env`. At minimum you need `MONGODB_URI`, `JWT_ACCESS_SECRET` and `ADMIN_JWT_SECRET`. Generate the secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Then:

```bash
npm run dev                   # http://localhost:3000  (Next dev + Socket.IO; restarts on server/ changes)
```

Create the first admin (see [Admin accounts](#admin-accounts)), create two users in **Admin → Users → Create user**, then sign in as each one in two different browsers or profiles to chat with yourself.

| Command | What it does |
|---|---|
| `npm run dev` | Development server (Next.js HMR + Socket.IO) |
| `npm run build` | Production build |
| `npm start` | Production server (`NODE_ENV=production node server.js`) |
| `npm run lint` | ESLint |
| `npm test` | Unit and integration tests (in-memory MongoDB) |
| `npm run smoke` | End-to-end test against the real built server (run `npm run build` first) |
| `npm run seed:admin` | Create the initial superadmin from env vars |

---

## Environment variables

See `.env.example` for the full annotated list.

| Variable | Required | Description |
|---|---|---|
| `MONGODB_URI` | ✅ | MongoDB connection string |
| `JWT_ACCESS_SECRET` | ✅ | ≥32 chars. Signs user access tokens |
| `ADMIN_JWT_SECRET` | ✅ | ≥32 chars, **different** from the above. Signs admin tokens |
| `APP_URL` | ✅ in prod | Public origin, e.g. `https://chat.example.com` (used for CORS and Origin checks) |
| `ALLOWED_ORIGINS` | | Extra comma-separated allowed origins |
| `PORT`, `HOSTNAME` | | Default `3000`, `0.0.0.0` |
| `ACCESS_TOKEN_TTL_SECONDS` | | Default 900 |
| `REFRESH_TOKEN_TTL_DAYS` | | Default 30 |
| `REQUIRE_PHONE_VERIFICATION` | | `true` = users must verify via OTP before logging in (needs an SMS provider) |
| `OTP_PROVIDER` | | `twilio` \| `console` (dev only) \| `none` |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` | if twilio | SMS credentials |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | for media | Cloudinary credentials (server-side only) |
| `CLOUDINARY_FOLDER` | | Default `chatwave` |
| `MAX_IMAGE_MB`, `MAX_VIDEO_MB`, `MAX_AUDIO_MB`, `MAX_DOCUMENT_MB` | | Defaults 10 / 64 / 16 / 25 |
| `REDIS_URL` | | Enables the Socket.IO Redis adapter for multiple instances |
| `ICE_SERVERS` | | JSON array of STUN servers |
| `TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL` | prod calls | TURN relay (see below) |
| `INITIAL_ADMIN_USERNAME`, `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD` | for seeding | Used only by `npm run seed:admin` |

No secret is exposed to the browser. Cloudinary uploads go through the server, and TURN credentials are served only to signed-in users.

---

## MongoDB setup

**Option A: MongoDB Atlas (recommended)**
1. Create a free cluster at <https://cloud.mongodb.com>.
2. Under *Database Access*, create a user with read/write access.
3. Under *Network Access*, allow your server's IP (or `0.0.0.0/0` while developing).
4. Under *Connect → Drivers*, copy the URI and set `MONGODB_URI=mongodb+srv://USER:PASS@cluster.xxxx.mongodb.net/chatwave`.

**Option B: local.** Install MongoDB Community, or run `docker run -d -p 27017:27017 mongo:7`, and use `MONGODB_URI=mongodb://127.0.0.1:27017/chatwave`.

Indexes are created automatically on startup (`autoIndex`). For very large production databases you may prefer to build indexes manually and set `autoIndex: false` in `src/server/database/db.utility.js`.

---

## Cloudinary setup

1. Create a free account at <https://cloudinary.com>.
2. From the dashboard, copy **Cloud name**, **API key** and **API secret** into `CLOUDINARY_*` in `.env`.
3. That's it. Images and avatars are stored as `image` resources (avatars are face-cropped to 640×640), videos and audio/voice notes as `video` resources, and documents as `raw`. Thumbnails are generated on the fly (`c_limit,w_…,q_auto,f_auto`).

Without Cloudinary credentials the app still works for text. The upload endpoint returns a clear "Media uploads are not configured" error, and `/api/auth/config` reports `uploadsAvailable: false`.

Deleting a message for everyone, an expired or deleted status, a replaced avatar, or a deleted account also destroys the Cloudinary asset. Assets shared by forwarded copies are kept until no message references them.

---

## SMS / OTP setup

OTP is used for phone verification and password reset. ChatWave **does not pretend** to verify phones without a provider: with `OTP_PROVIDER=none` the OTP endpoints return *503 "no SMS provider is configured"*, and the UI explains this.

- **Twilio (production):** set `OTP_PROVIDER=twilio` and the three `TWILIO_*` variables.
- **Console (development only):** set `OTP_PROVIDER=console`. Codes are printed to the server log. This provider is refused when `NODE_ENV=production`.
- **Another provider:** implement `{ name, send(to, body) }` in `src/server/services/otp.service.js` → `getSmsProvider()`.

Codes are 6 digits, stored hashed, expire after 10 minutes and allow at most 5 attempts. Requests are limited to 1 per minute and 5 per hour per number. Password-reset responses never reveal whether a number is registered.

---

## Admin accounts

There is **no admin sign-up page or endpoint**. Create the first superadmin from the command line:

```bash
# in .env (or inline env vars)
INITIAL_ADMIN_USERNAME=founder
INITIAL_ADMIN_EMAIL=founder@example.com
INITIAL_ADMIN_PASSWORD='choose-any-password'      # no complexity rules for admin passwords

npm run seed:admin
```

- The first seeded admin becomes **superadmin**. Running the script again doesn't overwrite anything; use `npm run seed:admin -- --reset-password` to reset that account's password.
- Remove `INITIAL_ADMIN_PASSWORD` from `.env` after seeding.
- Sign in at **`/admin/login`**. Create further accounts in **Admin → Admins**:
  - superadmin can create `admin` and `moderator` accounts and reset, deactivate or **delete** any non-superadmin.
  - admin can create `moderator` accounts, delete users and view the activity log.
  - moderator can manage users (suspend, verify), groups and reports.

---

## Testing

```bash
npm test          # 42 tests: auth, refresh rotation/reuse, privacy, authorization, admin roles & lockout,
                  # messaging idempotency, receipts, ownership, groups, upload spoofing, socket auth & realtime
npm run build && npm run smoke   # 23 end-to-end checks against the real server.js
```

Tests use `mongodb-memory-server` (it downloads a MongoDB binary on first run), so no external database is needed.

---

## Production deployment

### Vercel (works, with limits)

Vercel runs the app as serverless functions, which **cannot keep WebSocket connections open**, so `server.js` and Socket.IO don't run there. ChatWave detects this and switches to an HTTP fallback automatically:

- Sending, editing, deleting and read receipts go through the REST API, using the same idempotent server code.
- The chat list and the open conversation sync every ~3 s, so new messages arrive within a few seconds instead of instantly.
- Delivered and read ticks and online/last seen still work; each sync counts as a heartbeat.
- **Not available on Vercel:** typing indicators, instant push, and audio/video calls (they need WebSocket signaling).

Set the same environment variables in *Vercel → Project → Settings → Environment Variables*: `MONGODB_URI`, `JWT_ACCESS_SECRET`, `ADMIN_JWT_SECRET`, `APP_URL=https://<your-app>.vercel.app` and the `CLOUDINARY_*` variables. In MongoDB Atlas, allow access from anywhere (`0.0.0.0/0`), because Vercel IPs change.

For full real-time, deploy to a WebSocket-capable host instead. `render.yaml` is included: on Render, choose *New → Blueprint* and pick this repo.

### Node server (full real-time)

Socket.IO needs a **persistent Node.js process**. Standard serverless hosting (Vercel functions, Netlify functions, Lambda) **cannot** hold WebSocket connections, so don't deploy `server.js` there. Use a VPS, Railway, Render, Fly.io, DigitalOcean App Platform or a container platform.

```bash
npm ci
npm run build
NODE_ENV=production node server.js          # or: npm start
```

**With PM2 (VPS):**

```bash
npm i -g pm2
NODE_ENV=production pm2 start server.js --name chatwave
pm2 save && pm2 startup
```

**Railway / Render:** set the build command to `npm ci && npm run build` and the start command to `npm start`. Add the env vars and enable WebSockets (on by default on both).

**Nginx reverse proxy (TLS + WebSocket upgrade):**

```nginx
server {
  listen 443 ssl http2;
  server_name chat.example.com;
  # ssl_certificate ... ; ssl_certificate_key ... ;   (e.g. certbot)

  client_max_body_size 70m;            # >= MAX_VIDEO_MB

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;     # required for WebSockets
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 120s;
  }
}
```

**Checklist**
- Serve over **HTTPS**. Secure cookies are enabled in production, and browsers only allow microphone, camera and notifications on secure origins.
- Set `APP_URL` to the public origin.
- Use strong, distinct `JWT_ACCESS_SECRET` and `ADMIN_JWT_SECRET` values.
- **TURN server for calls.** STUN alone fails for many users behind symmetric NAT or corporate firewalls. Run [coturn](https://github.com/coturn/coturn) or use a managed TURN service (Twilio Network Traversal, Metered, Xirsys), then set `TURN_URLS=turn:turn.example.com:3478?transport=udp,turns:turn.example.com:5349`, `TURN_USERNAME` and `TURN_CREDENTIAL`. Open UDP 3478, TCP 5349, and the relay port range on the TURN host.
- **Horizontal scaling.** Set `REDIS_URL` on every instance (it enables `@socket.io/redis-adapter`) and use sticky sessions at the load balancer. Socket.IO's polling fallback requires them, and the provided client prefers WebSocket. The built-in rate limiter is in-memory per instance, so also rate-limit `/api/auth/*` and `/api/admin/login` at the proxy.
- Back up MongoDB regularly (Atlas does this automatically).

---

## Socket.IO events

Every connection is authenticated from the HTTP-only cookie. Every payload is validated with Zod and rate-limited per user and event. Acknowledgements are `{ ok: true, data } | { ok: false, error, code }`.

| Client → server | Payload |
|---|---|
| `user:online` | — |
| `conversation:join` / `conversation:leave` | `{ conversationId }`, membership checked |
| `group:join` / `group:leave` | `{ conversationId }`, group membership checked |
| `message:send` | `{ conversationId, clientId, type, text, uploadId?, replyTo?, mentions?, waveform?, duration? }` |
| `message:delivered` | `{ messageIds[] }` |
| `message:read` | `{ conversationId }` |
| `message:edit` | `{ messageId, text }` |
| `message:delete` | `{ messageId, scope: "me" \| "everyone" }` |
| `typing:start` / `typing:stop` | `{ conversationId }` |
| `notification:read` | `{ ids: string[] \| "all" }` |
| `call:offer` | `{ conversationId, type, sdp }` → ack `{ callId }` |
| `call:answer` | `{ callId, sdp }` |
| `call:ice-candidate` | `{ callId, candidate }` |
| `call:reject` / `call:end` | `{ callId }` |

| Server → client | |
|---|---|
| `session:ready`, `user:status`, `user:updated`, `user:blocked` | session and presence |
| `message:new`, `message:sent`, `message:delivered`, `message:read`, `message:updated`, `message:deleted` | messaging |
| `typing:update` | `{ conversationId, userId, isTyping }` |
| `conversation:new`, `conversation:upsert`, `conversation:removed`, `conversation:read` | chat list sync across devices |
| `notification:new`, `status:new`, `status:viewed`, `status:deleted` | notifications |
| `call:incoming`, `call:accepted`, `call:rejected`, `call:ended`, `call:ice-candidate` | call signaling |

---

## REST API

All responses use `{ "success": boolean, "message": string, "data"?: any, "code"?: string, "errors"?: object }` with proper HTTP status codes.

- **Auth:** `POST /api/auth/register` (disabled → 403), `login`, `logout`, `refresh`, `request-otp`, `verify-otp`, `forgot-password`, `reset-password`, `change-password`; `GET /api/auth/me`, `GET /api/auth/config`
- **Users:** `GET /api/users?ids=`, `GET /api/users/search?q=`, `GET /api/users/:id`, `PATCH /api/users/profile`, `PATCH /api/users/settings`, `GET /api/users/blocked`, `POST|DELETE /api/users/:id/block`
- **Contacts:** `GET|POST /api/contacts`, `DELETE /api/contacts/:id`
- **Chats:** `GET|POST /api/chats`, `GET|PATCH|DELETE /api/chats/:id`, `GET /api/chats/:id/media?kind=media|docs|audio|pinned`
- **Messages:** `GET /api/messages/:conversationId?before|after|around&limit`, `POST /api/messages`, `PATCH|DELETE /api/messages/:id`, `POST /api/messages/:id/reactions`, `POST /api/messages/:conversationId/read`, `PATCH /api/messages/:id/flags`, `POST /api/messages/forward`, `GET /api/messages/search`, `GET /api/messages/starred`
- **Groups:** `GET|POST /api/groups`, `GET|PATCH /api/groups/:id`, `POST /api/groups/:id/members`, `PATCH|DELETE /api/groups/:id/members/:userId`, `POST /api/groups/:id/leave`
- **Media:** `POST /api/media/upload` (multipart: `file`, `kind`)
- **Status:** `GET|POST /api/status`, `GET|DELETE /api/status/:id`, `POST /api/status/:id/view`
- **Other:** `GET|PATCH /api/notifications`, `GET /api/calls`, `GET /api/calls/ice-servers`, `POST /api/reports`, `GET /api/search?q=`, `GET /api/health`
- **Admin:** `POST /api/admin/login|logout|create|password`, `GET /api/admin/me|dashboard|admins|users|groups|reports|logs`, `POST /api/admin/users` (create user), `POST /api/admin/users/:id/password`, `DELETE /api/admin/admins/:id`, `PATCH /api/admin/admins/:id`, `POST /api/admin/admins/:id/password`, `GET|DELETE /api/admin/users/:id`, `PATCH /api/admin/users/:id/status`, `GET|DELETE /api/admin/groups/:id`, `PATCH /api/admin/reports/:id`

Uploads use the native `Request.formData()` of Next.js route handlers. Multer is Express middleware and doesn't apply to App Router handlers.

---

## Known limitations

- **Not end-to-end encrypted** (see the note at the top).
- **Calls are one-to-one only.** There are no group calls; mesh or SFU group calls would need something like mediasoup or LiveKit. Calls between users on restrictive networks need a TURN server.
- **No SMS provider is bundled.** OTP verification and password reset need Twilio, or another provider you plug in. Without one, signed-in users can still change their password in Settings, and admins can mark phones as verified.
- **Notifications appear only while a ChatWave tab is open.** There's no Web Push or service worker, so closed tabs don't get notifications.
- **Single-node rate limiting and presence counting** are in memory. With multiple instances, use `REDIS_URL` plus proxy-level rate limits; presence still works across nodes via `fetchSockets()`.
- **Global message search** uses MongoDB's `$text` index: word-based, no partial-word matching. In-chat search uses a case-insensitive substring match scoped to one conversation.
- **Throughput has not been load-tested,** so no messages-per-second figure is claimed. Load-test (for example with Artillery's Socket.IO engine) before launch.
- **Deleting a user account** keeps the messages that person already sent to others; they show as from a deleted account, similar to WhatsApp.
