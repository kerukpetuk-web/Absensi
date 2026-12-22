'use strict';
(() => {
  const DB_NAME = 'hadirsantri-standalone-v2';
  const STORE = 'state';
  const KEY = 'app';
  const FALLBACK_KEY = 'hadirsantri-standalone-fallback';
  const SEED = [
    ['ahmad hilmi', '4hmad01#', 'admin'],
    ['tari', 'T4ri02#', 'petugas'],
    ['amrul', '4mrul03#', 'petugas'],
    ['icaq', 'ic404#', 'petugas']
  ];
  let opening;
  let initializing;
  let useLocalStorage = !('indexedDB' in window);

  function openDb() {
    if (!opening) opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return opening;
  }

  const SHA256_K = new Uint32Array([
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ]);
  const rotateRight = (value, amount) => value >>> amount | value << (32 - amount);
  function sha256(bytes) {
    const length = Math.ceil((bytes.length + 9) / 64) * 64;
    const padded = new Uint8Array(length);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    new DataView(padded.buffer).setUint32(length - 4, bytes.length * 8, false);
    const hash = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
    const words = new Uint32Array(64);
    for (let offset = 0; offset < padded.length; offset += 64) {
      const view = new DataView(padded.buffer, offset, 64);
      for (let i = 0; i < 16; i++) words[i] = view.getUint32(i * 4, false);
      for (let i = 16; i < 64; i++) {
        const x = words[i - 15], y = words[i - 2];
        const s0 = rotateRight(x, 7) ^ rotateRight(x, 18) ^ (x >>> 3);
        const s1 = rotateRight(y, 17) ^ rotateRight(y, 19) ^ (y >>> 10);
        words[i] = (words[i - 16] + s0 + words[i - 7] + s1) >>> 0;
      }
      let [a,b,c,d,e,f,g,h] = hash;
      for (let i = 0; i < 64; i++) {
        const sum1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
        const choice = (e & f) ^ (~e & g);
        const t1 = (h + sum1 + choice + SHA256_K[i] + words[i]) >>> 0;
        const sum0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
        const majority = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (sum0 + majority) >>> 0;
        [a,b,c,d,e,f,g,h] = [(t1 + t2) >>> 0,a,b,c,(d + t1) >>> 0,e,f,g];
      }
      hash[0]=(hash[0]+a)>>>0;hash[1]=(hash[1]+b)>>>0;hash[2]=(hash[2]+c)>>>0;hash[3]=(hash[3]+d)>>>0;
      hash[4]=(hash[4]+e)>>>0;hash[5]=(hash[5]+f)>>>0;hash[6]=(hash[6]+g)>>>0;hash[7]=(hash[7]+h)>>>0;
    }
    const output = new Uint8Array(32), outputView = new DataView(output.buffer);
    hash.forEach((value, index) => outputView.setUint32(index * 4, value, false));
    return output;
  }
  const toHex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  const joinBytes = (a, b) => { const result = new Uint8Array(a.length + b.length); result.set(a); result.set(b, a.length); return result; };
  function hmacSha256(key, message) {
    let normalized = key.length > 64 ? sha256(key) : key;
    if (normalized.length < 64) { const padded = new Uint8Array(64); padded.set(normalized); normalized = padded; }
    const inner = new Uint8Array(64), outer = new Uint8Array(64);
    for (let i = 0; i < 64; i++) { inner[i] = normalized[i] ^ 0x36; outer[i] = normalized[i] ^ 0x5c; }
    return sha256(joinBytes(outer, sha256(joinBytes(inner, message))));
  }
  function pbkdf2(password, salt) {
    const first = hmacSha256(password, joinBytes(salt, new Uint8Array([0, 0, 0, 1])));
    let block = first;
    for (let i = 1; i < 180000; i++) {
      block = hmacSha256(password, block);
      for (let j = 0; j < first.length; j++) first[j] ^= block[j];
    }
    return first;
  }
  async function makePasswordHash(password, salt) {
    const bytes = new TextEncoder().encode(password);
    if (crypto.subtle) {
      try {
        const key = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveBits']);
        const result = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 180000, hash: 'SHA-256' }, key, 256);
        return { hash: toHex(new Uint8Array(result)), hashAlgorithm: 'PBKDF2-SHA256' };
      } catch {}
    }
    return { hash: toHex(sha256(joinBytes(salt, bytes))), hashAlgorithm: 'SHA256-SALTED' };
  }
  async function verifyPassword(password, account) {
    const salt = account.salt instanceof Uint8Array ? account.salt : new Uint8Array(account.salt);
    const bytes = new TextEncoder().encode(password);
    if (account.hashAlgorithm === 'SHA256-SALTED') return toHex(sha256(joinBytes(salt, bytes))) === account.hash;
    if (crypto.subtle) {
      try {
        const key = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveBits']);
        const result = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 180000, hash: 'SHA-256' }, key, 256);
        return toHex(new Uint8Array(result)) === account.hash;
      } catch {}
    }
    return toHex(pbkdf2(bytes, salt)) === account.hash;
  }
  const uuid = () => {
    if (crypto.randomUUID) return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  };
  const newAccount = async (username, password, role) => {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const credential = await makePasswordHash(password, salt);
    return { id: uuid(), username, role, salt, ...credential, active: true };
  };
  const cleanUser = user => ({ id: user.id, username: user.username, role: user.role, active: user.active });
  const copy = value => JSON.parse(JSON.stringify(value));
  const text = (value, limit) => String(value || '').trim().slice(0, limit);
  const reply = (status, body) => ({ status, body });
  const fail = (status, message) => reply(status, { error: message });

  async function write(state) {
    if (!useLocalStorage) {
      try {
        const db = await openDb();
        await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).put(state, KEY);
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        });
        return;
      } catch {
        useLocalStorage = true;
      }
    }
    try {
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(state));
    } catch {
      throw new Error('Browser memblokir penyimpanan aplikasi. Unduh file HTML lalu buka langsung di browser, bukan di pratinjau file.');
    }
  }

  async function initialState() {
    const accounts = [];
    for (const [username, password, role] of SEED) accounts.push(await newAccount(username, password, role));
    return {
      accounts,
      localUser: null,
      localSessionExpires: null,
      data: {
        config: { name: 'Madrasah Diniyah Takmiliyah', address: 'Alamat madrasah dapat diubah melalui Pengaturan', logo: '' },
        students: [],
        attendance: [],
        nextCode: 1
      }
    };
  }

  async function createInitialIfMissing(candidate) {
    if (useLocalStorage) {
      try {
        const existing = JSON.parse(localStorage.getItem(FALLBACK_KEY) || 'null');
        if (existing) return existing;
        localStorage.setItem(FALLBACK_KEY, JSON.stringify(candidate));
        return candidate;
      } catch {
        throw new Error('Browser memblokir penyimpanan aplikasi. Unduh file HTML lalu buka langsung di browser.');
      }
    }
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const objectStore = tx.objectStore(STORE);
      let stored;
      const request = objectStore.get(KEY);
      request.onsuccess = () => {
        stored = request.result;
        if (!stored) {
          objectStore.put(candidate, KEY);
          stored = candidate;
        }
      };
      request.onerror = () => reject(request.error);
      tx.oncomplete = () => resolve(stored);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  async function read() {
    let stored;
    if (!useLocalStorage) {
      try {
        const db = await openDb();
        stored = await new Promise((resolve, reject) => {
          const request = db.transaction(STORE).objectStore(STORE).get(KEY);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      } catch {
        useLocalStorage = true;
      }
    }
    if (useLocalStorage) {
      try {
        stored = JSON.parse(localStorage.getItem(FALLBACK_KEY) || 'null');
        if (stored) stored.accounts = stored.accounts.map(account => ({
          ...account,
          salt: account.salt instanceof Uint8Array ? account.salt : new Uint8Array(Array.isArray(account.salt) ? account.salt : Object.values(account.salt || {}))
        }));
      } catch {
        throw new Error('Penyimpanan browser tidak dapat dibaca. Coba buka file ini di Chrome, Edge, atau Firefox.');
      }
    }
    if (stored) {
      let migrated = false;
      stored.accounts = stored.accounts.map(account => {
        if (!account.hashAlgorithm) {
          account.hashAlgorithm = account.algorithm === 'SHA256-SALTED' ? account.algorithm : 'PBKDF2-SHA256';
          migrated = true;
        }
        if (account.algorithm) {
          delete account.algorithm;
          migrated = true;
        }
        return account;
      });
      if (migrated) await write(stored);
      return stored;
    }
    if (!initializing) {
      initializing = initialState()
        .then(createInitialIfMissing)
        .finally(() => { initializing = null; });
    }
    return initializing;
  }

  const witaNow = () => {
    const now = new Date();
    const parts = {};
    for (const part of new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Makassar',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(now)) parts[part.type] = part.value;
    return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}:${parts.second}`, iso: now.toISOString() };
  };

  async function localRequest(url, method = 'GET', body = {}) {
    const path = new URL(url, 'https://hadirsantri.invalid').pathname;
    const state = await read();
    const data = state.data;

    if (method === 'POST' && path === '/api/login') {
      const account = state.accounts.find(item => item.active && item.username.toLowerCase() === text(body.username, 70).toLowerCase());
      if (!account || !await verifyPassword(String(body.password || ''), account)) return fail(401, 'Username atau password salah.');
      state.localUser = cleanUser(account);
      state.localSessionExpires = Date.now() + 8 * 60 * 60 * 1000;
      await write(state);
      return reply(200, { user: state.localUser });
    }
    if (method === 'POST' && path === '/api/logout') {
      state.localUser = null;
      state.localSessionExpires = null;
      await write(state);
      return reply(200, { ok: true });
    }
    if (state.localUser && (!state.localSessionExpires || state.localSessionExpires < Date.now())) {
      state.localUser = null;
      state.localSessionExpires = null;
      await write(state);
    }
    if (!state.localUser) return fail(401, 'Silakan login terlebih dahulu.');
    const user = state.localUser;
    if (method === 'GET' && path === '/api/me') return reply(200, { user });
    if (method === 'GET' && path === '/api/data') {
      return reply(200, {
        user,
        config: data.config,
        students: data.students,
        attendance: data.attendance,
        users: user.role === 'admin' ? state.accounts.map(cleanUser) : []
      });
    }

    if (method === 'POST' && path === '/api/students') {
      const nis = text(body.nis, 40), name = text(body.name, 120);
      if (!nis || !name) return fail(400, 'NIS dan nama wajib diisi.');
      if (data.students.some(student => student.nis.toLowerCase() === nis.toLowerCase())) return fail(409, 'NIS sudah terdaftar.');
      const barcode = String(data.nextCode++).padStart(9, '0');
      const student = {
        id: uuid(), nis, name, kelas: text(body.kelas, 60),
        gender: text(body.gender, 20) || 'Laki-laki', parent: text(body.parent, 120),
        barcode, createdBy: user.username
      };
      data.students.push(student);
      await write(state);
      return reply(201, { student });
    }

    const studentMatch = path.match(/^\/api\/students\/([a-f0-9-]+)$/);
    if (studentMatch) {
      const student = data.students.find(item => item.id === studentMatch[1]);
      if (!student) return fail(404, 'Santri tidak ditemukan.');
      if (method === 'PUT') {
        const nis = text(body.nis, 40), name = text(body.name, 120);
        if (!nis || !name) return fail(400, 'NIS dan nama wajib diisi.');
        if (data.students.some(item => item.id !== student.id && item.nis.toLowerCase() === nis.toLowerCase())) return fail(409, 'NIS sudah terdaftar.');
        Object.assign(student, { nis, name, kelas: text(body.kelas, 60), gender: text(body.gender, 20) || 'Laki-laki', parent: text(body.parent, 120) });
        await write(state);
        return reply(200, { student });
      }
      if (method === 'DELETE') {
        if (user.role !== 'admin') return fail(403, 'Hanya admin yang diizinkan.');
        data.students = data.students.filter(item => item.id !== student.id);
        await write(state);
        return reply(200, { ok: true });
      }
    }

    if (method === 'POST' && path === '/api/attendance') {
      const code = text(body.code, 80).toUpperCase();
      const student = data.students.find(item => item.barcode === code || item.nis.toUpperCase() === code);
      if (!student) return fail(404, 'Barcode atau NIS tidak terdaftar.');
      const now = witaNow();
      if (data.attendance.some(item => item.studentId === student.id && item.date === now.date)) return fail(409, `${student.name} sudah tercatat hadir hari ini.`);
      const attendance = {
        id: uuid(), studentId: student.id, name: student.name, nis: student.nis,
        barcode: student.barcode, date: now.date, time: now.time, iso: now.iso,
        by: user.username, status: 'Hadir'
      };
      data.attendance.unshift(attendance);
      await write(state);
      return reply(201, { attendance, student });
    }

    if (method === 'POST' && path === '/api/config') {
      if (user.role !== 'admin') return fail(403, 'Hanya admin yang diizinkan.');
      const logo = typeof body.logo === 'string' && body.logo.length < 800000 &&
        /^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/=]+$/.test(body.logo) ? body.logo : '';
      data.config = {
        name: text(body.name, 130) || 'Madrasah Diniyah Takmiliyah',
        address: text(body.address, 250),
        logo
      };
      await write(state);
      return reply(200, { config: data.config });
    }

    if (method === 'POST' && path === '/api/account/self') {
      const account = state.accounts.find(item => item.id === user.id);
      if (!account || typeof body.currentPassword !== 'string' || account.hash !== await digest(body.currentPassword, account.salt)) return fail(403, 'Password lama salah.');
      const username = text(body.username, 70);
      if (username.length < 2) return fail(400, 'Username harus 2–70 karakter.');
      if (state.accounts.some(item => item.id !== account.id && item.username.toLowerCase() === username.toLowerCase())) return fail(409, 'Username sudah digunakan.');
      if (body.newPassword && (body.newPassword.length < 8 || body.newPassword.length > 128)) return fail(400, 'Password baru minimal 8 karakter.');
      account.username = username;
      if (body.newPassword) {
        account.salt = crypto.getRandomValues(new Uint8Array(16));
        Object.assign(account, await makePasswordHash(body.newPassword, account.salt));
      }
      state.localUser = cleanUser(account);
      await write(state);
      return reply(200, { user: state.localUser });
    }

    if (method === 'POST' && path === '/api/users') {
      if (user.role !== 'admin') return fail(403, 'Hanya admin yang diizinkan.');
      const username = text(body.username, 70);
      if (state.accounts.length >= 12) return fail(400, 'Batas 12 akun.');
      if (username.length < 2 || typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128) return fail(400, 'Username min. 2 dan password min. 8 karakter.');
      if (state.accounts.some(item => item.username.toLowerCase() === username.toLowerCase())) return fail(409, 'Username digunakan.');
      const account = await newAccount(username, body.password, body.role === 'admin' ? 'admin' : 'petugas');
      state.accounts.push(account);
      await write(state);
      return reply(201, { user: cleanUser(account) });
    }

    const userMatch = path.match(/^\/api\/users\/([a-f0-9-]+)$/);
    if (userMatch && method === 'DELETE') {
      if (user.role !== 'admin') return fail(403, 'Hanya admin yang diizinkan.');
      const account = state.accounts.find(item => item.id === userMatch[1]);
      if (!account) return fail(404, 'User tidak ditemukan.');
      if (account.id === user.id) return fail(403, 'Tidak dapat menghapus akun sendiri.');
      state.accounts = state.accounts.filter(item => item.id !== account.id);
      await write(state);
      return reply(200, { ok: true });
    }

    return fail(404, 'Endpoint tidak ditemukan.');
  }

  async function exportBackup() {
    const state = await read();
    return {
      format: 'hadirsantri-standalone-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      accounts: state.accounts.map(account => ({
        ...cleanUser(account),
        salt: Array.from(account.salt),
        hash: account.hash,
        hashAlgorithm: account.hashAlgorithm || 'PBKDF2-SHA256'
      })),
      data: state.data
    };
  }

  async function importBackup(backup) {
    if (!backup || backup.format !== 'hadirsantri-standalone-backup' || backup.version !== 1 ||
        !Array.isArray(backup.accounts) || !backup.accounts.length || backup.accounts.length > 12 ||
        !backup.data || typeof backup.data !== 'object' ||
        !backup.data.config || !Array.isArray(backup.data.students) || !Array.isArray(backup.data.attendance)) {
      throw new Error('File backup tidak valid atau formatnya tidak didukung.');
    }
    const accounts = backup.accounts.map(account => {
      const salt = Array.isArray(account.salt) ? new Uint8Array(account.salt) : null;
      const hashAlgorithm = account.hashAlgorithm || 'PBKDF2-SHA256';
      if (!account.id || !/^[a-f0-9]{64}$/i.test(account.hash || '') || !salt || salt.length !== 16 ||
          !['PBKDF2-SHA256', 'SHA256-SALTED'].includes(hashAlgorithm) ||
          typeof account.username !== 'string' || account.username.length < 2 ||
          !['admin', 'petugas'].includes(account.role)) {
        throw new Error('Data akun pada file backup tidak valid.');
      }
      return { id: account.id, username: account.username, role: account.role, active: account.active !== false, salt, hash: account.hash, hashAlgorithm };
    });
    if (!accounts.some(account => account.role === 'admin')) throw new Error('Backup harus memiliki setidaknya satu akun administrator.');
    const { config, students, attendance } = backup.data;
    if (typeof config.name !== 'string' || typeof config.address !== 'string' || typeof config.logo !== 'string' ||
        config.logo.length >= 800000 || (config.logo && !/^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/=]+$/.test(config.logo)) ||
        students.some(student => !student || typeof student.id !== 'string' || typeof student.nis !== 'string' ||
          typeof student.name !== 'string' || !student.name || !/^\d{9}$/.test(student.barcode || '')) ||
        attendance.some(entry => !entry || typeof entry.id !== 'string' || typeof entry.studentId !== 'string' ||
          typeof entry.name !== 'string' || typeof entry.nis !== 'string' || typeof entry.date !== 'string' ||
          typeof entry.time !== 'string' || typeof entry.by !== 'string' || typeof entry.status !== 'string')) {
      throw new Error('Data santri, absensi, atau pengaturan pada file backup tidak valid.');
    }
    if (new Set(students.map(student => student.id)).size !== students.length ||
        new Set(students.map(student => student.barcode)).size !== students.length) {
      throw new Error('File backup berisi NIS/barcode santri yang duplikat.');
    }
    const state = {
      accounts,
      localUser: null,
      localSessionExpires: null,
      data: {
        config: { name: config.name.slice(0, 130), address: config.address.slice(0, 250), logo: config.logo },
        students: backup.data.students,
        attendance: backup.data.attendance,
        nextCode: Number.isSafeInteger(backup.data.nextCode) && backup.data.nextCode > 0
          ? backup.data.nextCode
          : students.reduce((next, student) => Math.max(next, Number(student.barcode) + 1), 1)
      }
    };
    await write(state);
  }

  window.OfflineStore = {
    localRequest,
    exportBackup,
    importBackup,
    recordOnlineLogin: async () => {},
    recordOnlineData: async () => {},
    recordOnlineAccount: async () => {},
    sync: async () => ({ count: 0 }),
    pending: async () => 0
  };
})();
