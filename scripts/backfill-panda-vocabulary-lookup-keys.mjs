import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  buildOfficialVocabularySignature,
} from '../shared/hanyu-panda/vocabulary-signature-core.js'

import { FieldPath, FieldValue } from 'firebase-admin/firestore'

import {
  buildOfficialVocabularyLookupKeys,
} from '../src/services/ai/hanyu-panda/knowledge/firestore-knowledge-service.js'
import {
  handleSeedScriptError,
  initializeFirebaseAdmin,
} from './firebase-admin-init.mjs'

export const EXPECTED_FIREBASE_PROJECT_ID = 'hanyustart-ai'
const BATCH_LIMIT = 400
const READ_PAGE_SIZE = 250

function readArg(name) {
  const exactIndex = process.argv.indexOf(name)
  if (exactIndex >= 0) return process.argv[exactIndex + 1] || ''
  const prefix = `${name}=`
  return process.argv.find((value) => value.startsWith(prefix))?.slice(prefix.length) || ''
}

function sameArray(left = [], right = []) {
  return Array.isArray(left)
    && Array.isArray(right)
    && left.length === right.length
    && left.every((value, index) => value === right[index])
}

function countNewValues(previous = [], next = []) {
  const existing = new Set(Array.isArray(previous) ? previous.filter(Boolean) : [])
  return (Array.isArray(next) ? next : []).filter((value) => value && !existing.has(value)).length
}

export function assertBackfillProject({
  actualProjectId,
  requestedProjectId = EXPECTED_FIREBASE_PROJECT_ID,
} = {}) {
  if (requestedProjectId !== EXPECTED_FIREBASE_PROJECT_ID) {
    throw new Error(`Project guard rejected --project ${requestedProjectId}. Expected ${EXPECTED_FIREBASE_PROJECT_ID}.`)
  }
  if (actualProjectId !== EXPECTED_FIREBASE_PROJECT_ID) {
    throw new Error(`Connected Firebase project ${actualProjectId || 'unknown'} does not match ${EXPECTED_FIREBASE_PROJECT_ID}.`)
  }
}

export function buildVocabularyLookupPatch(entry = {}, lessonStatus = 'published') {
  const lookup = buildOfficialVocabularyLookupKeys(entry)
  const signature = buildOfficialVocabularySignature({
    hanzi: entry.hanzi,
    meaningVi: entry.meaningVi,
  })

  return {
    aliasesVi: lookup.viAccentedKeys,
    aliasesNoTone: lookup.viNoToneKeys,
    viAccentedKeys: lookup.viAccentedKeys,
    viNoToneKeys: lookup.viNoToneKeys,
    zhKeys: lookup.zhKeys,
    pinyinKeys: lookup.pinyinKeys,
    lookupKeys: lookup.lookupKeys,
    normalizationVersion: 2,
    lessonStatus,
    // FIX P1: existing official rows join the same deterministic registry.
    signatureId: signature.id,
    signatureVersion: signature.signatureVersion,
  }
}

export function needsVocabularyLookupBackfill(entry = {}, patch = {}) {
  return Number(entry.normalizationVersion || 0) !== patch.normalizationVersion
    || entry.lessonStatus !== patch.lessonStatus
    || entry.signatureId !== patch.signatureId
    || Number(entry.signatureVersion || 0) !== patch.signatureVersion
    || !sameArray(entry.aliasesVi, patch.aliasesVi)
    || !sameArray(entry.aliasesNoTone, patch.aliasesNoTone)
    || !sameArray(entry.viAccentedKeys, patch.viAccentedKeys)
    || !sameArray(entry.viNoToneKeys, patch.viNoToneKeys)
    || !sameArray(entry.zhKeys, patch.zhKeys)
    || !sameArray(entry.pinyinKeys, patch.pinyinKeys)
    || !sameArray(entry.lookupKeys, patch.lookupKeys)
}

function semanticSignature(record) {
  return `${String(record.hanzi || '').trim()}|${String(record.meaningVi || '').trim().toLocaleLowerCase('vi-VN')}`
}

