import { deleteApp, getApps, initializeApp } from 'firebase-admin/app'
import { getDatabase } from 'firebase-admin/database'

const PROJECT_ID = 'hanyustart-ai'
const DATABASE_URL = `https://${PROJECT_ID}-default-rtdb.firebaseio.com`
const NOW = 1700000000000

const emulatorCredential = {
  getAccessToken: async () => ({
    access_token: 'owner',
    expires_in: 3600,
  }),
}

let assertionCount = 0

if (!process.env.FIREBASE_DATABASE_EMULATOR_HOST) {
  throw new Error(
    'FIREBASE_DATABASE_EMULATOR_HOST is required. Run this test through Firebase Emulator.',
  )
}

function imageData(maxDimension, maxBytes) {
  return {
    dataUrl: 'data:image/png;base64,AAAA',
    width: maxDimension,
    height: maxDimension,
    mimeType: 'image/png',
    sizeBytes: Math.min(1024, maxBytes),
    createdAt: NOW,
  }
}

function cmsVariantSummary(
  imageId,
  variantName,
  width,
  sizeBytes,
) {
  return {
    width,
    height: width,
    mimeType: 'image/png',
    sizeBytes,
    dataPath: `runtimeImages/${imageId}/variants/${variantName}`,
  }
}

function avatarVariantSummary(
  uid,
  avatarId,
  variantName,
  width,
  sizeBytes,
) {
  return {
    width,
    height: width,
    mimeType: 'image/png',
    sizeBytes,
    dataPath: `userAvatars/${uid}/${avatarId}/variants/${variantName}`,
  }
}

function cmsImageRecord(
  imageId,
  ownerUid = 'admin-1',
  metaOverrides = {},
) {
  const thumb = imageData(160, 110592)
  const card = imageData(640, 442368)
  const originalSmall = imageData(1024, 933888)

  return {
    meta: {
      id: imageId,
      ownerUid,
      ownerRole: 'admin',
      usage: 'library',
      status: 'active',
      title: 'CMS image',
      alt: 'CMS image alt',
      originalFilename: 'cms.png',
      mimeType: 'image/png',
      sizeBytes: 2048,
      width: 1024,
      height: 1024,
      variants: {
        thumb: cmsVariantSummary(
          imageId,
          'thumb',
          thumb.width,
          thumb.sizeBytes,
        ),
        card: cmsVariantSummary(
          imageId,
          'card',
          card.width,
          card.sizeBytes,
        ),
        originalSmall: cmsVariantSummary(
          imageId,
          'originalSmall',
          originalSmall.width,
          originalSmall.sizeBytes,
        ),
      },
      createdAt: NOW,
      updatedAt: NOW,
      fallbackPath: '/assets/placeholders/image.svg',
      ...metaOverrides,
    },
    variants: {
      thumb,
      card,
      originalSmall,
    },
  }
}

function userAvatarRecord(
  uid,
  avatarId,
  metaOverrides = {},
) {
  const thumb = imageData(160, 110592)
  const profile = imageData(320, 270336)

  return {
    meta: {
      id: avatarId,
      ownerUid: uid,
      status: 'active',
      title: `Avatar ${uid}`,
      alt: `Avatar ${uid}`,
      originalFilename: 'avatar.png',
      mimeType: 'image/png',
      sizeBytes: 2048,
      width: 320,
      height: 320,
      variants: {
        thumb: avatarVariantSummary(
          uid,
          avatarId,
          'thumb',
          thumb.width,
          thumb.sizeBytes,
        ),
        profile: avatarVariantSummary(
          uid,
          avatarId,
          'profile',
          profile.width,
          profile.sizeBytes,
        ),
      },
      createdAt: NOW,
      updatedAt: NOW,
      ...metaOverrides,
    },
    variants: {
      thumb,
      profile,
    },
  }
}

function appFor(name, authOverride) {
  const options = {
    projectId: PROJECT_ID,
    databaseURL: DATABASE_URL,
    credential: emulatorCredential,
  }

  if (authOverride !== undefined) {
    options.databaseAuthVariableOverride = authOverride
  }

  return initializeApp(options, name)
}

function databaseFor(name, authOverride) {
  return getDatabase(appFor(name, authOverride))
}

function activeAdminAuth(uid = 'admin-1') {
  return {
    uid,
    token: {
      role: 'admin',
      status: 'active',
    },
  }
}

function blockedAdminAuth(uid = 'admin-1') {
  return {
    uid,
    token: {
      role: 'admin',
      status: 'blocked',
    },
  }
}

function activeUserAuth(uid = 'user-1') {
  return {
    uid,
    token: {
      role: 'user',
      status: 'active',
    },
  }
}

