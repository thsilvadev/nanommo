# Design

The account row owns the Soul Token balance, entitlement increments and owned emblems; Character retains its selected emblem. A forward-only migration transfers existing balances, makes existing accounts ineligible for the one-time new-account grant and grants the pre-alpha emblem to accounts with existing characters. The next character creation retains account entitlements and never repeats the grant.

Purchase handlers lock Character then User, check account limits and balance and write a request receipt, debit and benefit in one transaction. The receipt makes retries idempotent; a Gambit page is created with its entitlement. Item paths consult account capacity after the character lock; a concurrent drop either observes the old capacity before purchase or the new one after it. The Oracle debits the same account wallet. Profile changes increment the Character revision and notify party and town projections.

Town movement uses the shared deterministic pause. AutoParty matching and accepted invitations enforce settled grind-map eligibility and preserve opt-in in town. Existing automatic town groups are removed at a safe boundary; a departing leader is replaced if at least two members remain. Craft dialogs reserve scrolling for recipe lists.
