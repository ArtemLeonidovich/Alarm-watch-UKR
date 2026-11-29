const DB_NAME = 'chronometer_audio_db_v1';
const STORE_NAME = 'custom_sounds';
const CUSTOM_SOUND_KEY = 'primary_mp3';

export interface StoredCustomAudio {
  blob: Blob;
  name: string;
  size: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB недоступний'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Помилка відкриття бази'));
  });
}

export async function saveCustomAudio(record: StoredCustomAudio): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(record, CUSTOM_SOUND_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Не вдалося зберегти аудіофайл'));
    };
  });
}

export async function loadCustomAudio(): Promise<StoredCustomAudio | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(CUSTOM_SOUND_KEY);
    req.onsuccess = () => {
      db.close();
      const val = req.result as StoredCustomAudio | undefined;
      resolve(val ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('Не вдалося завантажити аудіофайл'));
    };
  });
}

export async function deleteCustomAudio(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.delete(CUSTOM_SOUND_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Не вдалося видалити аудіофайл'));
    };
  });
}
