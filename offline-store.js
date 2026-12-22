'use strict';
(() => {
  const DB_NAME = 'hadirsantri-offline';
  const DB_VERSION = 1;
  const STORE = 'state';
  const KEY = 'app';
  let opening;

  function openDb() {
    if (!opening) opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return opening;
  }

  async function recordOnlineAccount(username, password, user) {
    if (!crypto.subtle || !globalThis.indexedDB) return;
    const state = await read();
    await saveCredential(state, username, password, user);
  }

  async function read() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const request = db.transaction(STORE).objectStore(STORE).get(KEY);
      request.onsuccess = () => resolve(request.result || { data: null, credentials: null, queue: [], localUser: null });
      request.onerror = () => reject(request.error);
    });
  }

  async function write(state) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(state, KEY);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  const hashPassword = async (password, salt) => {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 210000, hash: 'SHA-256' }, key, 256);
    return Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('');
  };
  const localDateTime = () => {
    const now = new Date();
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Makassar', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Makassar', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(now);
    return { date, time, iso: now.toISOString() };
  };
  const reply = (status, body) => ({ status, body });
  const fail = (status, message) => reply(status, { error: message });
  const clone = value => JSON.parse(JSON.stringify(value));

  async function saveCredential(state, username, password, user) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    state.credentials = { username: username.toLowerCase(), salt, hash: await hashPassword(password, salt), user };
    state.localUser = user;
    await write(state);
  }

  async function localRequest(url, method, body) {
    const state = await read();
    const path = new URL(url, location.href).pathname;
    const data = state.data;
    if (method === 'POST' && path === '/api/login') {
      const saved = state.credentials;
      if (!saved || saved.username !== String(body?.username || '').trim().toLowerCase() ||
          saved.hash !== await hashPassword(String(body?.password || ''), saved.salt)) {
        return fail(401, 'Login offline hanya tersedia untuk akun yang sebelumnya berhasil masuk di perangkat ini.');
      }
      state.localUser = saved.user;
      await write(state);
      return reply(200, { user: saved.user });
    }
    if (method === 'POST' && path === '/api/logout') {
      state.localUser = null;
      await write(state);
      return reply(200, { ok: true });
    }
    if (!data || !state.localUser) return fail(503, 'Data offline belum tersedia. Buka aplikasi dan masuk saat online terlebih dahulu.');
    const user = state.localUser;
    if (method === 'GET' && path === '/api/me') return reply(200, { user });
    if (method === 'GET' && path === '/api/data') {
      const snapshot = clone(data);
      snapshot.user = user;
      snapshot.users = user.role === 'admin' ? snapshot.users : [];
      return reply(200, snapshot);
    }
    if (method === 'POST' && path === '/api/students') {
      const nis = String(body?.nis || '').trim(), name = String(body?.name || '').trim();
      if (!nis || !name) return fail(400, 'NIS dan nama wajib diisi.');
      if (data.students.some(student => student.nis.toLowerCase() === nis.toLowerCase())) return fail(409, 'NIS sudah terdaftar.');
      const id = `offline-${crypto.randomUUID()}`;
      const used = new Set(data.students.map(student => student.barcode));
      let number = String(data.nextCode || data.students.length + 1).padStart(9, '0');
      while (used.has(number)) number = String(Number(number) + 1).padStart(9, '0');
      const student = { id, nis, name, kelas: String(body.kelas || '').trim(), gender: String(body.gender || 'Laki-laki'), parent: String(body.parent || '').trim(), barcode: number, createdBy: user.username };
      data.nextCode = Number(number) + 1;
      data.students.push(student);
      state.queue.push({ method: 'POST', url: '/api/students', body: { ...body, nis, name, barcode: number }, tempId: id });
      await write(state);
      return reply(201, { student });
    }
    const studentMatch = path.match(/^\/api\/students\/([a-z0-9-]+)$/);
    if (studentMatch) {
      const student = data.students.find(item => item.id === studentMatch[1]);
      if (!student) return fail(404, 'Santri tidak ditemukan.');
      if (method === 'PUT') {
        const nis = String(body?.nis || '').trim(), name = String(body?.name || '').trim();
        if (!nis || !name) return fail(400, 'NIS dan nama wajib diisi.');
        if (data.students.some(item => item.id !== student.id && item.nis.toLowerCase() === nis.toLowerCase())) return fail(409, 'NIS sudah terdaftar.');
        Object.assign(student, { nis, name, kelas: String(body.kelas || '').trim(), gender: String(body.gender || 'Laki-laki'), parent: String(body.parent || '').trim() });
        const pendingCreate = state.queue.find(item => item.tempId === student.id);
        const pendingUpdate = state.queue.find(item => item.method === 'PUT' && item.url === `/api/students/${student.id}`);
        if (pendingCreate) Object.assign(pendingCreate.body, { nis, name, kelas: student.kelas, gender: student.gender, parent: student.parent });
        else if (pendingUpdate) pendingUpdate.body = clone(body);
        else state.queue.push({ method: 'PUT', url: `/api/students/${student.id}`, body: clone(body) });
        await write(state);
        return reply(200, { student });
      }
      if (method === 'DELETE') {
        if (user.role !== 'admin') return fail(403, 'Hanya admin yang diizinkan.');
        data.students = data.students.filter(item => item.id !== student.id);
        state.queue.push({ method: 'DELETE', url: `/api/students/${student.id}` });
        await write(state);
        return reply(200, { ok: true });
      }
    }
    if (method === 'POST' && path === '/api/attendance') {
      const code = String(body?.code || '').trim().toUpperCase();
      const student = data.students.find(item => item.barcode === code || item.nis.toUpperCase() === code);
      if (!student) return fail(404, 'Barcode atau NIS tidak terdaftar.');
      const now = localDateTime();
      if (data.attendance.some(item => item.studentId === student.id && item.date === now.date)) return fail(409, `${student.name} sudah tercatat hadir hari ini.`);
      const attendance = { id: `offline-${crypto.randomUUID()}`, studentId: student.id, name: student.name, nis: student.nis, barcode: student.barcode, date: now.date, time: now.time, iso: now.iso, by: user.username, status: 'Hadir' };
      data.attendance.unshift(attendance);
      state.queue.push({ method: 'POST', url: '/api/attendance', body: { code: student.nis } });
      await write(state);
      return reply(201, { attendance, student });
    }
    return fail(503, 'Fitur ini memerlukan koneksi ke server.');
  }

  async function recordOnlineLogin(username, password, user) {
    if (!crypto.subtle || !globalThis.indexedDB) return;
    const state = await read();
    await saveCredential(state, username, password, user);
  }

  async function recordOnlineData(data) {
    if (!globalThis.indexedDB) return;
    const state = await read();
    state.data = data;
    if (state.localUser) {
      const latest = data.user;
      state.localUser = latest;
      if (state.credentials) state.credentials.user = latest;
    }
    await write(state);
  }

  async function sync(fetcher) {
    const state = await read();
    if (!state.queue.length) return { count: 0 };
    let completed = 0;
    while (state.queue.length) {
      const item = state.queue[0];
      let response;
      try {
        response = await fetcher(item);
      } catch {
        return { count: completed, pending: state.queue.length };
      }
      if (!response.ok) return { count: completed, pending: state.queue.length, error: `Sinkronisasi tertunda: ${response.status}. Periksa data atau hak akses, lalu coba lagi.` };
      let result = {};
      try { result = await response.json(); } catch {}
      if (item.tempId && result.student && state.data) {
        const local = state.data.students.find(student => student.id === item.tempId);
        if (local) {
          Object.assign(local, result.student);
          state.data.attendance.forEach(entry => {
            if (entry.studentId === item.tempId) {
              entry.studentId = result.student.id;
              entry.barcode = result.student.barcode;
            }
          });
        }
        state.queue.forEach(queued => {
          if (queued.url === `/api/students/${item.tempId}`) queued.url = `/api/students/${result.student.id}`;
        });
      }
      state.queue.shift();
      completed++;
      await write(state);
    }
    return { count: completed, pending: 0 };
  }

  window.OfflineStore = { localRequest, recordOnlineLogin, recordOnlineData, recordOnlineAccount, sync, pending: async () => globalThis.indexedDB ? (await read()).queue.length : 0 };
})();
