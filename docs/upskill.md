# Kanban Board Upskill Lab

This guide uses the Trello-lite app to teach nested state, fractional ordering, invite tokens, membership boundaries, audit logs, and full-stack interview reasoning.

## Fast Track

**Inferred commands:** from [server/package.json](../server/package.json) and [client/package.json](../client/package.json).

| Goal | Command | Status |
| --- | --- | --- |
| Install | `npm install` from repo root | Inferred, not run |
| Run API | `npm run dev -w @learning/kanban-board-server` | Inferred, not run |
| Run UI | `npm run dev -w @learning/kanban-board-client` | Inferred, not run |
| Typecheck | `npm run typecheck -w @learning/kanban-board-server` | Inferred, not run |
| Seed | `npm run seed -w @learning/kanban-board-server` | Inferred, not run |

First files to open:

1. [schema.prisma](../server/prisma/schema.prisma#L10-L116) - board/list/card/member/invite model.
2. [rank.ts](../server/src/boards/rank.ts#L1-L34) - lexicographic rank generation.
3. [boards/service.ts](../server/src/boards/service.ts#L7-L132) - membership checks, card moves, audit logs.
4. [invitations/service.ts](../server/src/invitations/service.ts#L7-L53) - token lifecycle.
5. [App.tsx](../client/src/App.tsx#L23-L70) - nested UI state and drag/drop mock.

Fast win: add a visible "no cards" empty state per list in [App.tsx](../client/src/App.tsx#L51-L66). Teach-back: explain why UI drag/drop is not enough without persisted ranks in [rank.ts](../server/src/boards/rank.ts#L10-L30).

## System Map

```text
React board state
  -> drag/drop intent
    -> card move route
      -> board membership guard
        -> rankBetween()
          -> card update + activity log transaction
```

| Layer | Owns | Anchors | Senior boundary check |
| --- | --- | --- | --- |
| UI | Local nested lists/cards and drag intent | [App.tsx](../client/src/App.tsx#L23-L43) | UI should not invent authorization |
| Domain utility | Rank math | [rank.ts](../server/src/boards/rank.ts#L10-L34) | Pure function, easy to unit test |
| Board service | Membership, moves, metadata, audit | [boards/service.ts](../server/src/boards/service.ts#L7-L132) | Mutations should write activity consistently |
| Invite service | Secure token creation and acceptance | [invitations/service.ts](../server/src/invitations/service.ts#L7-L53) | Token must be hashed at rest |
| Persistence | Board hierarchy and indexes | [schema.prisma](../server/prisma/schema.prisma#L31-L116) | Indexes must match ordering queries |

## Domain Glossary

| Term | Meaning | Where |
| --- | --- | --- |
| Board | Workspace containing lists, members, invitations | [schema.prisma](../server/prisma/schema.prisma#L31-L39) |
| List | Ordered column within a board | [schema.prisma](../server/prisma/schema.prisma#L52-L62) |
| Card | Ordered task with labels, assignees, due date | [schema.prisma](../server/prisma/schema.prisma#L64-L79) |
| Rank | Sort key used for reorder persistence | [rank.ts](../server/src/boards/rank.ts#L1-L34) |
| ActivityLog | Card audit trail | [schema.prisma](../server/prisma/schema.prisma#L91-L102) |
| BoardInvitation | One-time invite with hashed token | [schema.prisma](../server/prisma/schema.prisma#L104-L116) |

## Key Flows

### Flow: Load Board

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Membership | Service | [boards/service.ts](../server/src/boards/service.ts#L7-L10) | Confirms actor belongs to board | IDOR if missing |
| Query | Service | [boards/service.ts](../server/src/boards/service.ts#L25-L43) | Includes members, lists, cards, assignees | Large boards can overfetch |
| Ordering | DB | [schema.prisma](../server/prisma/schema.prisma#L61-L78) | Uses rank indexes | Rank compaction may be needed later |

Drill: draw the nested JSON shape returned by [getBoard](../server/src/boards/service.ts#L25-L43).

### Flow: Move Card

| Step | Owner | File | What happens | Data shape | Risk |
| --- | --- | --- | --- | --- | --- |
| 1 | Service | [boards/service.ts](../server/src/boards/service.ts#L66-L68) | Checks board membership | `SessionUser`, `boardId` | IDOR |
| 2 | Transaction | [boards/service.ts](../server/src/boards/service.ts#L69-L99) | Loads moved, before, after cards | Card rows | Concurrent moves |
| 3 | Rank | [rank.ts](../server/src/boards/rank.ts#L10-L30) | Calculates rank between neighbors | string | Dense ranks |
| 4 | Audit | [boards/service.ts](../server/src/boards/service.ts#L88-L96) | Writes `card.moved` activity | JSON metadata | Missing audit if write splits |

What juniors miss: `beforeCardId` and `afterCardId` are both target-list-relative; this is guarded at [boards/service.ts](../server/src/boards/service.ts#L76-L78).

### Flow: Invite User

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Owner check | Service | [invitations/service.ts](../server/src/invitations/service.ts#L11-L13) | Only owners invite | Role escalation |
| Token | Service | [invitations/service.ts](../server/src/invitations/service.ts#L15-L23) | Generates token, stores hash, expiry | Token leakage |
| Accept | Service | [invitations/service.ts](../server/src/invitations/service.ts#L35-L53) | Checks token, status, expiry, email, upserts member | Replay if status not updated |

## Stack Mastery

**Lexicographic ordering:** [rankBetween](../server/src/boards/rank.ts#L10-L30) creates a sortable key between two existing keys. In interviews, explain that this avoids renumbering every card after a drag. Senior add-on: discuss rank growth and background compaction.

**Nested React state:** [App.tsx](../client/src/App.tsx#L30-L40) updates nested list/card arrays immutably. Pitfall: mutating `list.cards.push(card)` can break React rendering assumptions.

**Token security:** [invitations/service.ts](../server/src/invitations/service.ts#L7-L23) hashes tokens at rest. Interview answer: raw token is only shown once in the invite URL; database stores the verifier hash.

## Pattern Cards

### Pattern: Membership Guard

**Problem:** Prevent cross-board access.
**Real example:** [boards/service.ts](../server/src/boards/service.ts#L7-L10).
**Second example:** Owner-only invite check at [invitations/service.ts](../server/src/invitations/service.ts#L11-L13).
**Failure modes:** checking auth but not board membership.
**Drill:** Find every exported service and confirm it calls a board/member guard.

### Pattern: Rank Between Neighbors

**Problem:** Persist drag/drop order cheaply.
**Real example:** [rank.ts](../server/src/boards/rank.ts#L10-L30).
**Second example:** used in create at [boards/service.ts](../server/src/boards/service.ts#L48-L59) and move at [boards/service.ts](../server/src/boards/service.ts#L80-L85).
**Failure modes:** rank exhaustion, invalid neighbor order, stale client positions.
**Drill:** Calculate a rank between `U` and `j` by hand.

### Pattern: Activity Log Coupled To Mutation

**Problem:** Preserve card history.
**Real example:** [boards/service.ts](../server/src/boards/service.ts#L88-L96).
**Second example:** card update log at [boards/service.ts](../server/src/boards/service.ts#L120-L128).
**Failure modes:** logging only from the client, missing actor metadata.

## Code Reading Gym

Annotation drills:

1. [rank.ts](../server/src/boards/rank.ts#L10-L30): annotate loop invariant and termination condition.
2. [boards/service.ts](../server/src/boards/service.ts#L69-L99): annotate transaction inputs, rank output, audit side effect.
3. [invitations/service.ts](../server/src/invitations/service.ts#L35-L53): annotate replay prevention.
4. [App.tsx](../client/src/App.tsx#L27-L43): annotate optimistic UI assumptions.

Fake-code contrast:

```ts
// Illustrative fake code: not from this repo.
await prisma.card.update({ where: { id: cardId }, data: { listId: toListId, position: 3 } });
```

Better shape: use [rankBetween](../server/src/boards/rank.ts#L10-L30), validate neighbor cards at [boards/service.ts](../server/src/boards/service.ts#L76-L78), and write activity in the same transaction at [boards/service.ts](../server/src/boards/service.ts#L88-L96).

Review kata: a PR stores raw invite tokens. Blocking finding: secrets at rest. Point to [hashToken](../server/src/invitations/service.ts#L7-L9).

## Quality Engineering

Testing recipes:

- Unit test `rankBetween(null, null)` and invalid `before >= after` at [rank.ts](../server/src/boards/rank.ts#L10-L13).
- Service test move across lists and verify activity log at [boards/service.ts](../server/src/boards/service.ts#L69-L99).
- Permission test non-member cannot load board at [boards/service.ts](../server/src/boards/service.ts#L25-L27).
- Invite test expired token fails at [invitations/service.ts](../server/src/invitations/service.ts#L37-L40).
- UI test drag/drop changes local list membership at [App.tsx](../client/src/App.tsx#L27-L43).

Debug scenarios:

1. Card appears in wrong list: check UI `fromListId`, then persisted `listId` at [boards/service.ts](../server/src/boards/service.ts#L80-L85).
2. Activity missing: inspect whether code used service path with [activityLog.create](../server/src/boards/service.ts#L88-L96).
3. Invite accepted by wrong user: inspect email equality at [invitations/service.ts](../server/src/invitations/service.ts#L39-L40).
4. Board loads slowly: inspect broad include tree at [boards/service.ts](../server/src/boards/service.ts#L28-L41).

Security checklist:

- Every board read/write must assert membership.
- Owner-only operations must check `BoardRole.OWNER`.
- Invite tokens must be high entropy and hashed.
- Invite acceptance must check status, expiry, and recipient email.
- Avoid leaking activity metadata across boards.

## Contribution Practice

Good first tickets:

1. Add rank unit tests. Skills: pure function testing. Anchor: [rank.ts](../server/src/boards/rank.ts#L10-L34).
2. Add no-card empty state. Skills: React conditional render. Anchor: [App.tsx](../client/src/App.tsx#L51-L66).
3. Add invite revoked status handling. Skills: validation. Anchor: [invitations/service.ts](../server/src/invitations/service.ts#L37-L40).
4. Add activity action constants. Skills: type safety. Anchor: [boards/service.ts](../server/src/boards/service.ts#L13-L22).
5. Add board-member route test plan. Skills: IDOR thinking. Anchor: [boards/service.ts](../server/src/boards/service.ts#L7-L10).

Mid-level tickets:

1. Add rank compaction job with migration-free design and tests.
2. Add paginated activity log per card.
3. Add board role management with owner transfer rules.
4. Add optimistic UI reconciliation after persisted move.

Senior projects:

1. Design real-time collaborative board updates.
2. Design audit-log retention and privacy policy.
3. Design large-board query pagination and virtualization.

## Interview Prep From This App

Language/runtime:

- Explain why `Promise.all` is used for neighbor fetches in [boards/service.ts](../server/src/boards/service.ts#L70-L74). Senior answer mentions transaction client and consistency concerns.

Framework:

- How does React know to re-render after nested list updates in [App.tsx](../client/src/App.tsx#L30-L40)?

System design:

- Design Trello-style ordering. Junior: integer positions. Mid-level: fractional ranks. Senior: concurrent moves, compaction, auditing, websocket fanout, offline reconciliation.

Code review:

- A PR removes `assertBoardMember`. Blocking: IDOR/security regression. Reference [boards/service.ts](../server/src/boards/service.ts#L7-L10).

Behavioral:

- "Tell me about a time you reduced blast radius." Use activity logging inside mutation services as the example.

## Risk Register

| Risk | Evidence | Impact | Confidence | Suggested fix |
| --- | --- | --- | --- | --- |
| Rank strings grow under heavy repeated inserts | [rank.ts](../server/src/boards/rank.ts#L27-L28) | Sorting/storage ugliness | Medium | Background compaction |
| Full board overfetch | [boards/service.ts](../server/src/boards/service.ts#L28-L41) | Latency on large boards | High | Paginate cards or virtualize |
| No invite email sender | delivery object at [invitations/service.ts](../server/src/invitations/service.ts#L26-L31) | Incomplete integration | High | Add email outbox |

## Verification Notes

Inspected with line-numbered reads on 2026-07-04: rank utility, board service, invitation service, Prisma schema, React app. Commands were not run beyond inspection. No tests exist yet, so testing sections are curriculum recommendations.
