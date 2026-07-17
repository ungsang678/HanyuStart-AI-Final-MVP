# Hanyu Panda vocabulary lookup backfill

Published Firestore vocabulary documents need Stage 2 exact-lookup metadata:
`lookupKeys`, normalized Vietnamese/Hanzi/pinyin key arrays,
`normalizationVersion`, and `lessonStatus`.

The migration is idempotent and defaults to a read-only dry run:

```powershell
npm.cmd run migrate:panda-vocabulary-lookup:dry-run
```

Review the summary counts before explicitly enabling writes:

```powershell
npm.cmd run migrate:panda-vocabulary-lookup:write
```

The script reads only published lessons, updates documents with `merge: true`,
and does not delete vocabulary or change lesson content. It requires the same
ignored local Firebase Admin configuration as the existing seed scripts.

Deploy the matching Firestore index and Rules separately through the normal
operator-approved release process. Neither deployment nor production writes
are part of the Task 2 + Task 3 local repair.
