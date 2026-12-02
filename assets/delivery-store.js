(() => {
  "use strict";

  function connect() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("vm-guide-delivery", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("drafts", { keyPath: "id" });
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("Draft database is busy"));
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
    });
  }

  async function list() {
    const db = await connect();
    try {
      return await new Promise((resolve, reject) => {
        const request = db.transaction("drafts").objectStore("drafts").getAll();
        request.onsuccess = () => resolve(request.result.sort((a, b) => b.updated - a.updated));
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  }

  async function save(snapshot) {
    const db = await connect();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction("drafts", "readwrite");
        const store = transaction.objectStore("drafts");
        const previous = store.get(snapshot.id);
        let result;
        previous.onsuccess = () => {
          const existing = previous.result;
          const conflict = existing && existing.revision !== snapshot.revision;
          const id = conflict ? crypto.randomUUID() : snapshot.id;
          result = { ...snapshot, id, updated: Date.now(), revision: conflict ? 1 : snapshot.revision + 1 };
          store.put(result);
        };
        transaction.oncomplete = () => resolve(result);
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      db.close();
    }
  }

  window.VM_DELIVERY_STORE = { list, save };
})();