export function classifyLookupCollisions(records = []) {
  const byKey = new Map()
  for (const record of records) {
    for (const key of record.lookupKeys || []) {
      if (!byKey.has(key)) byKey.set(key, [])
      byKey.get(key).push(record)
    }
  }

  const collisions = []
  for (const [key, matchingRecords] of byKey) {
    if (matchingRecords.length < 2) continue
    const signatures = new Set(matchingRecords.map(semanticSignature))
    const ambiguousKey = key.startsWith('vi_nt:') || key.startsWith('py:')
    const duplicateSemanticDocuments = signatures.size === 1
    const severity = ambiguousKey && !duplicateSemanticDocuments ? 'warning' : 'blocking'
    collisions.push({
      key,
      severity,
      classification: duplicateSemanticDocuments
        ? 'duplicate_semantic_documents'
        : ambiguousKey
          ? 'ambiguous_normalized_alias'
          : 'exact_lookup_conflict',
      paths: matchingRecords.map((record) => record.path).sort(),
      semanticCount: signatures.size,
    })
  }
  return collisions.sort((left, right) => left.key.localeCompare(right.key))
}

async function getCollectionPages(collectionRef, { filters = [] } = {}) {
  const docs = []
  let cursor = null
  while (true) {
    let pageQuery = collectionRef
    for (const [field, operator, value] of filters) {
      pageQuery = pageQuery.where(field, operator, value)
    }
    pageQuery = pageQuery.orderBy(FieldPath.documentId()).limit(READ_PAGE_SIZE)
    if (cursor) pageQuery = pageQuery.startAfter(cursor)
    const snapshot = await pageQuery.get()
    docs.push(...snapshot.docs)
    if (snapshot.size < READ_PAGE_SIZE) break
    cursor = snapshot.docs.at(-1)
  }
  return docs
}

async function commitOperations(db, operations) {
  let committed = 0

  for (let offset = 0; offset < operations.length; offset += BATCH_LIMIT) {
    const batch = db.batch()
    const page = operations.slice(offset, offset + BATCH_LIMIT)

    for (const operation of page) {
      if (operation.type === 'create') {
        batch.create(operation.ref, operation.data)
      } else {
        batch.set(operation.ref, operation.patch, { merge: true })
      }
    }

    await batch.commit()
    committed += page.length
  }

  return committed
}

