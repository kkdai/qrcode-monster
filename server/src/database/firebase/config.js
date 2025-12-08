import { initializeApp, cert, getApps } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'

let firestoreInstance = null

/**
 * 初始化 Firestore
 * Cloud Run 環境會自動使用 Application Default Credentials (ADC)
 * 本地測試可以使用 GOOGLE_APPLICATION_CREDENTIALS 環境變數
 */
export function initFirestore() {
  if (firestoreInstance) {
    return firestoreInstance
  }

  try {
    // 檢查是否已初始化
    if (getApps().length === 0) {
      // 在 Cloud Run 上，不需要提供憑證
      // Firebase Admin SDK 會自動使用 Application Default Credentials
      initializeApp()
      console.log('🔥 Firebase Admin initialized with default credentials')
    }

    firestoreInstance = getFirestore()

    // 設定 Firestore 選項
    firestoreInstance.settings({
      ignoreUndefinedProperties: true,
      timestampsInSnapshots: true
    })

    console.log('✅ Firestore initialized successfully')
    return firestoreInstance
  } catch (error) {
    console.error('❌ Firestore initialization failed:', error.message)
    throw error
  }
}

/**
 * 取得 Firestore 實例
 * @returns {Firestore} Firestore 實例
 */
export function getFirestoreInstance() {
  if (!firestoreInstance) {
    return initFirestore()
  }
  return firestoreInstance
}
