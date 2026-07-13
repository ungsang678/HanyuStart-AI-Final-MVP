# Cleanup Evidence

## Track A: immutable sanitized baseline

Track A removes no application source solely because it appears unused. The allowlist excludes only material classified as credentials, local environment state, installed dependencies, generated build output, Git metadata, caches, logs, browser/test artifacts, and known temporary outputs.

The 33 previously described runtime-unreachable source candidates are retained in Track A. No business logic, authentication behavior, Worker contract, Firebase authorization rule, or user-visible copy is intentionally changed.

## Track B: conservative cleanup candidate

Track B is created only after Track A is committed and tagged. Candidate removal requires static reachability evidence plus a passing install/build/validation comparison. It is not merged into the baseline automatically.

Track B measurements and removed paths will be added on the cleanup branch after validation.
