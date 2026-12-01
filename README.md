# Superwork — AI GitHub Codebase & Meeting Intelligence SaaS

Superwork is a full-stack AI developer workspace built with **Next.js**, **TypeScript**, **tRPC**, **Prisma**, and **PostgreSQL (`pgvector`)**. It enables engineering teams to index GitHub repositories for semantic codebase Q&A, automatically summarize Git commits, transcribe & extract timestamped issues from engineering meetings, and manage usage with a Stripe credit-based billing system.

---

## Key Features

- **Codebase RAG Q&A (Streaming):** Indexes repository source files into 768-dimensional vector embeddings and streams grounded answers with cited source files and code snippets.
- **Automated Git Commit Intelligence:** Polls GitHub commits via Octokit, fetches raw `.diff` patches, and generates concise AI commit summaries.
- **Meeting Transcription & Issue Extraction:** Uploads meeting audio directly to Supabase Storage via signed URLs with live progress tracking, then transcribes and extracts timestamped chapters/issues using AssemblyAI.
- **Team Workspaces & Invite Links:** Multi-user project collaboration via shareable `/join/[projectId]` invite links and soft-delete project archiving.
- **Usage-Based Credit Billing:** Pre-calculates repository file count before indexing and enforces credit gating, backed by Stripe Checkout and signature-verified webhooks.

---

## System Design & Architecture

```mermaid
flowchart TB
    Client["Next.js Client (React, Tailwind, Radix UI)"]

    subgraph AppServer["Next.js App Router Backend"]
        Middleware["Clerk Auth Middleware"]
        TRPC["tRPC v11 API (/api/trpc/[trpc])"]
        ActionRAG["Server Action: askQuestion"]
        ActionStripe["Server Action: createCheckOutSession"]
        MeetingAPI["POST /api/process-meeting"]
        StripeWebhook["POST /api/webhook/stripe"]
    end

    subgraph DataLayer["Persistence & Vector Store"]
        PG[("PostgreSQL + pgvector (Prisma ORM)")]
        Supa[("Supabase Storage (Signed URLs)")]
    end

    subgraph ExternalAI["External Services & AI"]
        GitHub["GitHub REST API (Octokit / LangChain)"]
        Gemini["Google Gemini (gemini-2.5-flash & text-embedding-004)"]
        Assembly["AssemblyAI (Auto Chapters)"]
        Stripe["Stripe Checkout & Webhooks"]
    end

    Client --> Middleware
    Middleware --> TRPC
    Middleware --> ActionRAG
    Middleware --> ActionStripe
    Middleware --> MeetingAPI

    TRPC --> GitHub
    TRPC --> Gemini
    TRPC --> PG

    ActionRAG --> Gemini
    ActionRAG --> PG

    Client -- "Direct XHR PUT (Signed URL)" --> Supa
    MeetingAPI --> Assembly
    MeetingAPI --> PG

    ActionStripe --> Stripe
    Stripe -- "checkout.session.completed" --> StripeWebhook
    StripeWebhook --> PG
```

### Core Data Flows

1. **Repository Indexing & RAG Q&A Flow**
   - `checkCredits` traverses the GitHub repo tree via Octokit to count files and verify the user has sufficient credits (`1 file = 1 credit`, `150` free credits on signup).
   - `indexGithubRepo` loads repository files via LangChain's `GithubRepoLoader` (ignoring lockfiles), generates a concise file summary with `gemini-2.5-flash`, embeds the summary using `text-embedding-004` (`768` dimensions), and stores the vector in `SourceCodeEmbedding` via raw SQL (`::vector`).
   - `askQuestion` embeds the user's query, runs a cosine similarity search (`1 - (summaryEmbedding <=> queryVector) > 0.5`, top 10 files) in PostgreSQL, and streams the answer token-by-token using the **Vercel AI SDK** (`streamText` + `createStreamableValue`).

2. **Meeting Upload & Transcription Flow**
   - The client requests a signed upload URL from **Supabase Storage** and streams the audio file directly from browser to bucket via `XMLHttpRequest` with live upload progress (`onprogress`), avoiding Next.js server payload limits.
   - `POST /api/process-meeting` (configured with `maxDuration = 300`) sends the public audio URL to **AssemblyAI** with `auto_chapters: true`, stores timestamped `Issue` records (`start`, `end`, `gist`, `headline`, `summary`), and transitions the `Meeting` status from `PROCESSING` to `COMPLETED`.

3. **Stripe Credit Billing Flow**
   - `createCheckOutSession` creates a Stripe Checkout Session (`$0.02 / credit`) with `client_reference_id` and `metadata.credits`.
   - `POST /api/webhook/stripe` (publicly routed in Clerk middleware) verifies `stripe-signature` using `STRIPE_PAYMENT_WEBHOOK_SECRET`, handles `checkout.session.completed`, logs a `StripeTransaction`, and atomically increments `User.credits`.

---

## Engineering Decisions & Design Thoughts

