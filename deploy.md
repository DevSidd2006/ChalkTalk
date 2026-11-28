# ChalkTalk — Deployment Plan (Vercel & AWS)

This plan covers deploying ChalkTalk (from [prompt.md](file:///c:/Users/Sid/ChalkTalk/prompt.md) and [research.md](file:///c:/Users/Sid/ChalkTalk/research.md)) with **zero PII storage**, **low latency for Indian students** (Mumbai region), and **API-key security**.

---

## 1. Key Architectural Principle: Keep Physics Client-Side

Because ChalkTalk’s **deterministic physics engine** and **chalkboard canvas** run purely in browser JavaScript/TypeScript, the backend only needs to handle **speech/AI orchestration** (STT, Intent/Socratic NLU, TTS, or ephemeral token minting).

This gives you two clean deployment modes depending on the speech stack you pick:

| Mode | Speech Stack | Backend Requirement | Best Platform Fit |
| :--- | :--- | :--- | :--- |
| **Mode A: Turn-Based Voice API** *(Recommended for Prototype)* | Tap-to-talk audio clip → **Sarvam `Saaras` STT** → **LLM NLU/Socratic** → **Sarvam `Bulbul` TTS** | Stateless HTTPS endpoints (`/api/voice-turn` or `/api/stt`, `/api/nlu`, `/api/tts`) | **Vercel (`bom1`)** or **AWS Amplify/CloudFront + Lambda (`ap-south-1`)** |
| **Mode B: Direct Real-Time WebSocket (Ephemeral Token)** | Browser ↔ **Gemini Live API** directly over WSS | Lightweight `/api/token` route to mint short-lived tokens securely | **Vercel (`bom1`)** or **AWS CloudFront/S3 + Lambda (`ap-south-1`)** |
| **Mode C: Proxied Persistent WebSocket** | Browser ↔ Your own WebSocket server ↔ AI/ASR | Long-lived stateful `wss://` server | **AWS ECS Fargate + ALB (`ap-south-1`)** *(avoid App Runner)* |

> [!IMPORTANT]
> Browser microphone APIs (`navigator.mediaDevices.getUserMedia`) **strictly require HTTPS** in production (only `localhost` is exempt). Both Vercel and CloudFront provide HTTPS out of the box.

---

## 2. Option 1: Vercel Deployment Plan (Fastest Prototype & Demo)

Best if you want **one-command Git deploys**, preview URLs for testing on mobile phones, and minimal ops overhead.

### 2.1 Topology
```mermaid
flowchart LR
    B["Student Browser (India)"] -->|"HTTPS Static SPA"| Edge["Vercel Edge CDN (India PoPs)"]
    B -->|"HTTPS POST /api/* or /api/token"| Fn["Vercel Functions (Mumbai: bom1)"]
    Fn -->|"API Key in Env Vars"| AI["Sarvam AI / Gemini API"]
    B -.->|"Optional Mode B: Direct WSS with Ephemeral Token"| Live["Gemini Live API"]
```

### 2.2 Configuration & Setup
1. **Framework:** Next.js (App Router) or Vite React SPA + Vercel Serverless Functions (`/api/*.ts`).
2. **Pin Functions to Mumbai (`bom1`):**
   * Set `regions: ["bom1"]` in `vercel.json` (or Project Settings → Functions → Region: Mumbai `ap-south-1`) so serverless handshakes and STT/NLU/TTS calls originate in India rather than US-East.
3. **Avoid Long-Lived Server WebSockets on Serverless:**
   * Although Vercel **Fluid Compute** supports WebSockets (billed on Active CPU time, with connections pinned to an instance), serverless instances still recycle and enforce execution limits.
   * For **Mode A**, use standard stateless `POST` / streaming HTTP routes (`maxDuration` 15–30s is plenty for a single 3–5s voice turn).
   * For **Mode B**, expose `/api/session-token` in `bom1` to mint a short-lived ephemeral token and connect the browser directly to the real-time WebSocket provider, with client-side auto-reconnect if a session drops.
4. **Environment Variables (Vercel Project Settings):**
   * `SARVAM_API_KEY` and/or `GEMINI_API_KEY` (server-only, never prefixed with `NEXT_PUBLIC_` or `VITE_`).
   * `ALLOWED_ORIGIN` (restrict API routes to your production/preview domain).
5. **Security & Abuse Controls:**
   * Add per-IP rate limiting (e.g., Upstash Redis or edge middleware sliding window) on `/api/*` so public demos don't burn through API credits.
   * Keep **zero database/blob writes** for audio or transcripts to match [prompt.md](file:///c:/Users/Sid/ChalkTalk/prompt.md#L19).

---

## 3. Option 2: AWS Deployment Plan (`ap-south-1` Mumbai)

Best for **production control, data residency in India, custom container workloads, or strict AWS cost governance**.

### 3.1 Path 2A — Serverless SPA + API (Lowest Cost & Ops for Mode A / Mode B)
Use this if you don't need a custom persistent WebSocket proxy:

* **Frontend Hosting:** **Amazon S3 (private bucket) + Amazon CloudFront (OAC)**—or **AWS Amplify Hosting** in `ap-south-1` for zero-config Git CI/CD.
  * Configure CloudFront cache policies so JS/CSS/canvas assets are cached at Indian edge PoPs (Mumbai, Chennai, Bangalore, Delhi, Hyderabad) for fast loading on weak mobile connections.
  * Add a CloudFront custom error response (`404` / `403` → `/index.html` with `200`) if deploying a client-routed SPA.
* **Backend API:** **Amazon API Gateway (HTTP API)** + **AWS Lambda** (Node.js 20 or Python 3.12) in `ap-south-1`.
  * Handles `/api/voice-turn` (STT → NLU → TTS) or `/api/token` (ephemeral token minting).
  * Scales to zero when idle (virtually ₹0 idle cost).
* **Secrets & Config:** Store `SARVAM_API_KEY` / `GEMINI_API_KEY` in **AWS Secrets Manager** or encrypted **SSM Parameter Store**, fetched via IAM role permissions.

### 3.2 Path 2B — Containerized Persistent WebSocket Backend (Mode C / Full-Duplex Proxy)
Use this **only if** you run your own persistent WebSocket audio proxy (e.g., Node `ws` or Python FastAPI bridging browser audio to STT/LLM/TTS or Amazon Bedrock / Nova Sonic):

```mermaid
flowchart LR
    U["Student Browser (India)"] -->|"HTTPS (Static Assets)"| CF["Amazon CloudFront"]
    CF -->|"OAC"| S3["Amazon S3 (SPA Bucket, ap-south-1)"]
    U -->|"WSS (/ws/*)"| CF
    CF -->|"Forward Upgrade/Connection Headers"| ALB["Application Load Balancer (ap-south-1)"]
    ALB -->|"Sticky Sessions + 300s+ Idle Timeout"| ECS["ECS Fargate Tasks (WebSocket Server)"]
    ECS -->|"IAM Role / Secrets Manager"| AI["Sarvam / Gemini / Bedrock"]
```

* **Why ECS Fargate + ALB (and NOT AWS App Runner):**
  * **AWS App Runner does not support native long-lived WebSockets** and enforces a strict ~120s HTTP request timeout.
  * **ECS Fargate + ALB** supports native `wss://` connections cleanly in `ap-south-1`.
* **Critical ALB & Scaling Settings:**
  1. **Increase ALB Idle Timeout:** Default is `60` seconds—raise it (e.g., `300`–`900` seconds; ALB max is `4,000`s) and send WebSocket `ping/pong` heartbeats every ~25s from the client so silent study pauses don't drop the socket.
  2. **Enable Sticky Sessions** on the ALB Target Group (`lb_cookie`) for stateful WebSocket connections.
  3. **CloudFront `/ws/*` Behavior:** Attach a cache policy with caching disabled (`CachingDisabled`) and an Origin Request Policy forwarding `Sec-WebSocket-Key`, `Sec-WebSocket-Version`, `Sec-WebSocket-Extensions`, `Upgrade`, and `Connection` (or point `ws.chalktalk.in` directly to the ALB with ACM TLS certificate).
  4. **Stateless Session Recovery:** Keep the active simulation state (`parameters`, `baselineRun`, `comparisonRun`, `pendingClarification`) on the client and re-sync on reconnect, so scaling tasks never loses the student's lesson.

---

## 4. Browser, Privacy & Resilience Checklist (Both Platforms)

1. **HTTPS & Permissions Header:**
   Serve `Permissions-Policy: microphone=(self)` and ensure no third-party iframes hijack mic access.
2. **Ephemeral Audio Processing (No Storage):**
   * Process audio buffers in RAM only; **never** write recordings to S3, CloudWatch logs, or Vercel logs.
   * Disable request-body logging on API Gateway / CloudFront / server middleware for `/api/voice-turn` so student speech transcripts aren't persisted in log streams.
3. **Low-Bandwidth & Offline Resilience (India Context):**
   * Bundle the deterministic physics engine, Chalkboard Canvas, and typed-command parser **100% client-side** so the simulation and typed mode continue working even if mobile internet drops mid-lesson.
   * Compress audio uploads (WebM/Opus ~16–24 kbps instead of raw WAV) before POSTing to `/api/voice-turn` to keep mobile data usage tiny and upload latency low.
4. **Budget Guardrails:**
   * Set hard **AWS Budgets / CloudWatch billing alarms** (e.g., \$5 / \$20 / \$50 thresholds) or **Vercel Spend Management** caps + provider API spending limits before sharing a public URL.

---

## 5. Recommended Rollout Sequence

1. **Phase 1 — Prototype & User Testing (Vercel `bom1`):**
   * Build the SPA + `/api/voice-turn` (or `/api/token`) serverless routes.
   * Deploy to Vercel pinned to `bom1`, verify mic permissions and Hinglish latency on real Android Chrome & desktop browsers in India.
2. **Phase 2 — Production Hardening (AWS `ap-south-1` or Vercel Pro):**
   * Move to **AWS S3 + CloudFront + API Gateway/Lambda** (for Mode A/B) or **ECS Fargate + ALB** (if running Mode C persistent WebSockets) using Terraform/CDK.
   * Add WAF / rate limiting, CloudWatch latency alarms, and automated GitHub Actions CI/CD.