function ownerWithoutCustomClaimsAuth(uid = 'user-1') {
  return {
    uid,
    token: {},
  }
}

function blockedUserAuth(uid = 'user-1') {
  return {
    uid,
    token: {
      role: 'user',
      status: 'blocked',
    },
  }
}

function permissionDenied(error) {
  const text = [
    error?.code || '',
    error?.message || error || '',
  ].join(' ')

  return /permission_denied|permission denied|PERMISSION_DENIED/i.test(
    text,
  )
}

async function expectSucceeds(label, operation) {
  try {
    await operation()
    assertionCount += 1
  } catch (error) {
    throw new Error(
      `${label} was expected to succeed but failed: ${
        error?.message || error
      }`,
    )
  }
}

async function expectFails(label, operation) {
  try {
    await operation()
  } catch (error) {
    if (permissionDenied(error)) {
      assertionCount += 1
      return
    }

    throw new Error(
      `${label} failed for a non-permission reason: ${
        error?.message || error
      }`,
    )
  }

  throw new Error(
    `${label} was expected to fail but succeeded.`,
  )
}

async function resetDatabase(adminDb) {
  await adminDb.ref('/').remove()
}

async function runRuntimeImagesTests() {
  const adminDb = databaseFor(
    'active-admin-runtime',
    activeAdminAuth(),
  )

  const blockedAdminDb = databaseFor(
    'blocked-admin-runtime',
    blockedAdminAuth(),
  )

  const userDb = databaseFor(
    'active-user-runtime',
    activeUserAuth('user-1'),
  )

  const anonymousDb = databaseFor(
    'anonymous-runtime',
    null,
  )

  await expectSucceeds(
    'active admin can create CMS runtime image',
    () =>
      adminDb
        .ref('runtimeImages/cms-1')
        .set(
          cmsImageRecord(
            'cms-1',
            'admin-1',
          ),
        ),
  )

  await expectFails(
    'blocked admin cannot create CMS runtime image',
    () =>
      blockedAdminDb
        .ref('runtimeImages/cms-blocked-admin')
        .set(
          cmsImageRecord(
            'cms-blocked-admin',
            'admin-1',
          ),
        ),
  )

  await expectFails(
    'admin cannot create CMS image for another ownerUid',
    () =>
      adminDb
        .ref('runtimeImages/cms-other-owner')
        .set(
          cmsImageRecord(
            'cms-other-owner',
            'other-admin',
          ),
        ),
  )

  await expectFails(
    'learner cannot write runtimeImages CMS library',
    () =>
      userDb
        .ref('runtimeImages/cms-user-write')
        .set(
          cmsImageRecord(
            'cms-user-write',
            'user-1',
          ),
        ),
  )

  await expectFails(
    'admin cannot store avatar usage in runtimeImages',
    () =>
      adminDb
        .ref('runtimeImages/avatar-in-cms')
        .set(
          cmsImageRecord(
            'avatar-in-cms',
            'admin-1',
            {
              ownerRole: 'user',
              usage: 'avatar',
            },
          ),
        ),
  )

  await expectSucceeds(
    'authenticated user can read active CMS runtime image child',
    () =>
      userDb
        .ref('runtimeImages/cms-1')
        .get(),
  )

  await expectFails(
    'authenticated user cannot list runtimeImages root',
    () =>
      userDb
        .ref('runtimeImages')
        .get(),
  )

  await expectFails(
    'anonymous user cannot read CMS runtime image',
    () =>
      anonymousDb
        .ref('runtimeImages/cms-1')
        .get(),
  )

  await expectSucceeds(
    'admin can update mutable CMS runtime image metadata',
    () =>
      adminDb
        .ref('runtimeImages/cms-1/meta')
        .update({
          title: 'Updated CMS image',
          updatedAt: NOW + 1,
        }),
  )

  await expectFails(
    'admin cannot mutate CMS runtime image usage',
    () =>
      adminDb
        .ref('runtimeImages/cms-1/meta')
        .update({
          usage: 'topic',
          updatedAt: NOW + 2,
        }),
  )

  /**
   * FIX RTDB CMS DELETE WORKFLOW:
   *
   * Ảnh CMS đang active không được xóa trực tiếp.
   *
   * Quy trình đúng:
   *
   * active
   * → archived
   * → delete vĩnh viễn
   *
   * Test cũ xóa trực tiếp bản ghi active nên mâu thuẫn với:
   *
   * - Security Rules;
   * - luồng quản trị;
   * - cơ chế bảo vệ ảnh đang được sử dụng.
   */
  await expectFails(
    'admin cannot delete active CMS runtime image',
    () =>
      adminDb
        .ref('runtimeImages/cms-1')
        .remove(),
  )

  await expectSucceeds(
    'admin can archive CMS runtime image',
    () =>
      adminDb
        .ref('runtimeImages/cms-1/meta')
        .update({
          status: 'archived',
          archivedAt: NOW + 3,
          updatedAt: NOW + 3,
        }),
  )

  await expectSucceeds(
    'admin can delete archived CMS runtime image',
    () =>
      adminDb
        .ref('runtimeImages/cms-1')
        .remove(),
  )
}