- **Unified PostgreSQL + `pgvector` over a Separate Vector DB:** Storing relational metadata (`Project`, `Commit`, `Question`) alongside `vector(768)` embeddings in PostgreSQL eliminates cross-service sync issues, keeps queries transactional, and enables single-query filtering by `projectId` + cosine similarity.
- **Direct-to-Storage Signed URLs for Audio:** Offloading large meeting audio uploads directly to Supabase Storage via signed URLs prevents serverless function timeouts and memory bottlenecks on Next.js API routes.
- **Token Streaming via Server Actions (`ai/rsc`):** Using the Vercel AI SDK's `streamText` + `createStreamableValue` / `readStreamableValue` delivers low-latency perceived response times for long codebase explanations while returning structured `filesReferences` alongside the stream.
- **Pre-Flight Credit Gating:** Counting repository files recursively via Octokit before cloning/embedding prevents runaway LLM API costs on large repositories.
- **Webhook Signature Verification & Idempotent Auth Sync:** Payment fulfillment happens exclusively inside the signature-verified Stripe webhook (`checkout.session.completed`) rather than client redirects, and `/sync-user` / `/join/[projectId]` safely upsert Clerk users into PostgreSQL.
- **End-to-End Type Safety:** Combining **tRPC v11**, **Zod**, **SuperJSON**, and **Prisma** ensures compile-time type safety from database queries to React Query hooks.

---

## API & Endpoint Reference

### HTTP API Routes

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/trpc/[trpc]` | Clerk (`protectedProcedure`) | tRPC fetch handler exposing all `appRouter` procedures |
| `POST` | `/api/process-meeting` | Clerk (`auth()`) | Transcribes audio via AssemblyAI (`auto_chapters`), saves `Issue` records, marks `Meeting` as `COMPLETED` |
| `POST` | `/api/webhook/stripe` | Stripe Signature | Verifies `stripe-signature`, handles `checkout.session.completed`, records `StripeTransaction`, and increments user credits |

### Next.js Server Actions

| Action | Location | Auth | Description |
| :--- | :--- | :--- | :--- |
| `askQuestion(question, projectId)` | `src/app/(protected)/dashboard/action.ts` | Protected Route | Embeds query (`text-embedding-004`), runs `pgvector` similarity search, and streams `gemini-2.5-flash` response + file citations |
| `createCheckOutSession(credits)` | `src/lib/razerpay.ts` | Clerk (`auth()`) | Creates a Stripe Checkout Session and redirects the user to Stripe |

### tRPC `project` Router (`src/server/api/routers/project.ts`)

| Procedure | Type | Input | Description |
| :--- | :--- | :--- | :--- |
| `project.createProject` | Mutation | `{ name, githubUrl, githubToken? }` | Validates credits, creates project, indexes repo embeddings, polls commits, decrements credits |
| `project.getProjects` | Query | — | Returns all active (`deletedAt: null`) projects for the authenticated user |
| `project.archiveProject` | Mutation | `{ projectId }` | Soft-deletes a project by setting `deletedAt` |
| `project.checkCredits` | Mutation | `{ githubUrl, githubToken? }` | Counts repository files via Octokit and returns `{ fileCount, userCredits }` |
| `project.getMyCredits` | Query | — | Returns the authenticated user's current credit balance |
| `project.getCommits` | Query | `{ projectId }` | Polls new GitHub commits in the background and returns stored AI-summarized commits |
| `project.saveAnswer` | Mutation | `{ projectId, question, answer, filesReferences }` | Persists a Q&A response and cited files to the project history |
| `project.getQuestions` | Query | `{ projectId }` | Fetches saved Q&A items ordered by newest first |
| `project.uploadMeeting` | Mutation | `{ projectId, meetingUrl, name }` | Creates a `Meeting` record in `PROCESSING` status |
| `project.getMeetings` | Query | `{ projectId }` | Lists all meetings for a project along with extracted `Issue` chapters |
| `project.getMeetingById` | Query | `{ metingId }` | Fetches a single meeting and its extracted `Issue` chapters |
| `project.deleteMeetings` | Mutation | `{ metingId }` | Deletes a meeting record |
| `project.getTeamMembers` | Query | `{ projectId }` | Lists all users collaborating on the project via `UserToProject` |

### App Routes (User Sync & Collaboration)

- `/sync-user` — Syncs authenticated Clerk user details into PostgreSQL (`db.user.upsert`) with `150` default credits and redirects to `/dashboard`.
- `/join/[projectId]` — Adds an authenticated user to a project's `UserToProject` join table and redirects to `/dashboard`.

---

## Tech Stack

- **Framework:** Next.js 15 (App Router, Server Actions), React 19, TypeScript
- **API & Validation:** tRPC v11, Zod, SuperJSON, TanStack React Query
- **Database & ORM:** PostgreSQL, `pgvector`, Prisma ORM
- **AI & Embeddings:** Google Gemini (`gemini-2.5-flash`, `text-embedding-004`), LangChain, Vercel AI SDK (`ai`, `ai/rsc`, `@ai-sdk/google`)
- **Integrations:** Octokit (GitHub API), AssemblyAI (Speech-to-Text), Supabase Storage, Stripe, Clerk
- **UI:** Tailwind CSS, Radix UI, Lucide Icons, MDEditor, Sonner

---

## Local Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables (`.env`)**
   ```env
   DATABASE_URL="postgresql://..."
   NEXT_PUBLIC_APP_URL="http://localhost:3000"

   # Clerk Auth
   NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=""
   CLERK_SECRET_KEY=""

   # AI & GitHub
   GEMINI_API=""
   GITHUB_TOKEN=""
   ASSEMBLY_API_KEY=""

   # Supabase Storage
   NEXT_PUBLIC_SUPABASE_URL=""
   NEXT_PUBLIC_SUPABASE_ANON_KEY=""

   # Stripe Billing
   STRIPE_PAYMENT_SECRET_KEY=""
   STRIPE_PAYMENT_WEBHOOK_SECRET=""
   ```

3. **Push Prisma schema & enable `pgvector`**
   ```bash
   npx prisma db push
   ```

4. **Run the development server**
   ```bash
   npm run dev
   ```
