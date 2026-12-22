'use strict';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const state={user:null,config:null,students:[],attendance:[],users:[],page:'dashboard',camera:null,running:false,busy:false,lastScan:'',lastScanAt:0};
const titles={dashboard:['Dashboard Kehadiran','Pantau kegiatan dan presensi santri setiap hari.'],scan:['Pemindai Barcode','Scan kartu santri untuk mencatat waktu kehadiran.'],students:['Data Santri','Kelola identitas, kode unik, dan kartu barcode.'],attendance:['Rekap Absensi','Lihat daftar hadir beserta tanggal dan waktu.'],settings:['Pengaturan Sistem','Sesuaikan identitas lembaga dan kelola akses pengguna.']};
let serverReachable=true;
const witaDate=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Makassar',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function today(){const p={};for(const a of new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Makassar',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()))p[a.type]=a.value;return `${p.year}-${p.month}-${p.day}`;}
function clock(){const d=new Date();$('live-clock').textContent=new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Makassar',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(d)+' WITA';$('date-chip').textContent=new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Makassar',day:'numeric',month:'long',year:'numeric'}).format(d);}
let toastTimer;function toast(message){$('toast').textContent=message;$('toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.display='none',3400);}
async function request(url,method='GET',body){
  if(window.STANDALONE_OFFLINE)return standaloneFetch(url,method,body);
  const options={method,headers:body?{'Content-Type':'application/json'}:{},credentials:'same-origin',body:body?JSON.stringify(body):undefined};
  let res;
  if(navigator.onLine&&url!=='/api/login'&&url!=='/api/logout'&&await OfflineStore.pending()){
    const synced=await OfflineStore.sync(item=>fetch(item.url,{method:item.method,headers:item.body?{'Content-Type':'application/json'}:{},credentials:'same-origin',body:item.body?JSON.stringify(item.body):undefined}));
    if(synced.pending){serverReachable=Boolean(synced.error);return offlineResponse(url,method,body);}
  }
  async function standaloneFetch(url,method,body){
    const result=await OfflineStore.localRequest(url,method,body);
    if(result.status<200||result.status>=300)throw Error(result.body.error||'Permintaan gagal');
    return result.body;
  }
  try{
    res=await fetch(url,options);
  }catch(error){
    if(!(error instanceof TypeError))throw error;
    serverReachable=false;
    return offlineResponse(url,method,body);
  }
  serverReachable=true;
  let json;try{json=await res.json();}catch{throw Error('Server tidak memberi respons JSON.');}
  if(!res.ok){if(res.status===401&&url!=='/api/login')showLogin();throw Error(json.error||'Permintaan gagal');}
  if(url==='/api/login')await OfflineStore.recordOnlineLogin(body.username,body.password,json.user);
  if(url==='/api/data')await OfflineStore.recordOnlineData(json);
  if(url==='/api/account/self')await OfflineStore.recordOnlineAccount(json.user.username,body.newPassword||body.currentPassword,json.user);
  if(url==='/api/logout')await OfflineStore.localRequest(url,method,body);
  updateConnectionStatus();
  return json;
}
async function offlineResponse(url,method,body){
  const result=await OfflineStore.localRequest(url,method,body);
  if(result.status===401&&url!=='/api/login')showLogin();
  if(result.status<200||result.status>=300)throw Error(result.body.error||'Permintaan gagal');
  updateConnectionStatus();
  return result.body;
}
async function updateConnectionStatus(){
  const el=$('connection-status');if(!el)return;
  if(window.STANDALONE_OFFLINE){el.classList.remove('offline','pending');el.classList.add('standalone');el.textContent='Mandiri · tersimpan di perangkat';return;}
  const pending=await OfflineStore.pending();
  const online=navigator.onLine&&serverReachable;
  el.classList.toggle('offline',!online);
  el.classList.toggle('pending',pending>0);
  el.textContent=!online?`Offline · ${pending} perubahan tersimpan`:pending?`Online · ${pending} perubahan menunggu sinkronisasi`:'Online · data tersinkron';
}
async function syncPending(){
  if(window.STANDALONE_OFFLINE)return updateConnectionStatus();
  if(!navigator.onLine)return updateConnectionStatus();
  const result=await OfflineStore.sync(item=>fetch(item.url,{method:item.method,headers:item.body?{'Content-Type':'application/json'}:{},credentials:'same-origin',body:item.body?JSON.stringify(item.body):undefined}));
  if(result.pending)serverReachable=Boolean(result.error);
  else serverReachable=true;
  await updateConnectionStatus();
  if(result.error)toast(result.error);
  if(result.count&&result.pending===0&&state.user){await refresh();toast(`${result.count} perubahan offline berhasil disinkronkan.`);}
}
async function refresh(){const x=await request('/api/data');Object.assign(state,{user:x.user,config:x.config,students:x.students,attendance:x.attendance,users:x.users});$('user-label').textContent=x.user.username;$('role-label').textContent=x.user.role==='admin'?'Administrator':'Petugas';$('school-name-mini').textContent=x.config.name;const brand=document.querySelector('.sidebar .badge-logo');if(brand)brand.innerHTML=x.config.logo?`<img alt="Logo" src="${x.config.logo}">`:'۞';document.querySelectorAll('.admin-only').forEach(el=>el.hidden=x.user.role!=='admin');document.querySelectorAll('.standalone-only').forEach(el=>el.hidden=!window.STANDALONE_OFFLINE);render();}
function showLogin(){$('login-screen').hidden=false;$('app').hidden=true;stopCamera();state.user=null;}
async function showApp(){$('login-screen').hidden=true;$('app').hidden=false;await refresh();navigate('dashboard');}
function navigate(page){if(!titles[page])return;if(state.page==='scan'&&page!=='scan')stopCamera();state.page=page;document.querySelectorAll('.page').forEach(el=>el.hidden=el.id!==`page-${page}`);document.querySelectorAll('.nav').forEach(e=>e.classList.toggle('active',e.dataset.page===page));$('page-title').textContent=titles[page][0];$('page-sub').textContent=titles[page][1];$('crumb-page').textContent=titles[page][0];document.querySelector('.sidebar').classList.remove('open');render();if(page==='scan')$('scan-code').focus();}
function render(){if(!state.user)return;({dashboard:renderDashboard,students:renderStudents,attendance:renderAttendance,settings:renderSettings,scan:()=>{}}[state.page])();}
function renderDashboard(){const now=today(),present=new Set(state.attendance.filter(a=>a.date===now&&state.students.some(s=>s.id===a.studentId)).map(a=>a.studentId));$('stat-students').textContent=state.students.length;$('stat-present').textContent=present.size;$('stat-missing').textContent=Math.max(0,state.students.length-present.size);$('stat-rate').textContent=state.students.length?Math.round(present.size/state.students.length*100)+'%':'0%';$('recent-list').innerHTML=state.attendance.slice(0,7).map(a=>`<div class="recent-item"><span class="initial">${esc(a.name.slice(0,1).toUpperCase())}</span><div><strong>${esc(a.name)}</strong><small>${esc(a.date)} · ${esc(a.nis)} · oleh ${esc(a.by)}</small></div><b>${esc(a.time)}</b></div>`).join('')||'<div class="empty">Belum ada data kehadiran.</div>';}
function renderStudents(){const q=$('search-student').value.trim().toLowerCase();const list=state.students.filter(s=>[s.name,s.nis,s.kelas,s.barcode].some(x=>(x||'').toLowerCase().includes(q)));$('student-total').textContent=`${list.length} / ${state.students.length} santri`;$('student-table').innerHTML=list.map(st=>`<tr><td><b>${esc(st.nis)}</b></td><td>${esc(st.name)}</td><td>${esc(st.kelas||'–')}</td><td><code>${esc(st.barcode)}</code></td><td><div class="row-buttons"><button class="outline" data-card="${st.id}">▣ Kartu</button><button class="outline" data-edit="${st.id}">Edit</button>${state.user.role==='admin'?`<button class="danger" data-delete="${st.id}">Hapus</button>`:''}</div></td></tr>`).join('')||'<tr><td class="empty" colspan="5">Santri belum tersedia atau tidak ditemukan.</td></tr>';}
function attendanceFiltered(){const date=$('filter-date').value;return state.attendance.filter(a=>!date||a.date===date);}
function renderAttendance(){const rows=attendanceFiltered();$('attendance-total').textContent=rows.length+' catatan';$('attendance-table').innerHTML=rows.map(a=>`<tr><td>${esc(a.date)}</td><td>${esc(a.time)}</td><td>${esc(a.nis)}</td><td><b>${esc(a.name)}</b></td><td><span class="status">${esc(a.status)}</span></td><td>${esc(a.by)}</td></tr>`).join('')||'<tr><td colspan="6" class="empty">Belum ada absensi untuk tanggal tersebut.</td></tr>';}
function renderLogoPreview(){$('logo-preview').innerHTML=state.config.logo?`<img alt="Logo lembaga" src="${state.config.logo}">`:'Belum ada logo';}function renderSettings(){$('self-name').value=state.user.username;$('config-name').value=state.config.name;$('config-address').value=state.config.address;renderLogoPreview();$('user-list').innerHTML=state.users.map(u=>`<div class="users-row"><div><b>${esc(u.username)}</b><small>${u.role==='admin'?'Administrator':'Petugas'}</small></div>${u.id===state.user.id?'<small>Akun saya</small>':`<button class="danger" data-remove-user="${u.id}">Hapus</button>`}</div>`).join('');}
// Code 39, digits only: quiet zones, start/stop sentinel, 9 elements per symbology character.
const CODE39={
'0':'nnnwwnwnn','1':'wnnwnnnnw','2':'nnwwnnnnw','3':'wnwwnnnnn','4':'nnnwwnnnw',
'5':'wnnwwnnnn','6':'nnwwwnnnn','7':'nnnwnnwnw','8':'wnnwnnwnn','9':'nnwwnnwnn','*':'nwnnwnwnn'
};
function barcodeSvg(number){if(!/^\d{9}$/.test(number))throw Error('Format barcode tidak valid');const bits='*'+number+'*',rects=[];let x=24;for(const ch of bits){let bar=true;for(const el of CODE39[ch]){const w=el==='w'?6:2;if(bar)rects.push(`<rect x="${x}" y="10" width="${w}" height="80" fill="#111"/>`);x+=w;bar=!bar;}x+=2;}return`<svg viewBox="0 0 ${x+24} 100" role="img" aria-label="Barcode ${number}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="white"/>${rects.join('')}</svg>`;}
function decodeCode39Line(imageData,width,y){
  const row=y*width,runs=[];let dark=false,length=0,min=255,max=0;
  for(let x=0;x<width;x++){const i=(y*width+x)*4,luma=Math.round(.299*imageData[i]+.587*imageData[i+1]+.114*imageData[i+2]);min=Math.min(min,luma);max=Math.max(max,luma);}
  if(max-min<45)return null;
  const threshold=min+(max-min)*.48;
  for(let x=0;x<width;x++){const i=row*4+x*4,luma=.299*imageData[i]+.587*imageData[i+1]+.114*imageData[i+2],isDark=luma<threshold;if(isDark===dark)length++;else{runs.push({dark,width:length});dark=isDark;length=1;}}
  runs.push({dark,width:length});
  while(runs.length&&!runs[0].dark)runs.shift();
  while(runs.length&&!runs[runs.length-1].dark)runs.pop();
  const patterns=Object.entries(CODE39),decoded=[];
  for(let offset=0;offset+8<runs.length;){
    const widths=runs.slice(offset,offset+9).map(run=>run.width);
    if(widths.length<9||runs.slice(offset,offset+9).some((run,index)=>run.dark!==(index%2===0)))return null;
    const sorted=[...widths].sort((a,b)=>a-b),thresholdWidth=(sorted[5]+sorted[6])/2;
    const pattern=widths.map(value=>value>thresholdWidth?'w':'n').join('');
    const character=patterns.find(([,value])=>value===pattern)?.[0];
    if(!character)return null;
    decoded.push(character);
    offset+=9;
    if(offset<runs.length&&!runs[offset].dark)offset++;
    else if(offset<runs.length)return null;
    if(decoded.length>20)return null;
  }
  const value=decoded.join('');
  return /^\*\d{9}\*$/.test(value)?value.slice(1,-1):null;
}
async function decodeCode39Image(file){
  const bitmap=await openBarcodeImage(file);
  try{
    const scale=Math.min(1,1600/bitmap.width),width=Math.max(1,Math.round(bitmap.width*scale)),height=Math.max(1,Math.round(bitmap.height*scale)),canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    const context=canvas.getContext('2d',{willReadFrequently:true});
    if(bitmap.draw)bitmap.draw(context);else context.drawImage(bitmap,0,0,width,height);
    const pixels=context.getImageData(0,0,width,height).data;
    for(let percent=25;percent<=75;percent+=5){const value=decodeCode39Line(pixels,width,Math.round(height*percent/100));if(value)return value;}
    return null;
  }finally{bitmap.close?.();}
}
async function openBarcodeImage(file){
  if(typeof createImageBitmap==='function'){
    try{return await createImageBitmap(file);}catch{}
  }
  const url=URL.createObjectURL(file),image=new Image();
  try{
    await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('Foto tidak dapat dibaca'));image.src=url;});
    return{width:image.naturalWidth,height:image.naturalHeight,draw:context=>context.drawImage(image,0,0),close:()=>URL.revokeObjectURL(url)};
  }catch{URL.revokeObjectURL(url);throw Error('Foto barcode tidak dapat dibuka. Coba ambil foto lagi.');}
}
async function captureBarcode(file){
  if(!file)return;
  const hint=$('camera-hint');hint.textContent='Membaca foto barcode…';
  try{
    let value=null;
    if('BarcodeDetector'in window){
      try{
        const formats=await BarcodeDetector.getSupportedFormats();
        if(formats.includes('code_39')){const bitmap=await openBarcodeImage(file);try{const found=await new BarcodeDetector({formats:['code_39']}).detect(bitmap);if(found.length)value=found[0].rawValue.trim().replace(/^\*|\*$/g,'');}finally{bitmap.close?.();}}
      }catch{}
    }
    if(!value)value=await decodeCode39Image(file);
    if(!value)throw Error('Barcode belum terbaca. Pastikan seluruh barcode terlihat, fokus, cukup terang, dan tidak miring; coba foto ulang.');
    hint.textContent=`Barcode terbaca: ${value}`;
    await markPresent(value);
  }catch(error){hint.textContent='Foto barcode belum terbaca';toast(error.message);}
  finally{$('barcode-photo').value='';}
}
function studentModal(s){$('student-dialog-title').textContent=s?'Edit Santri':'Tambah Santri';$('student-id').value=s?.id||'';for(const [id,v] of [['s-nis',s?.nis||''],['s-name',s?.name||''],['s-kelas',s?.kelas||''],['s-gender',s?.gender||'Laki-laki'],['s-parent',s?.parent||'']])$(id).value=v;$('dialog-student').showModal();}
function cardModal(s){$('print-card').innerHTML=`<div class="card-headline">${state.config.logo?`<img alt="Logo" src="${state.config.logo}">`:''}<div><strong>${esc(state.config.name)}</strong><span>KARTU ABSENSI SANTRI</span></div></div><div class="divider"></div><h3>${esc(s.name)}</h3><small>NIS ${esc(s.nis)} · Kelas ${esc(s.kelas||'–')}</small>${barcodeSvg(s.barcode)}<b class="barcode-number">${esc(s.barcode)}</b><p>Scan barcode ini untuk mencatat kedatangan.</p>`;$('dialog-card').showModal();}
async function markPresent(code){const val=String(code||'').trim();if(!val||state.busy)return;state.busy=true;try{const res=await request('/api/attendance','POST',{code:val});$('scan-result').className='scan-result success';$('scan-result').innerHTML=`<span class="big-check">✓</span><b>Berhasil! ${esc(res.student.name)}</b><p>NIS ${esc(res.student.nis)} · ${esc(res.attendance.date)} · ${esc(res.attendance.time)} WITA</p>`;$('scan-code').value='';toast(`Hadir tercatat: ${res.student.name}`);await refresh();}catch(e){$('scan-result').className='scan-result error';$('scan-result').innerHTML=`<span class="big-check">!</span><b>Tidak dapat mencatat</b><p>${esc(e.message)}</p>`;toast(e.message);}finally{state.busy=false;$('scan-code').focus();}}
function cameraErrorMessage(error){if(location.protocol==='file:'||!window.isSecureContext)return'Browser memblokir kamera langsung pada file lokal. Gunakan tombol Foto Barcode untuk membuka kamera HP.';if(error?.name==='NotAllowedError'||error?.name==='PermissionDeniedError')return'Izin kamera ditolak. Izinkan kamera untuk browser ini di Pengaturan Android, lalu coba lagi atau gunakan Foto Barcode.';if(error?.name==='NotFoundError'||error?.name==='DevicesNotFoundError')return'Kamera tidak ditemukan. Gunakan Foto Barcode atau scanner USB.';if(error?.name==='NotReadableError'||error?.name==='TrackStartError')return'Kamera sedang dipakai aplikasi lain. Tutup aplikasi kamera lain lalu coba kembali.';return`Kamera gagal dibuka (${error?.name||'error'}). Coba Foto Barcode atau periksa izin kamera browser.`;}
async function startCamera(){if(state.running)return;if(!navigator.mediaDevices?.getUserMedia||!('BarcodeDetector'in window)){toast('Kamera langsung tidak didukung pada halaman ini. Gunakan tombol Foto Barcode untuk scan dengan kamera HP.');return;}try{const formats=await BarcodeDetector.getSupportedFormats();if(!formats.includes('code_39')){toast('Browser tidak mendukung Code 39 langsung. Gunakan Foto Barcode atau scanner USB.');return;}const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});state.camera=stream;$('camera-video').srcObject=stream;await $('camera-video').play();state.running=true;$('camera-hint').textContent='Arahkan barcode ke kotak pemindai';const detector=new BarcodeDetector({formats:['code_39']});let last=0;async function frame(t){if(!state.running)return;if(t-last>450){last=t;try{const found=await detector.detect($('camera-video'));if(found.length){const value=found[0].rawValue.trim();if(value!==state.lastScan||Date.now()-state.lastScanAt>2500){state.lastScan=value;state.lastScanAt=Date.now();await markPresent(value);}}}catch{/* frame belum siap */}}if(state.running)requestAnimationFrame(frame);}requestAnimationFrame(frame);}catch(error){stopCamera();toast(cameraErrorMessage(error));}}
function stopCamera(){state.running=false;if(state.camera){state.camera.getTracks().forEach(track=>track.stop());state.camera=null;}$('camera-video').srcObject=null;$('camera-hint').textContent='Kamera belum aktif';}
function csvDownload(){const list=attendanceFiltered();const table=[['Tanggal','Jam WITA','NIS','Nama','Status','Petugas'],...list.map(a=>[a.date,a.time,a.nis,a.name,a.status,a.by])];const csv=table.map(row=>row.map(x=>{let t=String(x??'');if(/^[=+\-@\t\r]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"';}).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='Rekap_Absensi_Santri.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function backupExport(){try{const data=await OfflineStore.exportBackup();const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=`HadirSantri_Backup_${today()}.json`;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Backup berhasil diunduh. Simpan file dengan aman.');}catch(error){toast(error.message);}}
async function backupImport(file){if(!file)return;if(file.size>20_000_000){toast('Ukuran file backup maksimal 20 MB.');return;}if(!confirm('Pemulihan akan mengganti semua data lokal, termasuk akun. Lanjutkan?'))return;try{const backup=JSON.parse(await file.text());await OfflineStore.importBackup(backup);$('backup-import-file').value='';$('login-error').textContent='';showLogin();toast('Backup dipulihkan. Masuk dengan akun dari file backup.');}catch(error){toast(error.message||'File backup tidak dapat dibaca.');}}
function bind(){document.querySelectorAll('[data-page]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.page)));$('toggle-menu').addEventListener('click',()=>document.querySelector('.sidebar').classList.toggle('open'));$('login-form').addEventListener('submit',async e=>{e.preventDefault();$('login-error').textContent='';try{await request('/api/login','POST',{username:$('login-user').value,password:$('login-pass').value});$('login-pass').value='';await showApp();}catch(err){$('login-error').textContent=err.message;}});$('logout').addEventListener('click',async()=>{try{await request('/api/logout','POST',{});}catch{}showLogin();});$('backup-export').addEventListener('click',backupExport);$('backup-import-button').addEventListener('click',()=>$('backup-import-file').click());$('backup-import-file').addEventListener('change',e=>backupImport(e.target.files?.[0]));$('add-student').addEventListener('click',()=>studentModal(null));for(const id of ['close-student','cancel-student'])$(id).addEventListener('click',()=>$('dialog-student').close());$('student-form').addEventListener('submit',async e=>{e.preventDefault();const id=$('student-id').value,payload={nis:$('s-nis').value,name:$('s-name').value,kelas:$('s-kelas').value,gender:$('s-gender').value,parent:$('s-parent').value};try{const r=await request(id?'/api/students/'+id:'/api/students',id?'PUT':'POST',payload);$('dialog-student').close();await refresh();toast('Data santri tersimpan.');if(!id)cardModal(r.student);}catch(err){toast(err.message);}});$('student-table').addEventListener('click',async e=>{const btn=e.target.closest('button');if(!btn)return;const id=btn.dataset.card||btn.dataset.edit||btn.dataset.delete,st=state.students.find(s=>s.id===id);if(!st)return;if(btn.dataset.card)cardModal(st);else if(btn.dataset.edit)studentModal(st);else if(btn.dataset.delete&&confirm(`Hapus ${st.name}? Riwayat absensi sebelumnya dipertahankan.`)){try{await request('/api/students/'+id,'DELETE');await refresh();toast('Santri dihapus.');}catch(err){toast(err.message);}}});for(const id of ['close-card','close-card-2'])$(id).addEventListener('click',()=>$('dialog-card').close());$('print-barcode').addEventListener('click',()=>window.print());$('search-student').addEventListener('input',renderStudents);$('filter-date').addEventListener('change',renderAttendance);$('show-all').addEventListener('click',()=>{$('filter-date').value='';renderAttendance();});$('export-csv').addEventListener('click',csvDownload);$('scan-form').addEventListener('submit',e=>{e.preventDefault();markPresent($('scan-code').value);});$('start-camera').addEventListener('click',startCamera);$('capture-barcode').addEventListener('click',()=>$('barcode-photo').click());$('barcode-photo').addEventListener('change',e=>captureBarcode(e.target.files?.[0]));$('stop-camera').addEventListener('click',stopCamera);
$('config-form').addEventListener('submit',async e=>{e.preventDefault();try{await request('/api/config','POST',{name:$('config-name').value,address:$('config-address').value,logo:state.config.logo});await refresh();toast('Identitas madrasah diperbarui.');}catch(err){toast(err.message);}});$('config-logo').addEventListener('change',async e=>{const f=e.target.files?.[0];if(!f)return;if(!['image/png','image/jpeg'].includes(f.type)||f.size>450000){toast('Logo harus JPG/PNG maks. 450KB');return;}const r=new FileReader();r.onload=()=>{state.config.logo=r.result;renderLogoPreview();toast('Logo dipilih. Klik Simpan Pengaturan.');};r.readAsDataURL(f);});$('clear-logo').addEventListener('click',()=>{state.config.logo='';renderLogoPreview();toast('Klik Simpan Pengaturan untuk menyimpan perubahan.');});$('self-form').addEventListener('submit',async e=>{e.preventDefault();try{await request('/api/account/self','POST',{username:$('self-name').value,currentPassword:$('self-old').value,newPassword:$('self-new').value});$('self-old').value='';$('self-new').value='';await refresh();toast('Akun diperbarui.');}catch(err){toast(err.message);}});$('add-user-form').addEventListener('submit',async e=>{e.preventDefault();try{await request('/api/users','POST',{username:$('new-user').value,password:$('new-pass').value,role:$('new-role').value});$('add-user-form').reset();await refresh();toast('Akun ditambahkan.');}catch(err){toast(err.message);}});$('user-list').addEventListener('click',async e=>{const btn=e.target.closest('[data-remove-user]');if(!btn)return;const u=state.users.find(x=>x.id===btn.dataset.removeUser);if(!u||!confirm(`Hapus akun ${u.username}?`))return;try{await request('/api/users/'+u.id,'DELETE');await refresh();toast('Akun dihapus.');}catch(err){toast(err.message);}});}
bind();clock();setInterval(clock,1000);updateConnectionStatus();document.querySelector('.standalone-login-hint').hidden=!window.STANDALONE_OFFLINE;if(!window.STANDALONE_OFFLINE&&'serviceWorker'in navigator)navigator.serviceWorker.register('/service-worker.js').catch(()=>{});window.addEventListener('online',()=>{serverReachable=true;syncPending();});window.addEventListener('offline',updateConnectionStatus);request('/api/me').then(showApp).catch(error=>{showLogin();if(window.STANDALONE_OFFLINE&&error.message!=='Silakan login terlebih dahulu.')$('login-error').textContent=error.message;});
