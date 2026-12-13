# OctoFit Tracker architecture

OctoFit Tracker is a three-tier application for a school fitness program. The starter code includes API contracts and intentionally incomplete implementation points so you can use GitHub Copilot agent mode in a test-driven loop.

![Three-tier OctoFit architecture](../.github/images/octofit-architecture.svg)

## Tier boundaries

- **Presentation tier**: React 19, Vite, React Router, Bootstrap, and a shared API client in `octofit-tracker/frontend/src`.
- **Logic tier**: Express and TypeScript routes/services in `octofit-tracker/backend/src` expose `/api/*` behavior on port `8000`.
- **Data tier**: Mongoose models and seed data in `octofit-tracker/backend/src/models` and `src/scripts/seed.ts` persist to MongoDB on port `27017`.

## Ports and environment rules

- MongoDB: `27017`
- Express API: `8000`
- Vite frontend: `5173`
- The browser calls relative `/api` paths. Vite proxies them to `http://localhost:8000`, so the unauthenticated API port stays private in Codespaces. `VITE_API_BASE_URL` can override the base URL.

## API contract

| Capability | Method and path | Expected behavior |
| --- | --- | --- |
| Activity tracking | `GET /api/activities`, `POST /api/activities` | List and create valid activity records. POST accepts `userId`, `teamId`, `type`, and `minutes`; `userId` and `teamId` must be well-formed IDs for an existing user and team; otherwise respond with a deliberate 4xx (never a 500 from a cast error). A created activity stores the submitted `user`, `team`, `type`, and `minutes` plus computed `points` and `occurredAt`. |
| Teams | `GET /api/teams`, `POST /api/teams` | List and create teams with members. Created and listed teams keep the submitted `name` and `mascot`. Reject a team without a name with `400`. |
| Leaderboard | `GET /api/leaderboard` | Return teams ordered by the sum of their activity points, highest first. Each entry has `teamName`, `totalPoints`, and a 1-based `rank`. |
| Workout suggestions | `GET /api/workouts/suggestions/:userEmail` | Recommend workouts from recent activity patterns for the matching seeded user's email address. The first suggestion's `focus` matches that user's goal or recent activity, with a `reason` explaining why. An email with no matching user returns a deliberate 4xx (for example, `404`). |

## Implementation decisions

- Presentation tier decision: Each React route reads its matching API resource through the shared JSON client and a shared loading hook. Pages expose accessible loading, error, empty, and success states.
- Logic tier decision: Keep validation and behavior in explicit service functions. Return `400` for malformed input and `404` for missing referenced users, teams, or suggestion users; allow unexpected infrastructure errors to reach the existing `500` handler.
- Data tier decision: Require the contract fields in Mongoose schemas, trim user-facing strings, normalize user email, default team members to an empty array, and require explicit activity timestamps. Keep the existing idempotent, non-destructive seed strategy.
- Activity tracking approach: Validate user/team IDs and existence before creation. Award one point per submitted activity minute and set `occurredAt` at creation.
- Team management approach: Require a non-empty name and mascot; accept omitted members as an empty list, validate and de-duplicate supplied user IDs, and preserve the submitted name and mascot.
- Leaderboard approach: Aggregate activity points by team, include teams with no activity at zero points, sort highest-first with team name as a stable tie-breaker, and assign 1-based ranks.
- Workout suggestions approach: Find users by normalized email, prefer workouts matching their goal and then their latest activity pattern, and include a reason with each suggestion. Return `404` for an unknown email.

## Test plan

Record the commands you run and what each failure means.

- Data-tier command: `npm run test:data --prefix octofit-tracker/backend` — passed, 5/5. Failures indicate missing schema constraints/defaults or incorrect/non-idempotent seed behavior.
- API command: `npm run test:api --prefix octofit-tracker/backend` — passed, 4/4. Failures indicate incorrect request validation/statuses, activity persistence, leaderboard totals/ranks, or user-specific suggestions.
- Frontend command: `npm test --prefix octofit-tracker/frontend` — passed, 15/15. Failures indicate missing API-rendered content or inaccessible loading, empty, or error states.
- Backend build command: `npm run build --prefix octofit-tracker/backend` — passed. Failures indicate backend TypeScript errors.
- Frontend build command: `npm run build --prefix octofit-tracker/frontend` — passed. Failures indicate frontend TypeScript or production-bundle errors.
