'use strict';
const http=require('node:http'),fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const HOST=process.env.HOST||'127.0.0.1',PORT=Number(process.env.PORT||3000),ROOT=__dirname,DATAFILE=path.join(ROOT,'data','database.json');
const sessions=new Map(),failures=new Map();
const seed=[['ahmad hilmi','4hmad01#','admin'],['tari','T4ri02#','petugas'],['amrul','4mrul03#','petugas'],['icaq','ic404#','petugas']];
const hash=(pw,salt)=>crypto.scryptSync(pw,salt,64).toString('hex');
const newAccount=(username,password,role)=>{const salt=crypto.randomBytes(16).toString('hex');return{id:crypto.randomUUID(),username,role,salt,hash:hash(password,salt),active:true};};
let db;
async function load(){await fsp.mkdir(path.dirname(DATAFILE),{recursive:true});try{db=JSON.parse(await fsp.readFile(DATAFILE,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;db={config:{name:'Madrasah Diniyah Takmiliyah',address:'Alamat madrasah dapat diubah melalui Pengaturan',logo:''},users:seed.map(a=>newAccount(...a)),students:[],attendance:[],nextCode:1};await save();}}
let writing=Promise.resolve();function save(){const snapshot=JSON.stringify(db,null,2);writing=writing.catch(()=>{}).then(async()=>{const dst=DATAFILE+'.tmp';await fsp.writeFile(dst,snapshot,{mode:0o600});await fsp.rename(dst,DATAFILE);});return writing;}
const parts=(date=new Date())=>{const o={};for(const x of new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Makassar',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date))o[x.type]=x.value;return {date:`${o.year}-${o.month}-${o.day}`,time:`${o.hour}:${o.minute}:${o.second}`,iso:date.toISOString()};};
function send(res,status,body,headers={}){const json=JSON.stringify(body);res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});res.end(json);}
function error(res,status,message){send(res,status,{error:message});}
function cookies(req){const out={};for(const kv of (req.headers.cookie||'').split(';')){const [key,...val]=kv.trim().split('=');if(key)out[key]=val.join('=');}return out;}
function getSession(req){const sid=cookies(req).sid;if(!sid)return null;const s=sessions.get(sid);if(!s)return null;if(s.expires<Date.now()){sessions.delete(sid);return null;}const user=db.users.find(u=>u.id===s.userId&&u.active);return user||null;}
function cleanUser(u){return{id:u.id,username:u.username,role:u.role,active:u.active};}
const clean=s=>typeof s==='string'?s.trim():'';
const safeText=(s,max)=>clean(s).slice(0,max);
async function getBody(req){let size=0,chunks=[];for await(const c of req){size+=c.length;if(size>1_200_000)throw Object.assign(new Error('Data terlalu besar'),{status:413});chunks.push(c);}let b;try{b=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Object.assign(new Error('JSON tidak valid'),{status:400});}if(!b||typeof b!=='object'||Array.isArray(b))throw Object.assign(new Error('Format data tidak valid'),{status:400});return b;}
function requireAdmin(res,user){if(user.role!=='admin'){error(res,403,'Hanya admin yang diizinkan.');return false;}return true;}
function validPass(p){return typeof p==='string'&&p.length>=8&&p.length<=128;}
function validName(n){return typeof n==='string'&&n.trim().length>=2&&n.length<=70;}
async function api(req,res,u){const pathname=u.pathname,method=req.method;
  if(method==='POST'&&pathname==='/api/login'){
    const ip=req.socket.remoteAddress||'unknown',entry=failures.get(ip)||{count:0,until:0};if(entry.until>Date.now())return error(res,429,'Terlalu banyak percobaan. Coba kembali setelah beberapa saat.');
    const b=await getBody(req),user=db.users.find(a=>a.username.toLowerCase()===clean(b.username).toLowerCase()&&a.active);
    const ok=user&&typeof b.password==='string'&&crypto.timingSafeEqual(Buffer.from(user.hash,'hex'),Buffer.from(hash(b.password,user.salt),'hex'));
    if(!ok){entry.count++;if(entry.count>=6){entry.until=Date.now()+5*60*1000;entry.count=0;}failures.set(ip,entry);return error(res,401,'Username atau password salah.');}
    failures.delete(ip);const sid=crypto.randomBytes(32).toString('hex');sessions.set(sid,{userId:user.id,expires:Date.now()+8*3600*1000});send(res,200,{user:cleanUser(user)},{'Set-Cookie':`sid=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${req.socket.encrypted||req.headers['x-forwarded-proto']==='https'?'; Secure':''}`});return;
  }
  const user=getSession(req);if(!user)return error(res,401,'Silakan login terlebih dahulu.');
  if(method==='POST'&&pathname==='/api/logout'){sessions.delete(cookies(req).sid);send(res,200,{ok:true},{'Set-Cookie':'sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'});return;}
  if(method==='GET'&&pathname==='/api/me')return send(res,200,{user:cleanUser(user)});
  if(method==='GET'&&pathname==='/api/data')return send(res,200,{user:cleanUser(user),config:db.config,students:db.students,attendance:db.attendance,users:user.role==='admin'?db.users.map(cleanUser):[],nextCode:db.nextCode});
  if(method==='POST'&&pathname==='/api/students'){
    const b=await getBody(req),nis=safeText(b.nis,40),nama=safeText(b.name,120),kelas=safeText(b.kelas,60),gender=safeText(b.gender,20),parent=safeText(b.parent,120);
    if(!nis||!nama)return error(res,400,'NIS dan nama wajib diisi.');if(db.students.some(s=>s.nis.toLowerCase()===nis.toLowerCase()))return error(res,409,'NIS sudah terdaftar.');
    const id=crypto.randomUUID(),requestedBarcode=typeof b.barcode==='string'&&/^\d{9}$/.test(b.barcode)?b.barcode:'',barcode=requestedBarcode&&!db.students.some(s=>s.barcode===requestedBarcode)?requestedBarcode:String(db.nextCode++).padStart(9,'0');if(requestedBarcode===barcode)db.nextCode=Math.max(db.nextCode,Number(barcode)+1);const student={id,nis,name:nama,kelas,gender,parent,barcode,createdBy:user.username};db.students.push(student);await save();return send(res,201,{student});
  }
  const studentMatch=pathname.match(/^\/api\/students\/([a-f0-9-]+)$/);if(studentMatch){const st=db.students.find(x=>x.id===studentMatch[1]);if(!st)return error(res,404,'Santri tidak ditemukan.');if(method==='PUT'){const b=await getBody(req),nis=safeText(b.nis,40),name=safeText(b.name,120);if(!nis||!name)return error(res,400,'NIS dan nama wajib diisi.');if(db.students.some(x=>x.id!==st.id&&x.nis.toLowerCase()===nis.toLowerCase()))return error(res,409,'NIS sudah terdaftar.');Object.assign(st,{nis,name,kelas:safeText(b.kelas,60),gender:safeText(b.gender,20),parent:safeText(b.parent,120)});await save();return send(res,200,{student:st});}if(method==='DELETE'){if(!requireAdmin(res,user))return;db.students=db.students.filter(x=>x.id!==st.id);await save();return send(res,200,{ok:true});}}
  if(method==='POST'&&pathname==='/api/attendance'){
    const b=await getBody(req),code=clean(b.code).toUpperCase();const st=db.students.find(s=>s.barcode===code||s.nis.toUpperCase()===code);if(!st)return error(res,404,'Barcode atau NIS tidak terdaftar.');const now=parts();if(db.attendance.some(a=>a.studentId===st.id&&a.date===now.date))return error(res,409,`${st.name} sudah tercatat hadir hari ini.`);
    const a={id:crypto.randomUUID(),studentId:st.id,name:st.name,nis:st.nis,barcode:st.barcode,date:now.date,time:now.time,iso:now.iso,by:user.username,status:'Hadir'};db.attendance.unshift(a);await save();return send(res,201,{attendance:a,student:st});
  }
  if(method==='POST'&&pathname==='/api/config'){
    if(!requireAdmin(res,user))return;const b=await getBody(req);const logo=typeof b.logo==='string'&&b.logo.length<800_000&&/^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/=]+$/.test(b.logo)?b.logo:'';db.config={name:safeText(b.name,130)||'Madrasah Diniyah Takmiliyah',address:safeText(b.address,250),logo};await save();return send(res,200,{config:db.config});
  }
  if(method==='POST'&&pathname==='/api/account/self'){
    const b=await getBody(req);if(typeof b.currentPassword!=='string'||hash(b.currentPassword,user.salt)!==user.hash)return error(res,403,'Password lama salah.');const username=clean(b.username);if(!validName(username))return error(res,400,'Username harus 2–70 karakter.');if(db.users.some(x=>x.id!==user.id&&x.username.toLowerCase()===username.toLowerCase()))return error(res,409,'Username sudah digunakan.');if(b.newPassword&&!validPass(b.newPassword))return error(res,400,'Password baru minimal 8 karakter.');user.username=username;if(b.newPassword){user.salt=crypto.randomBytes(16).toString('hex');user.hash=hash(b.newPassword,user.salt);}await save();return send(res,200,{user:cleanUser(user)});
  }
  if(method==='POST'&&pathname==='/api/users'){
    if(!requireAdmin(res,user))return;const b=await getBody(req),username=clean(b.username),role=b.role==='admin'?'admin':'petugas';if(db.users.length>=12)return error(res,400,'Batas 12 akun.');if(!validName(username)||!validPass(b.password))return error(res,400,'Username min. 2 dan password min. 8 karakter.');if(db.users.some(x=>x.username.toLowerCase()===username.toLowerCase()))return error(res,409,'Username digunakan.');const u=newAccount(username,b.password,role);db.users.push(u);await save();return send(res,201,{user:cleanUser(u)});
  }
  const userMatch=pathname.match(/^\/api\/users\/([a-f0-9-]+)$/);if(userMatch&&method==='DELETE'){
    if(!requireAdmin(res,user))return;const target=db.users.find(x=>x.id===userMatch[1]);if(!target)return error(res,404,'User tidak ditemukan.');if(target.id===user.id)return error(res,403,'Tidak dapat menghapus akun sendiri.');db.users=db.users.filter(x=>x.id!==target.id);for(const [sid,s] of sessions)if(s.userId===target.id)sessions.delete(sid);await save();return send(res,200,{ok:true});
  }
  error(res,404,'Endpoint tidak ditemukan.');
}
const ctype={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.svg':'image/svg+xml; charset=utf-8','.webmanifest':'application/manifest+json; charset=utf-8'};
async function handle(req,res){try{const url=new URL(req.url,'http://localhost');if(url.pathname.startsWith('/api/')){if(!['GET','POST','PUT','DELETE'].includes(req.method))return error(res,405,'Metode tidak didukung.');if(req.method!=='GET'){const origin=req.headers.origin;if(origin){const host=req.headers.host||'';if(new URL(origin).host!==host)return error(res,403,'Origin tidak diizinkan.');}}return await api(req,res,url);}if(req.method!=='GET')return error(res,405,'Metode tidak diizinkan');const allow={'/':'index.html','/index.html':'index.html','/styles.css':'styles.css','/app.js':'app.js','/offline-store.js':'offline-store.js','/service-worker.js':'service-worker.js','/manifest.webmanifest':'manifest.webmanifest','/icon.svg':'icon.svg'};const name=allow[url.pathname];if(!name)return error(res,404,'Halaman tidak ditemukan');const file=path.join(ROOT,name);res.writeHead(200,{'Content-Type':ctype[path.extname(file)],'Cache-Control':url.pathname==='/service-worker.js'?'no-cache':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"});fs.createReadStream(file).pipe(res);}catch(e){console.error('[server]',e);if(!res.headersSent)error(res,e.status||500,e.status?e.message:'Kesalahan server.');}}
load().then(()=>http.createServer(handle).listen(PORT,HOST,()=>console.log(`Absensi siap: http://${HOST}:${PORT}`))).catch(e=>{console.error(e);process.exit(1)});
