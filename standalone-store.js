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

  const digest = async (password, salt) => {
    if (!crypto.subtle) throw new Error('Browser tidak mendukung login lokal yang aman. Buka file ini dengan browser modern.');
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 180000, hash: 'SHA-256' }, key, 256);
    return Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, '0')).join('');
  };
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
    return { id: uuid(), username, role, salt, hash: await digest(password, salt), active: true };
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
    if (stored) return stored;
    const state = await initialState();
    await write(state);
    return state;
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
    const path = new URL(url, location.href).pathname;
    const state = await read();
    const data = state.data;

    if (method === 'POST' && path === '/api/login') {
      const account = state.accounts.find(item => item.active && item.username.toLowerCase() === text(body.username, 70).toLowerCase());
      if (!account || account.hash !== await digest(String(body.password || ''), account.salt)) return fail(401, 'Username atau password salah.');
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
        account.hash = await digest(body.newPassword, account.salt);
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
        hash: account.hash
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
      if (!account.id || !/^[a-f0-9]{64}$/i.test(account.hash || '') || !salt || salt.length !== 16 ||
          typeof account.username !== 'string' || account.username.length < 2 ||
          !['admin', 'petugas'].includes(account.role)) {
        throw new Error('Data akun pada file backup tidak valid.');
      }
      return { id: account.id, username: account.username, role: account.role, active: account.active !== false, salt, hash: account.hash };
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
