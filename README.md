# Multi-Agent Onboarding Case Reviewer

<p align="center">
  <a href="https://multi-agent-onboarding-case-reviewer.onrender.com/"><img src="docs/link-live.png" width="400" alt="Try it live: open the hosted demo"></a>
  <a href="https://youtu.be/Rus0DFaSpzo"><img src="docs/link-video.png" width="400" alt="Watch the film: 94-second demo on YouTube"></a>
</p>
<p align="center"><sub>The live demo sleeps when nobody uses it, so the first visit can take about a minute. It runs the offline mock AI.</sub></p>

Four specialised AI agents review a **synthetic** bank onboarding case. A supervisor coordinates them, deterministic
policy rules check their result, and a person decides, unless the case is a clean approval and automatic processing is on.

**Stack:** React 19, Ant Design 6, Tailwind CSS 4, Node.js, TypeScript (frontend and backend), PostgreSQL, a custom
TypeScript orchestrator, and either an offline mock AI or Claude.

![A case that the agents referred to a person](docs/ui-review.png)

- [Setup](#setup)
- [Architecture](#architecture)
- [Agent responsibilities](#agent-responsibilities)
- [Workflow and orchestration](#workflow-and-orchestration)
- [Autonomy modes](#autonomy-modes)
- [Edge cases handled](#edge-cases-handled)
- [Assumptions](#assumptions)
- [Completed functionality](#completed-functionality)
- [Known limitations](#known-limitations)
- [Security considerations](#security-considerations)
- [How this would be productionised](#how-this-would-be-productionised)
- [Increasing autonomy safely](#increasing-autonomy-safely)
- [AI tools used and personal decisions](#ai-tools-used-and-personal-decisions)

## Setup

You need Node.js 22.12 or newer and PostgreSQL 14 or newer.

```bash
npm install
cp .env.example .env      # then set your PostgreSQL user and password in DATABASE_URL
npm run db:setup          # creates the database, applies the schema, adds 8 sample cases
npm run dev               # web on http://localhost:5173, API on http://localhost:4000
```

No PostgreSQL? `docker compose up -d` starts one that matches `.env.example`.

| Command | Purpose |
|---|---|
| `npm test` | Runs all tests. Needs no database: they use PostgreSQL compiled to WebAssembly (PGlite). |
| `npm run typecheck` | Checks types in all three packages |
| `npm run build && npm start` | Serves the built UI and the API from one process on port 4000 |

**Using Claude instead of the mock:** set `ANTHROPIC_API_KEY` in `.env` and restart. The model defaults to
`claude-opus-5-6`, which requires 30-day data retention on the Anthropic side. Set `ANTHROPIC_MODEL` to change it.

### Sample cases

The files are in [`data/samples`](data/samples). Each one can also be uploaded through **New case → Fill from a JSON file**.

| Sample | Shows | Mock recommendation |
|---|---|---|
| 01 Amelia Hartwell | Clean case | Approve |
| 02 Tobias Fennimore | Missing documents | Refer |
| 03 Priya Oakenshaw | Name and date of birth conflict | Refer |
| 04 Viktor Examplov | Confirmed sanctions match | Reject, always confirmed by a person |
| 05 Grace Willowby | Name change settled by agents questioning each other | Approve |
| 06 Marcus Pellingham | Politically exposed company owner | Refer |
| 07 Jasper Quillfeather | Prompt injection in the applicant notes | Refer |
| 08 Nadia Brackenridge | Expired passport, old proof of address | Refer |

To see failure handling, tick **Simulate an agent failure** before running a review.

## Architecture

```mermaid
flowchart TB
  subgraph web["web: React"]
    UI["Case list, editor, upload<br/>Outcome, findings, trace<br/>Decision form"]
  end

  subgraph server["server: Node.js"]
    API["HTTP API<br/>validates every request"]
    SUP["Supervisor<br/>state machine, hand-offs, limits"]
    subgraph agents["Agents"]
      DOC["Document<br/>Completeness"]
      IDN["Identity<br/>Consistency"]
      RISK["Risk<br/>Indicator"]
      REC["Recommendation"]
    end
    RUN["Agent runner<br/>timeout, contract check, retry"]
    POL["Policy guard<br/>deterministic rules"]
    GATE["Autonomy gate"]
    ACT["Action executor<br/>simulated"]
  end

  AI["AI provider<br/>mock or Claude"]
  DB[("PostgreSQL<br/>cases, runs, executions, findings,<br/>recommendations, decisions, actions, trace")]
  HUMAN(["Human reviewer"])

  UI -->|"JSON over HTTP"| API
  API --> SUP
  SUP --> agents
  agents --> RUN
  RUN --> AI
  SUP --> POL --> GATE
  GATE -->|"clean approval"| ACT
  GATE -->|"exception"| HUMAN
  HUMAN -->|"decision"| ACT
  SUP -->|"state and audit trail"| DB
  ACT --> DB
```

There is also an [image of this diagram](docs/architecture.png).

| Path | Contents |
|---|---|
| `shared/src` | Zod schemas and types used by both sides: the case, agent contracts, workflow and API shapes |
| `server/src/agents` | The agent contract, the four agents, their tools and the runner |
| `server/src/providers` | Mock, Claude and fault-injection providers behind one interface |
| `server/src/workflow` | Supervisor, state machine, policy guard and autonomy gate, action mapping |
| `server/src/db`, `server/db/migrations` | Repository, seed script and SQL schema |
| `web/src/components` | Reusable UI parts: sheets, tags, form fields and the passport graphics |
| `web/src/features`, `web/src/layout` | The home, case and editor pages, and the frame around them |
| `web/src/hooks`, `web/src/lib` | Data loading and polling, routes, labels and formats |

The UI uses the server only through the HTTP API. It is styled as a travel document: a case opens like a passport page,
and only a real decision gets a stamp. Ant Design supplies the controls, themed in `web/src/theme.ts`. Tailwind handles
layout, with its colours in `web/src/index.css`.

## Agent responsibilities

| Agent | Goal | Receives | Produces |
|---|---|---|---|
| **Document Completeness** | Is everything needed on file? | Document types, statuses and dates; which fields are filled in, never their values | Missing documents and fields, findings |
| **Identity Consistency** | Do all sources describe the same, eligible person? | Declared identity and address; names and addresses on documents; an optional question | Overall match, findings |
| **Risk Indicator** | How high is the financial-crime risk? | Risk indicators, countries, income, applicant notes, and the typed results of the first two agents | Score, level, findings |
| **Recommendation** | What should the bank do, and why? | The three typed reports. It never sees the raw case. | Approve, reject or refer, with cited reasons, or a question for the Identity agent |

### What makes these agents rather than functions

Each one implements the same [`Agent<Input, Output>`](server/src/agents/types.ts) contract:

1. `investigate`: private, deterministic tools establish facts, such as name comparison or document rules.
2. `instructions`: the model judges and explains those facts in pursuit of the agent's goal.
3. `outputSchema`: a Zod schema enforces the structure of the answer.
4. `review`: a semantic check asks whether the agent did its job. It may not drop a fact, lower a severity, reduce a
risk score or cite a finding that does not exist. Problems are sent back to the model on the next attempt.

They also collaborate: the Risk agent uses the earlier agents' results, and the Recommendation agent can question the
Identity agent before it settles.

## Workflow and orchestration

```mermaid
stateDiagram-v2
  [*] --> intake
  intake --> specialist_review
  specialist_review --> risk_assessment: completeness and identity ran in parallel
  risk_assessment --> recommendation
  recommendation --> clarification: one question allowed
  clarification --> risk_assessment: new identity report
  clarification --> recommendation: no new report
  recommendation --> policy_check
  policy_check --> autonomy_gate
  autonomy_gate --> completed: clean approval in exception mode
  autonomy_gate --> awaiting_human: everything else
  awaiting_human --> completed: human decision
  completed --> [*]
  failed --> [*]
```

Any stage before `awaiting_human` can also move to `failed` on an internal error.

- **State.** Every stage change is checked against a transition table and stored with a compare-and-set update.
Executions, findings and trace events are stored as they happen.
- **Hand-offs.** The supervisor builds each agent's typed input and records the hand-off. Agents never call each other.
- **Agent failure.** Timeouts, provider errors and unacceptable output are retried with exponential backoff. If an agent
still fails, the review continues without its report and the case goes to a person. If only the second look after a
question fails, the agent's first report stands. If the Recommendation agent fails,
the supervisor itself issues a referral.
- **Termination.** A run always ends as completed, awaiting a person, failed or superseded. The limits are 3 attempts per
agent, 60 seconds per attempt, 1 clarification, 16 agent executions and 4 minutes per run. All but the clarification
limit are set in `.env`.
- **Recommendation, decision and action are separate.** They have separate tables. The database refuses an action without
a decision, a second decision on a run, and an automatic decision that is not an approval.
- **Policy guard.** Deterministic rules check the AI's proposal. They can only change it to "refer".

## Autonomy modes

| Mode | Clean approval | Anything else |
|---|---|---|
| **Human approval required** | A person decides | A person decides |
| **Human review only on exception** | Finalised automatically | A person decides |

A clean approval means: the outcome is approve, every agent reported, no policy rule intervened, no finding is medium or
above, and confidence is at least 0.85. **Rejections are never automatic**, because an adverse decision about a customer
needs a person.

## Edge cases handled

| Area | Cases |
|---|---|
| Input | Malformed or oversized JSON, unknown fields, impossible dates, real data (`synthetic` must be `true`), incomplete but valid cases |
| Documents | Illegible, unverified, expired, expiring or duplicate documents; old or undated proof of address |
| Identity | Accents, word order, missing middle names, near-miss spellings, previous names, non-Latin scripts, under-age applicants, birthdays on 29 February |
| AI output | Errors, hangs, refusals, truncated or invalid output, dropped facts, lowered severities, invented citations |
| Manipulation | Prompt injection in the notes; a hijacked model that tries to approve a sanctioned applicant |
| Concurrency | Two reviews started at once, two reviewers deciding at once, data edited while a recommendation is pending |
| Operations | Server crash during a review, database errors, graceful shutdown, lost connection in the browser |

## Assumptions

- All data is synthetic. The country lists, scores and thresholds are illustrative, not regulatory advice.
- Document contents arrive already extracted. The app does not read images or PDFs.
- Screening results, such as sanctions, come from an upstream system and are part of the case.
- Proof of address must be at most 90 days old **when the case was submitted**.
- Nationality is not used as a risk factor. Residence, incorporation and transaction countries are.
- Even a person cannot approve a confirmed sanctions match in this app.

## Completed functionality

- Create, upload, select, search and edit cases
- Four agents, a supervisor, typed hand-offs and a clarification loop
- Explained recommendations with citations, policy overrides and reasons for human review
- Execution trace, agent findings, typed inputs and outputs, and final outcome in the UI
- Retries, degraded operation, crash recovery and simulated failures
- Both autonomy modes, human decisions with comments, and simulated actions
- Metrics that compare human decisions with AI recommendations
- 72 automated tests of agents, workflow, failure handling, policy and API

## Known limitations

- There is no login. The reviewer types a name, so the audit trail does not prove who decided.
- The Claude provider was only tested up to authentication (a rejected key). No review has been run with a live model, so
its judgement and cost have not been measured.
- Reviews run inside the API process. Run only one server instance, because a starting server marks all running reviews
as failed.
- The UI polls for progress, and the case list shows at most 500 cases.
- Automated tests cover the server. The UI was checked in a browser but has no automated tests in this repository.

## Security considerations

- **Least data per agent.** Each agent gets only what its task needs. For example, the completeness agent sees no names.
- **Untrusted text.** Applicant notes go only to the Risk agent, marked as data. No agent has a tool that acts, and the
policy guard and autonomy gate are plain code, so a manipulated model cannot open an account.
- **Input and output.** Every request and every AI answer is validated. SQL is parameterised. Errors shown to users
contain no internal details.
- **Audit.** Database triggers block updates and deletes of trace events, decisions and agent executions.
- **Exposure.** The server listens on localhost unless `HOST` is changed, as it is for the live demo. That demo is public and
has no login, so it uses only invented data and the mock AI. The server sends a Content-Security-Policy. Secrets stay in `.env`, which
Git ignores.
- **Third parties.** With Claude enabled, case data leaves your machine. This is acceptable here only because it is
synthetic.

## How this would be productionised

1. **Identity and access:** single sign-on, reviewer roles, and a second approver for high-risk cases.
2. **Durable execution:** move runs to a queue with workers and leases, or a workflow engine, so they resume after a crash
and scale beyond one instance.
3. **Real actions:** write actions to an outbox in the decision transaction, with idempotency keys and retries.
4. **Data protection:** encryption, retention rules, redacted agent inputs in storage, restricted database roles, and a
data-processing agreement with the AI provider.
5. **Model governance:** version prompts, models and policies on every run, and run an evaluation set before each change.
6. **Operations:** tracing, cost and latency dashboards, alerts on referral and failure rates, rate limits and CI/CD.

## Increasing autonomy safely

Autonomy should grow only when evidence supports it. The home page already shows the first measures: how often people
agree with the AI, and how many clean approvals a person refused.

| Level | What is automatic | Evidence needed to move up |
|---|---|---|
| 1. Human approval | Nothing | Enough decisions, high agreement, and no clean approval that a person refused |
| 2. Exceptions only | Clean approvals | Regular sample checks of automatic approvals find no serious errors |
| 3. Wider approvals | Some low-risk case types with minor findings | Results per case type, tested in shadow mode first |
| 4. Automatic follow-up | Requests for missing documents, which are reversible | Low complaint and error rates |

Rejections stay with a person at every level. Each step also needs a kill switch that returns to level 1, a cap on
automatic decisions per day, and automatic fallback when agreement drops. Because the gate is
[one small function](server/src/workflow/policy.ts), a wider policy does not require changes to the agents.

## AI tools used and personal decisions

**Tool used:** Claude Code (Claude Opus 5.6) wrote the code, tests and documentation. Commits carry a co-author line.

**Decided by me**, from options with trade-offs:

- PostgreSQL rather than SQLite
- A custom TypeScript orchestrator rather than a framework such as LangGraph
- An offline mock plus Claude behind one interface
- Only clean approvals may be automatic; rejections and referrals always go to a person
- Ant Design and Tailwind CSS for the UI, built from reusable components

**Proposed by Claude Code:** the split into four agents, the clarification loop, the policy guard, the database schema and
the UI design.
