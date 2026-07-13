import {
  getSeedAccounts,
  initializeFirebaseAdmin,
  SeedSetupError,
} from './firebase-admin-init.mjs'

async function main() {
  try {
    const { env, db } = initializeFirebaseAdmin()
    const accounts = getSeedAccounts(env)

    const [topicsSnapshot, lessonsSnapshot, usersSnapshot] = await Promise.all([
      db.collection('topics').limit(5).get(),
      db.collection('lessons').limit(5).get(),
      db.collection('users').limit(5).get(),
    ])

    const adminAccounts = accounts.filter((account) => account.role === 'admin')

    console.log(`Phase 5 data verify: topics=${topicsSnapshot.size}, lessons=${lessonsSnapshot.size}, users=${usersSnapshot.size}, configuredAdmins=${adminAccounts.length}`)

    if (topicsSnapshot.empty) throw new Error('No topics found.')
    if (lessonsSnapshot.empty) throw new Error('No lessons found.')
    if (adminAccounts.length === 0) throw new Error('No seed admin account configured.')
  } catch (error) {
    if (error instanceof SeedSetupError) {
      console.log(`Phase 5 data verify skipped: ${error.message}`)
      return
    }
    throw error
  }
}

main().catch((error) => {
  console.error(error.message || String(error))
  process.exit(1)
})