async function runUserAvatarTests() {
  const adminDb = databaseFor(
    'active-admin-avatar',
    activeAdminAuth(),
  )

  const userDb = databaseFor(
    'owner-no-claims-avatar',
    ownerWithoutCustomClaimsAuth('user-1'),
  )

  const otherUserDb = databaseFor(
    'other-owner-no-claims-avatar',
    ownerWithoutCustomClaimsAuth('user-2'),
  )

  const blockedUserDb = databaseFor(
    'blocked-user-avatar',
    blockedUserAuth('user-1'),
  )

  const anonymousDb = databaseFor(
    'anonymous-avatar',
    null,
  )

  await expectSucceeds(
    'owner without custom claims can create own active avatar',
    () =>
      userDb
        .ref('userAvatars/user-1/avatar-1')
        .set(
          userAvatarRecord(
            'user-1',
            'avatar-1',
          ),
        ),
  )

  await expectFails(
    'learner cannot create avatar under another uid',
    () =>
      userDb
        .ref('userAvatars/user-2/avatar-cross-write')
        .set(
          userAvatarRecord(
            'user-2',
            'avatar-cross-write',
          ),
        ),
  )

  await expectFails(
    'blocked learner cannot create own avatar',
    () =>
      blockedUserDb
        .ref('userAvatars/user-1/avatar-blocked')
        .set(
          userAvatarRecord(
            'user-1',
            'avatar-blocked',
          ),
        ),
  )

  await expectFails(
    'admin cannot write learner avatar through avatar namespace',
    () =>
      adminDb
        .ref('userAvatars/user-1/avatar-admin-write')
        .set(
          userAvatarRecord(
            'user-1',
            'avatar-admin-write',
          ),
        ),
  )

  const activeClaimUserDb = databaseFor(
    'active-claim-user-avatar',
    activeUserAuth('user-3'),
  )

  await expectSucceeds(
    'owner with explicit active claim remains supported',
    () =>
      activeClaimUserDb
        .ref('userAvatars/user-3/avatar-active-claim')
        .set(
          userAvatarRecord(
            'user-3',
            'avatar-active-claim',
          ),
        ),
  )

  await expectFails(
    'learner cannot create archived avatar directly',
    () =>
      userDb
        .ref('userAvatars/user-1/avatar-archived-create')
        .set(
          userAvatarRecord(
            'user-1',
            'avatar-archived-create',
            {
              status: 'archived',
            },
          ),
        ),
  )

  await expectSucceeds(
    'owner without custom claims can read own avatar',
    () =>
      userDb
        .ref('userAvatars/user-1/avatar-1')
        .get(),
  )

  await expectSucceeds(
    'admin can read learner avatar for moderation/support visibility',
    () =>
      adminDb
        .ref('userAvatars/user-1/avatar-1')
        .get(),
  )

  await expectFails(
    'another learner cannot read cross-user avatar',
    () =>
      otherUserDb
        .ref('userAvatars/user-1/avatar-1')
        .get(),
  )

  await expectFails(
    'anonymous user cannot read avatar',
    () =>
      anonymousDb
        .ref('userAvatars/user-1/avatar-1')
        .get(),
  )

  await expectSucceeds(
    'owner without custom claims can update mutable avatar metadata',
    () =>
      userDb
        .ref('userAvatars/user-1/avatar-1/meta')
        .update({
          title: 'Updated avatar',
          updatedAt: NOW + 1,
        }),
  )

  await expectFails(
    'owner learner cannot mutate avatar ownerUid',
    () =>
      userDb
        .ref('userAvatars/user-1/avatar-1/meta')
        .update({
          ownerUid: 'user-2',
          updatedAt: NOW + 2,
        }),
  )

  await expectSucceeds(
    'owner without custom claims can delete own avatar',
    () =>
      userDb
        .ref('userAvatars/user-1/avatar-1')
        .remove(),
  )
}

async function main() {
  const adminDb = databaseFor('admin-bypass')

  try {
    await resetDatabase(adminDb)

    await runRuntimeImagesTests()

    await resetDatabase(adminDb)

    await runUserAvatarTests()

    await resetDatabase(adminDb)
  } finally {
    await Promise.all(
      getApps().map((app) => deleteApp(app)),
    )
  }

  console.log(
    `RTDB image/avatar security rules tests passed: ${assertionCount} assertions.`,
  )
}

await main()