export async function backfillPandaVocabularyLookupKeys({
  db,
  write = false,
  requestedProjectId = EXPECTED_FIREBASE_PROJECT_ID,
} = {}) {
  if (!db) throw new Error('Firestore db is required.')
  assertBackfillProject({ actualProjectId: db.projectId, requestedProjectId })

  const lessonDocs = await getCollectionPages(db.collection('lessons'), {
    filters: [['status', '==', 'published']],
  })
  const vocabularyUpdates = []
  const records = []
  const signaturesById = new Map()
  let scanned = 0
  let aliasesAdded = 0
  let lookupKeysAdded = 0

  for (const lessonDoc of lessonDocs) {
    const vocabularyDocs = await getCollectionPages(
      lessonDoc.ref.collection('vocabularies'),
    )

    for (const vocabularyDoc of vocabularyDocs) {
      scanned += 1
      const entry = vocabularyDoc.data() || {}
      const patch = buildVocabularyLookupPatch(entry, 'published')
      const signature = buildOfficialVocabularySignature({
        hanzi: entry.hanzi,
        meaningVi: entry.meaningVi,
      })
      const record = {
        path: vocabularyDoc.ref.path,
        lessonId: lessonDoc.id,
        vocabularyId: vocabularyDoc.id,
        hanzi: entry.hanzi,
        meaningVi: entry.meaningVi,
        lookupKeys: patch.lookupKeys,
        signature,
      }
      records.push(record)

      if (!signaturesById.has(signature.id)) {
        signaturesById.set(signature.id, [])
      }
      signaturesById.get(signature.id).push(record)

      if (needsVocabularyLookupBackfill(entry, patch)) {
        aliasesAdded += countNewValues(entry.aliasesVi, patch.aliasesVi)
          + countNewValues(entry.aliasesNoTone, patch.aliasesNoTone)
        lookupKeysAdded += countNewValues(entry.lookupKeys, patch.lookupKeys)
        vocabularyUpdates.push({
          type: 'merge',
          ref: vocabularyDoc.ref,
          patch,
          before: {
            normalizationVersion: entry.normalizationVersion ?? null,
            lessonStatus: entry.lessonStatus ?? null,
            lookupKeys: Array.isArray(entry.lookupKeys) ? entry.lookupKeys : [],
            signatureId: entry.signatureId ?? null,
            signatureVersion: entry.signatureVersion ?? null,
          },
        })
      }
    }
  }

  const lookupCollisions = classifyLookupCollisions(records)
  const blockingLookupCollisions = lookupCollisions.filter(
    (collision) => collision.severity === 'blocking',
  )
  const signatureCollisions = [...signaturesById.entries()]
    .filter(([, matching]) => matching.length > 1)
    .map(([signatureId, matching]) => ({
      signatureId,
      classification: 'duplicate_semantic_documents',
      paths: matching.map((record) => record.path).sort(),
    }))

  const signaturePlans = [...signaturesById.values()]
    .filter((matching) => matching.length === 1)
    .map(([record]) => record)
  const signatureRefs = signaturePlans.map((record) => (
    db.collection('officialVocabularySignatures').doc(record.signature.id)
  ))
  const existingSignatureSnapshots = signatureRefs.length
    ? await db.getAll(...signatureRefs)
    : []
  const signatureCreates = []
  const signatureMismatches = []

  existingSignatureSnapshots.forEach((snapshot, index) => {
    const record = signaturePlans[index]
    if (!snapshot.exists) {
      signatureCreates.push({
        type: 'create',
        ref: snapshot.ref,
        data: {
          id: record.signature.id,
          signatureVersion: record.signature.signatureVersion,
          signatureKey: record.signature.signatureKey,
          hanziKey: record.signature.hanziKey,
          meaningViKey: record.signature.meaningViKey,
          lessonId: record.lessonId,
          vocabularyId: record.vocabularyId,
          vocabularyPath: record.path,
          draftId: 'legacy_backfill',
          createdBy: 'migration',
          createdAt: FieldValue.serverTimestamp(),
        },
      })
      return
    }

    const data = snapshot.data() || {}
    if (
      data.vocabularyPath !== record.path
      || data.signatureKey !== record.signature.signatureKey
    ) {
      signatureMismatches.push({
        signatureId: record.signature.id,
        existingPath: data.vocabularyPath || null,
        expectedPath: record.path,
      })
    }
  })

  const blockers = [
    ...blockingLookupCollisions,
    ...signatureCollisions,
    ...signatureMismatches,
  ]
  if (write && blockers.length) {
    const error = new Error(
      `Write blocked by ${blockers.length} collision or signature mismatch(es).`,
    )
    error.code = 'BACKFILL_COLLISION_BLOCKED'
    error.collisions = blockers
    throw error
  }

  const operations = [...vocabularyUpdates, ...signatureCreates]
  const committed = write && operations.length
    ? await commitOperations(db, operations)
    : 0

  return {
    projectId: db.projectId,
    mode: write ? 'write' : 'dry-run',
    publishedLessons: lessonDocs.length,
    vocabulariesScanned: scanned,
    vocabulariesNeedingUpdate: vocabularyUpdates.length,
    scannedCount: scanned,
    changedCount: vocabularyUpdates.length,
    unchangedCount: scanned - vocabularyUpdates.length,
    collisionCount: lookupCollisions.length + signatureCollisions.length,
    signatureDocumentsNeedingCreate: signatureCreates.length,
    operationsCommitted: committed,
    idempotentNoop: operations.length === 0,
    blockingCollisionCount: blockers.length,
    warningCollisionCount:
      lookupCollisions.length - blockingLookupCollisions.length,
    aliasesAdded,
    lookupKeysAdded,
    errors: [],
    lookupCollisions,
    signatureCollisions,
    signatureMismatches,
    affected: vocabularyUpdates.map((update) => ({
      path: update.ref.path,
      before: update.before,
    })),
  }
}

async function main() {
  const write = process.argv.includes('--write')
  const requestedProjectId = readArg('--project') || EXPECTED_FIREBASE_PROJECT_ID
  const reportPath = readArg('--report')
  const { db } = initializeFirebaseAdmin()
  const summary = await backfillPandaVocabularyLookupKeys({ db, write, requestedProjectId })

  if (reportPath) {
    const resolvedReportPath = resolve(reportPath)
    await mkdir(dirname(resolvedReportPath), { recursive: true })
    await writeFile(resolvedReportPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  }
  console.log(JSON.stringify(summary, null, 2))
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(handleSeedScriptError)
}
