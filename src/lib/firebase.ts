import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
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
export const googleProvider = new GoogleAuthProvider()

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
