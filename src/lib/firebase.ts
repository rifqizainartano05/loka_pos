import { deleteApp, initializeApp } from 'firebase/app'
import { createUserWithEmailAndPassword, getAuth, signOut, updateProfile } from 'firebase/auth'
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore'

const firebaseConfig = {
  apiKey: 'AIzaSyDCtrmXWTLTCbR06ekpNfertS-CmAZU0i8',
  authDomain: 'loka-8c7e6.firebaseapp.com',
  projectId: 'loka-8c7e6',
  storageBucket: 'loka-8c7e6.firebasestorage.app',
  messagingSenderId: '197133364125',
  appId: '1:197133364125:web:95e65bdb502f9726fe1d74',
  measurementId: 'G-BKFK1VDBKN',
}

export const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)

function createFirestore(): Firestore {
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    })
  } catch {
    return getFirestore(app)
  }
}

export const db = createFirestore()

let pendingOwnerName = ''

export function setPendingOwnerName(name: string) {
  pendingOwnerName = name.trim()
}

export function getPendingOwnerName(): string {
  return pendingOwnerName
}

export function clearPendingOwnerName() {
  pendingOwnerName = ''
}

/**
 * Creates a Firebase Auth account for a staff member using an isolated temporary Firebase App
 * instance so the currently signed-in store owner stays logged in.
 */
export async function createStaffAuthAccount(
  email: string,
  password: string,
  displayName: string
): Promise<void> {
  const tempAppName = `loka-staff-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const tempApp = initializeApp(firebaseConfig, tempAppName)
  const tempAuth = getAuth(tempApp)
  try {
    const cred = await createUserWithEmailAndPassword(tempAuth, email.trim().toLowerCase(), password)
    if (displayName.trim()) {
      await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 80) })
    }
    await signOut(tempAuth)
  } finally {
    await deleteApp(tempApp).catch(() => {})
  }
}
