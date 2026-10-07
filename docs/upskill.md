# Kanban Board Upskill Lab

This guide uses the Trello-lite app to teach nested state, lexicographic ordering, invite tokens, membership boundaries, audit logs, and full-stack interview reasoning.

## Before You Start: This Repo Is Not Runnable On Its Own

This repo is a standalone copy of `apps/17-kanban-board` from the parent monorepo [elirc/newcodex3](https://github.com/elirc/newcodex3). It imports `@learning/shared` (`requireAuth`, `asyncRoute`, `errorHandler`, `ConflictError`, `NotFoundError`), and both `tsconfig.json` files extend `../../../tsconfig.base.json`. Those exist only in the parent repo, and the `-w` workspace commands need its root `package.json`. There are no tests or migrations.

**Inferred commands (not run; only work from the newcodex3 root):**

| Goal | Command |
| --- | --- |
| Install | `npm install` |
| Run API (port 4017 by default) | `npm run dev -w @learning/kanban-board-server` |
| Run UI | `npm run dev -w @learning/kanban-board-client` |
| Typecheck | `npm run typecheck -w @learning/kanban-board-server` |
| Seed (needs `DATABASE_URL` and migrations) | `npm run seed -w @learning/kanban-board-server` |

What you **can** run with nothing installed: [rank.ts](../server/src/boards/rank.ts) has no imports, so Node 22.6+ can load it directly with `--experimental-strip-types` (Node 23.6+ needs no flag). Several exercises below use that.

First files to open:

1. [schema.prisma](../server/prisma/schema.prisma#L10-L116) - board/list/card/member/invite model.
2. [rank.ts](../server/src/boards/rank.ts#L1-L34) - lexicographic rank generation.
3. [boards/service.ts](../server/src/boards/service.ts#L7-L132) - membership checks, card create/move/update, activity logs.
4. [invitations/service.ts](../server/src/invitations/service.ts#L7-L53) - token lifecycle.
5. [index.ts](../server/src/index.ts#L14-L17) - the demo identity middleware.
6. [App.tsx](../client/src/App.tsx#L23-L70) - nested UI state and HTML5 drag/drop mock (no API calls).

## System Map

```text
React board state (local only)
  -> drag/drop intent
    -> POST /api/boards/cards/move
      -> assertBoardMember(boardId from body)
        -> rankBetween()
          -> card update + activity log in one transaction
```

| Layer | Owns | Anchors | Boundary check |
| --- | --- | --- | --- |
| UI | Local nested lists/cards and drag intent | [App.tsx](../client/src/App.tsx#L23-L43) | UI should not invent authorization |
| Identity | Demo user from headers | [index.ts](../server/src/index.ts#L14-L17) | Always sets a user, defaulting to `demo-user`, so `requireAuth` never rejects |
| Domain utility | Rank math | [rank.ts](../server/src/boards/rank.ts#L10-L34) | Pure function, easy to unit test |
| Board service | Membership, cards, audit | [boards/service.ts](../server/src/boards/service.ts#L7-L132) | Checks membership of the `boardId` the client sends, not of the card or list |
| Invite service | Token creation and acceptance | [invitations/service.ts](../server/src/invitations/service.ts#L7-L53) | Token hashed at rest (SHA-256) |
| Persistence | Hierarchy and rank indexes | [schema.prisma](../server/prisma/schema.prisma#L31-L116) | `@@index([listId, rank])` matches the card ordering query |

## Domain Glossary

| Term | Meaning | Where |
| --- | --- | --- |
| Board | Workspace containing lists, members, invitations | [schema.prisma](../server/prisma/schema.prisma#L31-L39) |
| BoardMember | User on a board with `OWNER` or `MEMBER` | [schema.prisma](../server/prisma/schema.prisma#L41-L50) |
| List | Ordered column within a board | [schema.prisma](../server/prisma/schema.prisma#L52-L62) |
| Card | Ordered task with labels, assignees, due date | [schema.prisma](../server/prisma/schema.prisma#L64-L79) |
| Rank | String sort key from a 62-character alphabet (`0-9A-Za-z`) | [rank.ts](../server/src/boards/rank.ts#L1-L34) |
| ActivityLog | Card audit trail (`card.created`, `card.moved`, `card.updated`) | [schema.prisma](../server/prisma/schema.prisma#L91-L102) |
| BoardInvitation | Invite with hashed token, 7-day expiry | [schema.prisma](../server/prisma/schema.prisma#L104-L116) |

## Key Flows

### Flow: Load Board

| Step | File | What happens | Risk |
| --- | --- | --- | --- |
| Membership | [boards/service.ts](../server/src/boards/service.ts#L7-L11) | Non-members get `NotFoundError` (404), which hides whether the board exists | |
| Query | [boards/service.ts](../server/src/boards/service.ts#L25-L43) | One nested include: members, lists by rank, cards by rank, assignees | Overfetch on large boards |

Drill: draw the nested JSON shape returned by [getBoard](../server/src/boards/service.ts#L25-L43).

### Flow: Move Card

| Step | File | What happens | Risk |
| --- | --- | --- | --- |
| 1 | [boards/service.ts](../server/src/boards/service.ts#L66-L67) | Checks membership of `input.boardId` | The card, its list, and `toListId` are never checked against that board |
| 2 | [boards/service.ts](../server/src/boards/service.ts#L69-L78) | Loads the card and optional neighbours in parallel; neighbours must be in `toListId` | Concurrent moves of neighbours |
| 3 | [boards/service.ts](../server/src/boards/service.ts#L80-L86) | `rank: rankBetween(after?.rank, before?.rank)` | Argument order encodes the meaning of "before"/"after" (see exercise 3) |
| 4 | [boards/service.ts](../server/src/boards/service.ts#L88-L96) | Writes `card.moved` with `fromListId`, `toListId`, `rank` on the same `tx` | |

### Flow: Invite User

| Step | File | What happens | Risk |
| --- | --- | --- | --- |
| Owner check | [invitations/service.ts](../server/src/invitations/service.ts#L12-L13) | Non-owners get `ConflictError` (409) | 403 would describe it better |
| Token | [invitations/service.ts](../server/src/invitations/service.ts#L15-L23) | 32 random bytes, base64url; only the SHA-256 hash is stored | Raw token returned in the API response as `delivery.inviteUrl`; no email is sent |
| Accept | [invitations/service.ts](../server/src/invitations/service.ts#L35-L52) | Looks up by hash, requires `PENDING` and unexpired, compares email, upserts member, marks `ACCEPTED`, all in one transaction | Email comes from the spoofable `x-user-email` header in this demo |

## Findings From Reading The Code

1. **Cross-board IDOR.** `createCard`, `moveCard`, and `updateCardMetadata` all assert membership of the `boardId` in the request body, then act on `listId` / `cardId` / `toListId` without checking they belong to that board. A member of board A can pass board A's id and move or edit a card on board B. `updateCardMetadata` also accepts any `assigneeIds`, members or not.
2. **Non-atomic create.** [createCard](../server/src/boards/service.ts#L45-L64) writes the card, then logs activity through `logCardActivity`, which uses the global `prisma` client, not a transaction. Move and update use `tx` correctly.
3. **Unused statuses.** `REVOKED` and `EXPIRED` exist in the schema but nothing writes them; expiry is enforced only by the date comparison at [invitations/service.ts](../server/src/invitations/service.ts#L39).
4. **Unused helper.** `initialRank` in [rank.ts](../server/src/boards/rank.ts#L32-L34) is exported but never imported.
5. **UI drop-on-same-list bug.** In [App.tsx](../client/src/App.tsx#L35-L38), the `fromListId` branch returns first. Dropping a card on the list it came from filters it out and never re-adds it, so the card disappears.
6. **Collation risk.** JavaScript compares ranks by code unit (`"B" < "a"`). A PostgreSQL database with a non-`C` collation may sort `"a"` before `"B"`, so `orderBy: { rank: "asc" }` could disagree with `rankBetween`. Confirm the collation before trusting mixed-case ranks.

## Exercises

Run these from the repo root.

1. **Compute ranks by hand, then verify.** Goal: predict `rankBetween(null, null)`, `rankBetween("U", null)`, `rankBetween("j", null)`, and `rankBetween("U", "j")`.
   **Check:** `node --experimental-strip-types -e "import('./server/src/boards/rank.ts').then(m=>console.log(m.rankBetween(null,null), m.rankBetween('U',null), m.rankBetween('j',null), m.rankBetween('U','j')))"` prints `U j r b`. The first three are exactly the list ranks the seed produces.

2. **Find the guard.** Goal: what happens if `before >= after`?
   **Check:** the same command with `m.rankBetween('j','U')` throws `before rank must be lower than after rank` ([rank.ts](../server/src/boards/rank.ts#L11-L13)). Then predict `rankBetween('U','V')` (adjacent characters) and confirm it prints `UU`: the loop appends a character when there is no room.

3. **Decode "before" and "after".** Goal: the service calls `rankBetween(after?.rank, before?.rank)`. Write one sentence defining what `beforeCardId` means for the API caller.
   **Check:** since `rankBetween`'s first argument must be the lower rank, `afterCardId` is the card the moved card goes after (lower rank) and `beforeCardId` is the card it goes before (higher rank). If your sentence says the opposite, the call would throw for any valid neighbour pair.

4. **Prove the IDOR.** Goal: list which inputs to `moveCard` are checked against `boardId`.
   **Check:** `grep -n "boardId" server/src/boards/service.ts` prints 11 lines: the guard itself (7-8), four function signatures (25, 45, 66, 102), four `assertBoardMember` calls (26, 46, 67, 103), and `getBoard`'s own lookup (29). No query filters a card or list by board.

5. **Count audit writes.** Goal: list every mutation and whether its activity log shares a transaction.
   **Check:** `grep -n "activityLog.create" server/src/boards/service.ts` prints 3 lines: 14 (the non-transactional helper used by `createCard`), 88 (`tx`, move), 120 (`tx`, update).

6. **Find the UI bug.** Goal: explain what happens when you drop a card on its own list.
   **Check:** read [App.tsx](../client/src/App.tsx#L35-L38). For `toListId === fromListId`, the first `if` returns the filtered list and the second never runs. Also note the Invite button at line 49 has no `onClick`.

7. **Inventory the seed.** Goal: describe the demo data.
   **Check:** `grep -c "prisma.user.create" server/prisma/seed.ts` prints `2`. You should find 1 board, 2 members (owner `demo-user` and Sam), 3 lists, 2 cards, and no activity logs or invitations. The owner's id is `demo-user`, which matches the header default in [index.ts](../server/src/index.ts#L15).

## Stack Mastery

**Lexicographic ordering:** [rankBetween](../server/src/boards/rank.ts#L10-L30) creates a key between two neighbours, so a move updates one row instead of renumbering a list. Generated keys never end in `0` (the midpoint is always above `low`), which keeps room to insert before them. Senior add-on: rank growth and compaction.

**Nested React state:** [App.tsx](../client/src/App.tsx#L30-L40) rebuilds the lists array and the two affected `cards` arrays immutably. Pitfall: `list.cards.push(card)` mutates state React already holds.

**Token security:** the raw invite token appears once in the invite URL; the database stores only its hash, so a database leak does not leak usable invites.

## Pattern Cards

### Pattern: Membership Guard

**Real example:** [assertBoardMember](../server/src/boards/service.ts#L7-L11). **Second example:** owner-only invite at [invitations/service.ts](../server/src/invitations/service.ts#L12-L13).
**Failure mode in this repo:** guarding the board id the client sends instead of the board that owns the resource (finding 1).

### Pattern: Activity Log Coupled To Mutation

**Real example:** [boards/service.ts](../server/src/boards/service.ts#L88-L96). **Second example:** [boards/service.ts](../server/src/boards/service.ts#L120-L128).
**Counter-example:** `createCard` (finding 2).

## Code Reading Gym

1. [rank.ts](../server/src/boards/rank.ts#L10-L30): annotate the loop invariant and why it terminates.
2. [boards/service.ts](../server/src/boards/service.ts#L69-L99): annotate transaction inputs, rank output, audit side effect.
3. [invitations/service.ts](../server/src/invitations/service.ts#L35-L52): annotate replay prevention (status flip to `ACCEPTED` in the same transaction).
4. [App.tsx](../client/src/App.tsx#L27-L43): annotate the optimistic UI assumptions.

Fake-code contrast:

```ts
// Illustrative fake code: not from this repo.
await prisma.card.update({ where: { id: cardId }, data: { listId: toListId, position: 3 } });
```

Better shape: use `rankBetween`, validate neighbours, and write activity in the same transaction, as [moveCard](../server/src/boards/service.ts#L66-L100) does. Then add the missing board-ownership check.

## Quality Engineering

No tests exist. Proposed:

- Unit: `rankBetween` for `(null, null)`, adjacent characters, and `before >= after` (exercises 1-2 are the test cases).
- Service: move across lists writes one `card.moved` row; moving a card from another board is rejected (fails today).
- Invite: expired token, wrong email, and second acceptance all fail.
- UI: dropping on the same list keeps the card (fails today).

Debug scenarios:

1. Card appears in wrong order: check which neighbour the client sent as `beforeCardId` vs `afterCardId` (exercise 3).
2. Activity missing for a new card: `createCard` crashed between the two writes.
3. Invite accepted by wrong user: compare the stored lowercase email with `x-user-email`.

## Contribution Practice

Good first tickets:

1. Add `rankBetween` unit tests.
2. Fix the same-list drop in `App.tsx` and add an empty-list state.
3. Wrap `createCard` and its activity log in one `$transaction`.
4. Add action-name constants for the three activity actions.

Mid-level tickets:

1. Check that `listId`, `toListId`, and `cardId` belong to `boardId` (one query joining `card -> list -> boardId`).
2. Restrict `assigneeIds` to board members.
3. Add invite revocation that writes `REVOKED`.

Senior projects:

1. Real-time collaborative board updates with conflict handling.
2. Rank compaction and collation-safe ordering.
3. Large-board pagination and virtualization.

## Interview Prep From This App

- Why does [moveCard](../server/src/boards/service.ts#L70-L74) use `Promise.all` inside a transaction, and what does the transaction not protect against?
- Why return 404 instead of 403 to a non-member?
- Design Trello-style ordering. Junior: integer positions. Mid-level: fractional or lexicographic ranks. Senior: concurrent moves, compaction, collation, auditing, fanout.
- A PR removes `assertBoardMember`. What do you block, and what was already missing?

## Risk Register

| Risk | Evidence | Impact | Confidence | Suggested fix |
| --- | --- | --- | --- | --- |
| Cross-board card access | Body `boardId` only, [boards/service.ts](../server/src/boards/service.ts#L66-L86) | Data tampering across boards | Confirmed by reading | Verify ownership chain |
| Demo identity | [index.ts](../server/src/index.ts#L14-L17) | Anyone is `demo-user`, the seeded owner | Confirmed | Real auth |
| Rank growth | [rank.ts](../server/src/boards/rank.ts#L27-L28) | Long keys after many inserts in one gap | Medium | Background compaction |
| Collation mismatch | 62-char mixed-case alphabet | Wrong order in DB | Depends on DB | `COLLATE "C"` on rank columns |
| No invite delivery | [invitations/service.ts](../server/src/invitations/service.ts#L26-L32) | Token returned to caller | High | Email outbox |

## Verification Notes

Re-verified on 2026-10-06 by reading every file in this repo plus `packages/shared` in the parent repo. The `rankBetween` outputs and grep results above were produced by running the listed commands on Node 22.16. Nothing was installed or served.
