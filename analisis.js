/* Mesin analisis kesesuaian NPHD & BAST. Berbasis aturan, berjalan di browser (tanpa AI, tanpa kirim data).
   Status: ok = sesuai, fail = tidak sesuai / tidak ditemukan, warn = perlu dicek manual, na = tidak berlaku */
(function (root) {
  const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const ANGKA = { nol: 0, satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9 };
  const KATA = Object.keys(ANGKA).concat(['sepuluh', 'sebelas', 'belas', 'puluh', 'seratus', 'ratus', 'seribu', 'ribu']);
  const flat = s => (s || '').replace(/[“”„]/g, '"').replace(/[‘’`]/g, "'").replace(/\s+/g, ' ').trim();

  function lev(a, b) {
    let p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const c = [i];
      for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      p = c;
    }
    return p[b.length];
  }
  // cocokkan kata dengan daftar, toleran satu huruf salah baca OCR
  function mirip(w, daftar) {
    w = w.toLowerCase().replace(/[^a-z]/g, '');
    if (!w) return null;
    const e = daftar.find(x => x.toLowerCase() === w);
    if (e) return e;
    if (w.length < 4) return null;
    const k = daftar.filter(x => x.length >= 4 && lev(w, x.toLowerCase()) === 1);
    return k.length === 1 ? k[0] : null;
  }
  const bacaHari = w => /^(jum'?at)$/i.test(w) ? 'Jumat' : /^ahad$/i.test(w) ? 'Minggu' : mirip(w, HARI);
  const bacaBulan = w => /^(nopember)$/i.test(w) ? 'November' : /^(pebruari)$/i.test(w) ? 'Februari' : mirip(w, BULAN);

  function kataKeAngka(ws) {
    let total = 0, cur = 0;
    for (const w of ws) {
      if (w in ANGKA) cur += ANGKA[w];
      else if (w === 'sepuluh') cur += 10;
      else if (w === 'sebelas') cur += 11;
      else if (w === 'belas') cur += 10;
      else if (w === 'puluh') cur = Math.floor(cur / 100) * 100 + (cur % 100) * 10;
      else if (w === 'seratus') cur += 100;
      else if (w === 'ratus') cur *= 100;
      else if (w === 'seribu') { total += 1000; }
      else if (w === 'ribu') { total += cur * 1000; cur = 0; }
    }
    return total + cur;
  }
  const pecah = s => s.replace(/(dua|tiga|empat|lima|enam|tujuh|delapan|sembilan)(puluh|belas|ribu)/gi, '$1 $2').replace(/[()\-–,.:;/"]/g, ' ').split(/\s+/).filter(Boolean);
  // baca bilangan di awal deretan kata: angka dan/atau huruf
  function bacaBilangan(ws, i, maks) {
    let digit = null, kata = [];
    for (; i < ws.length; i++) {
      const w = ws[i];
      if (/^(tanggal|tgl|bulan|tahun|ke)$/i.test(w)) { if (digit !== null || kata.length) break; continue; }
      if (/^\d+$/.test(w)) { if (digit !== null || +w > maks) break; digit = +w; continue; }
      const k = mirip(w, KATA);
      if (!k) break;
      kata.push(k);
    }
    const huruf = kata.length ? kataKeAngka(kata) : null;
    return { nilai: digit !== null ? digit : huruf, digit, huruf, i };
  }
  const tglValid = (d, m, y) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCDate() === d && x.getUTCMonth() === m - 1; };
  const iso = (d, m, y) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const hariDari = s => { const [y, m, d] = s.split('-').map(Number); return HARI[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]; };
  const tglIndo = s => { const [y, m, d] = s.split('-').map(Number); return `${d} ${BULAN[m - 1]} ${y}`; };

  // Baca "[Hari] [tanggal] N [bulan] B [tahun] Y (dd-mm-yyyy)" mulai dari awal teks
  function bacaTanggal(s) {
    const ws = pecah(s.replace(/\(\s*\d{1,2}\s*[-\/.–]\s*\d{1,2}\s*[-\/.–]\s*\d{4}\s*\)/g, ' '));
    const h = ws.length ? bacaHari(ws[0]) : null;
    const a = bacaBilangan(ws, h ? 1 : 0, 99);
    let i = a.i;
    while (i < ws.length && /^bulan$/i.test(ws[i])) i++;
    const b = i < ws.length ? bacaBulan(ws[i]) : null;
    const out = { hari: h, iso: null, masalah: [] };
    if (a.nilai === null || !b) return out;
    const y = bacaBilangan(ws, i + 1, 9999), m = BULAN.indexOf(b) + 1;
    if (y.nilai === null || y.nilai < 1990 || y.nilai > 2100) return out;
    if (!tglValid(a.nilai, m, y.nilai)) { out.masalah.push(`Tanggal ${a.nilai} ${b} ${y.nilai} tidak ada di kalender.`); return out; }
    out.iso = iso(a.nilai, m, y.nilai);
    if (a.digit !== null && a.huruf !== null && a.digit !== a.huruf) out.masalah.push(`Tanggal dalam angka (${a.digit}) berbeda dengan huruf (${a.huruf}).`);
    if (y.digit !== null && y.huruf !== null && y.digit !== y.huruf) out.masalah.push(`Tahun dalam angka (${y.digit}) berbeda dengan huruf (${y.huruf}).`);
    const k = s.slice(0, 230).match(/\(\s*(\d{1,2})\s*[-\/.–]\s*(\d{1,2})\s*[-\/.–]\s*(\d{4})\s*\)/);
    if (k && tglValid(+k[1], +k[2], +k[3]) && iso(+k[1], +k[2], +k[3]) !== out.iso)
      out.masalah.push(`Tanggal dalam huruf (${tglIndo(out.iso)}) berbeda dengan angka di dalam kurung (${k[1]}-${k[2]}-${k[3]}).`);
    return out;
  }

  // Tanggal utama dokumen + semua pasangan hari-tanggal lain
  function cariTanggal(teks) {
    const t = flat(teks);
    let utama = null;
    const m = t.match(/\bhari\s+ini\b[\s,:]*/i);
    if (m) {
      const s = t.slice(m.index + m[0].length, m.index + m[0].length + 260);
      utama = bacaTanggal(s);
      utama.kutipan = t.slice(m.index, m.index + 130);
      utama.sumber = 'pembuka';
    }
    const lain = [];
    for (const x of t.matchAll(/\b(senin|selasa|rabu|kamis|jum'?at|sabtu|minggu|ahad)\b/gi)) {
      const r = bacaTanggal(t.slice(x.index, x.index + 260));
      if (r.iso || r.masalah.length) { r.kutipan = t.slice(x.index, x.index + 90); lain.push(r); }
    }
    if ((!utama || (!utama.iso && !utama.masalah.length)) && lain.length) utama = Object.assign({}, lain[0], { sumber: 'isi' });
    if (!utama || (!utama.iso && !utama.masalah.length)) {
      // cadangan: "Tempat, 27 Juli 2026" di blok tanda tangan
      const c = [...t.matchAll(new RegExp(`\\b[A-Z][A-Za-z]+\\s*,\\s*(?:tanggal\\s*)?(\\d{1,2}\\s+(?:${BULAN.join('|')})\\s+\\d{4})`, 'gi'))].pop();
      if (c) { const r = bacaTanggal(c[1]); if (r.iso) utama = Object.assign(r, { hari: utama && utama.hari, kutipan: c[0], sumber: 'tanda tangan' }); }
    }
    return { utama: utama || { hari: null, iso: null, masalah: [], kutipan: '' }, lain };
  }

  // ---------------------------------------------------------------- para pihak
  const kecil = / (Dan|Di|Pada|Untuk|Yang|Dari) /g;
  const rapiNama = s => {
    s = (s || '').replace(/\.\s+(?=(?:Kabupaten|Kota|Provinsi)\b)/gi, ' ').replace(/^[\s,.;:"'(\-–]+|[\s,.;:"'(\-–]+$/g, '');
    return s && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s(\/.\-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(kecil, x => x.toLowerCase()) : s;
  };
  const JAB = /^(?:(?:plt|plh|pj)\.?\s*)?(?:kepala|ketua|komandan|direktur utama|direktur|rektor|pimpinan|sekretaris)\s+/i;
  // kalimat pembuka, judul, atau nomor yang ikut terbawa berarti salah baca, bukan nama lembaga
  const wajar = v => v.length <= 130 && !/hari\s+ini|bertanda\s*tangan|naskah\s+perjanjian|berita\s+acara|\bnomor\s*:|\bNIP\b/i.test(v);
  // "Pemerintah Kabupaten X" = Bupati X (kota: Wali Kota, provinsi: Gubernur); bunyi aslinya disimpan di p.tertulis
  const kepalaDaerah = x => {
    const m = (x || '').trim().match(/^pemerintah\s+(?:daerah\s+)?(kabupaten|kab\.?|kota|provinsi|prov\.?)\s+(.+)$/i);
    return m ? ({ k: /^kota/i.test(m[1]) ? 'Wali Kota' : 'Bupati', p: 'Gubernur' })[m[1][0].toLowerCase()] + ' ' + m[2] : x;
  };
  const sebutKepala = p => { const v = kepalaDaerah(p.pihak); if (v !== p.pihak) { p.tertulis = p.pihak; p.pihak = v; } return p; };
  function bacaBlok(b) {
    const g = re => { const m = b.match(re); return m ? m[1].trim() : ''; };
    const p = {
      nama: g(/\bNama\b\s*[:;|]?\s*(.+?)(?=\s+(?:NIP|NRP|NIK|Pangkat|Jabatan|Alamat|Pekerjaan|Dalam\s+hal|Bertindak)\b|$)/i).replace(/\$/g, '').replace(/[\s,;:|]+$/, ''),
      jabatan: g(/\bJabatan\b\s*[:;|]?\s*(.+?)(?=\s+(?:Alamat|Dalam\s+hal|Bertindak|NIP|NRP|Unit\s+Kerja|Instansi|selanjutnya|yang|sebagai|selaku)\b|$)/i).replace(/[\s,;:|]+$/, ''),
      pihak: '', dasar: ''
    };
    const an = b.split(/\batas\s*n\w{0,2}[mn]a\b/i);
    if (an.length > 1) {
      const x = an.pop().split(/[;(]|\s*,?\s*\b(?:sebagai|selaku|yang|selanjutnya|untuk\s+selanjutnya|disebut|berkedudukan|berdasarkan|beralamat|dalam\s+hal)\b/i)[0];
      const v = rapiNama(x);
      if (/^(?:diri|pribadi)/i.test(v)) { p.pihak = p.nama; p.dasar = 'atas nama pribadi'; }
      else if (v.length > 2 && !/^(?:jabatan|instansi)/i.test(v) && !/\.{3}/.test(x)) { p.pihak = v; p.dasar = 'atas nama'; }
    }
    if (!p.pihak && p.jabatan) { p.pihak = rapiNama(p.jabatan.replace(JAB, '')); p.dasar = 'jabatan'; }
    if (!p.pihak && p.nama) { p.pihak = p.nama; p.dasar = 'nama'; }
    if (!wajar(p.pihak)) p.pihak = '';
    return sebutKepala(p);
  }
  function cariPihak(teks) {
    const t = flat(teks);
    const awal = t.search(/\bNama\b\s*(?!barang|jenis|dan\b)[:;|]?\s*[A-Z]/);
    const s = awal >= 0 ? t.slice(awal) : t;
    const tok = [...s.matchAll(/P[Il1]HAK\s+(PERTAMA|KESATU|KEDUA|II\b|I\b)/gi)]
      .map(m => ({ no: /^(kedua|ii)$/i.test(m[1]) ? 2 : 1, i: m.index, e: m.index + m[0].length }));
    const out = { pertama: null, kedua: null, pemberi: null, penerima: null };
    if (tok.length) {
      const t1 = tok[0], t2 = tok.find(x => x.no !== t1.no);
      const b1 = s.slice(0, t1.i), b2 = t2 ? s.slice(t1.e, t2.i) : '';
      const isi = (no, b) => { if (b && /\bNama\b|atas\s+nama|Jabatan/i.test(b)) { const p = bacaBlok(b); if (p.pihak) { p.blok = b; out[no === 1 ? 'pertama' : 'kedua'] = p; } } };
      isi(t1.no, b1); if (t2) isi(t2.no, b2);
    }
    if (!out.pertama || !out.kedua) {
      const h = t.match(/\bANTARA\s+(.{3,140}?)\s+(?:DENGAN|DAN)\s+((?:(?!\bNOMOR\b).){3,140}?)\s+(?:NOMOR|TENTANG|Pada\s+hari)/);
      if (h && wajar(h[1]) && wajar(h[2])) {
        out.pertama = out.pertama || sebutKepala({ nama: '', jabatan: '', pihak: rapiNama(h[1]), dasar: 'judul', blok: '' });
        out.kedua = out.kedua || { nama: '', jabatan: '', pihak: rapiNama(h[2]), dasar: 'judul', blok: '' };
      }
    }
    // lazimnya Pihak Pertama = pemberi; ditukar hanya bila dokumen menyebut sebaliknya
    const tukar = (out.kedua && /pemberi\s+hibah/i.test(out.kedua.blok || '')) || (out.pertama && /penerima\s+hibah/i.test(out.pertama.blok || ''));
    out.pemberi = tukar ? out.kedua : out.pertama;
    out.penerima = tukar ? out.pertama : out.kedua;
    return out;
  }
  // ---------------------------------------------------------------- NIP penandatangan
  // 18 digit: tgl lahir (8) + TMT (6) + jenis kelamin (1) + urut (3). Digit pertama sering tertimpa stempel,
  // tetapi pasti 1 atau 2 karena tahun lahir 19xx/20xx
  function bacaNip(s) {
    let d = (s || '').replace(/\D/g, '');
    if (d.length > 18) d = d.slice(-18);
    if (d.length === 17 && /^[09]/.test(d)) d = (d[0] === '9' ? '1' : '2') + d;
    if (d.length !== 18) return '';
    return (d[1] === '9' ? '1' : d[1] === '0' ? '2' : d[0]) + d.slice(1);
  }
  const POLA_NIP = /(?:N[Il1i]P|\bNP(?=[.,:]?\s*\d))[^\dA-Za-z\n]{0,6}(\d[\d .]{15,26})?/g;
  function cariNip(teks, pihak) {
    const t = teks || '', out = { 1: null, 2: null }; // null = tidak ada tulisan NIP, '' = ada tetapi tidak terbaca utuh
    [[1, pihak.pertama], [2, pihak.kedua]].forEach(([no, p]) => { const m = p && (p.blok || '').match(/\bNIP\b\s*[.:]*\s*(\d[\d .]{15,26})/i); if (m) out[no] = bacaNip(m[1]); });
    const lab = [...t.matchAll(/(Paraf\s+)?P[Il1]HAK\s+(PERTAMA|KESATU|KEDUA)\b/gi)].filter(m => !m[1]).map(m => ({ no: /^kedua$/i.test(m[2]) ? 2 : 1, i: m.index, e: m.index + m[0].length }));
    const nip = [...t.matchAll(POLA_NIP)].map(m => ({ i: m.index, v: bacaNip(m[1]) }));
    const isi = (no, v) => { if (!out[no]) out[no] = v; };
    // dua kolom tanda tangan: label bersebelahan, urutan NIP mengikuti urutan label
    for (let k = lab.length - 1; k > 0; k--) {
      const a = lab[k - 1], b = lab[k], n = nip.filter(x => x.i > b.e);
      if (a.no === b.no || !n.length || /[A-Za-z]/.test(t.slice(a.e, b.i)) || b.i - a.e > 60) continue;
      if (n.length >= 2) { isi(a.no, n[0].v); isi(b.no, n[1].v); } else { isi(1, ''); isi(2, ''); }
      return out;
    }
    // bertumpuk: NIP milik label terdekat di atasnya
    nip.forEach(x => { const l = lab.filter(y => y.e <= x.i && x.i - y.e < 400).pop(); if (l) isi(l.no, x.v); });
    return out;
  }
  const normNama = s => flat(s).split(',')[0].toLowerCase().replace(/\b(?:drs?|h|hj|ir|prof)\.\s*/g, '').replace(/[^a-z]/g, '');
  // tanggal lahir nyata, bulan TMT 01-12 (21 untuk PPPK), jenis kelamin 1/2; selain itu berarti ada digit yang salah baca
  const nipWajar = n => tglValid(+n.slice(6, 8), +n.slice(4, 6), +n.slice(0, 4)) && /^(?:19|20)\d\d(?:0[1-9]|1[0-2]|21)$/.test(n.slice(8, 14)) && /[12]/.test(n[14]);
  function cekNip(N, B) {
    const out = [];
    [['Pihak Pertama', 'pertama'], ['Pihak Kedua', 'kedua']].forEach(([nm, k], idx) => {
      const no = idx + 1, a = N && N.pihak[k], b = B && B.pihak[k], x = N && N.nip[no], y = B && B.nip[no], label = `NIP penandatangan ${nm}`;
      if (!N || !B || !a || !b || (x === null && y === null)) return;
      const p = normNama(a.nama), q = normNama(b.nama);
      if (p && q && 1 - lev(p, q) / Math.max(p.length, q.length) < 0.8) return out.push(item('', label, 'na', `Penandatangannya berbeda, jadi NIP tidak dibandingkan. NPHD: ${a.nama}${x ? ` (${x})` : ''}. BAST: ${b.nama}${y ? ` (${y})` : ''}.`));
      if (x && x === y) return out.push(item('', label, 'ok', `${a.nama || b.nama}: ${x}.`));
      const ragu = [(!x || !nipWajar(x)) && 'NPHD', (!y || !nipWajar(y)) && 'BAST'].filter(Boolean);
      const terbaca = ` Terbaca di NPHD: ${x || '-'}, di BAST: ${y || '-'}.`;
      if (ragu.length) return out.push(item('', label, 'warn', `NIP ${a.nama || b.nama} di ${ragu.join(' dan ')} tidak terbaca dengan baik, biasanya tertimpa tanda tangan atau stempel. Cocokkan langsung di dokumen.${terbaca}`));
      const beda = [...x].filter((c, i) => c !== y[i]).length;
      // beda sampai tiga digit bisa karena coretan tanda tangan, jadi belum dianggap temuan
      out.push(beda <= 3 ? item('', label, 'warn', `NIP ${a.nama || b.nama} terbaca beda ${beda} digit, bisa salah ketik atau salah baca hasil scan. Cocokkan langsung di dokumen.${terbaca}`)
        : item('', label, 'fail', `NIP ${a.nama || b.nama} berbeda. NPHD: ${x}. BAST: ${y}.`));
    });
    return out;
  }

  const normPihak = s => flat(s).toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/kesbangpol/g, 'kesatuan bangsa dan politik').replace(/\bkab\b\.?/g, 'kabupaten')
    .replace(/\bkelas\s+[ivab\d]+\b/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  function bandingPihak(a, b) {
    const x = normPihak(kepalaDaerah(flat(a))), y = normPihak(kepalaDaerah(flat(b)));
    if (!x || !y) return 'warn';
    if (x === y || 1 - lev(x, y) / Math.max(x.length, y.length) >= 0.9) return 'ok';
    const p = new Set(x.split(' ')), q = new Set(y.split(' '));
    const sama = [...p].filter(w => w.length > 2 && q.has(w)).length;
    return sama / Math.min(p.size, q.size) >= 0.5 ? 'warn' : 'fail';
  }

  // ---------------------------------------------------------------- nilai & isi
  const NOMINAL = /(?<![\d.,])\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?(?![\d])/g;
  const keAngka = s => { const d = s.match(/[.,](\d{2})$/); return +(s.replace(/[.,]\d{2}$/, '').replace(/[.,]/g, '') + (d ? '.' + d[1] : '')); };
  // mata uang asing harus menempel pada angka, supaya coretan paraf yang terbaca "£" tidak dianggap valas
  const VALAS = /(?:(?:\bUSD|US\s?\$|\$|\bEUR|€|\bSGD|\bJPY|\bAUD|\bGBP|\bCNY|\bMYR)\s*\.?\s*\d{1,3}(?:[.,]\d{3})+|\d[\d.,]*\s*(?:\([^)]{0,80}\)\s*)?(?:USD|EUR|SGD|JPY|AUD|GBP|dol+ar|euro|yen|ringgit)\b)/i;
  const adaRp = t => /\bRp\b|\bRp(?=[\d.])|\bIDR\b|\brupiah\b/i.test(t);
  function nilaiTotal(teks) {
    const t = flat(teks);
    // nominal pertama sesudah kata kunci; diambil dari teks utuh supaya angkanya tidak terpotong batas jarak
    const cari = (re, jarak) => [...t.matchAll(re)].map(m => {
      const awal = m.index + m[0].length, n = [...t.slice(awal, awal + jarak + 40).matchAll(NOMINAL)][0];
      return n && n.index <= jarak ? keAngka(n[0]) : null;
    }).filter(Boolean);
    const a = cari(/\b(?:total|jumlah\s+(?:total|keseluruhan|seluruhnya)|jumlah(?=\s*:?\s*Rp))\b/gi, 160);
    if (a.length) return Math.max(...a);
    const b = cari(/\b(?:sebesar|senilai|sejumlah|nilai\s+hibah|jumlah\s+hibah|dengan\s+nilai|nilai(?=\s*:?\s*Rp))\b/gi, 60);
    return b.length ? Math.max(...b) : null;
  }
  const rp = n => 'Rp' + n.toLocaleString('id-ID');
  const kutip = (t, re, n) => { const m = t.match(re); return m ? t.slice(m.index, m.index + (n || 120)).trim() + '…' : ''; };
  const nominal = t => (t.match(NOMINAL) || []).map(keAngka).filter(n => n >= 1000);

  const item = (kode, label, status, pesan, bukti) => ({ kode, label, status, pesan, bukti: bukti || '' });

  function cekHariTanggal(kode, dok, d, lain) {
    const label = `Hari dan tanggal pada ${dok} sesuai kalender`, salah = [...(d.masalah || [])];
    const uji = (h, i) => { if (h && i && hariDari(i) !== h) { const s = `Tertulis ${h}, ${tglIndo(i)}. Seharusnya tanggal ${tglIndo(i)} adalah hari ${hariDari(i)}, bukan ${h}.`; if (!salah.includes(s)) salah.push(s); } };
    uji(d.hari, d.iso);
    (lain || []).forEach(x => { uji(x.hari, x.iso); x.masalah.forEach(s => { if (!salah.includes(s)) salah.push(s); }); });
    if (salah.length) return item(kode, label, 'fail', salah.join(' '), d.kutipan);
    if (!d.iso) return item(kode, label, 'warn', 'Tanggal belum terbaca. Isi hari dan tanggal di kolom koreksi.', d.kutipan);
    if (!d.hari) return item(kode, label, 'warn', `Tanggal ${tglIndo(d.iso)} terbaca, tetapi nama harinya tidak. Tanggal itu hari ${hariDari(d.iso)}.`, d.kutipan);
    return item(kode, label, 'ok', `${d.hari}, ${tglIndo(d.iso)}.`, d.kutipan);
  }
  const cekTanggal = (kode, label, d) => d.iso ? item(kode, label, 'ok', tglIndo(d.iso) + (d.sumber === 'tanda tangan' ? ' (dibaca dari blok tanda tangan).' : '.'), d.kutipan)
    : d.masalah && d.masalah.length ? item(kode, label, 'fail', d.masalah.join(' '), d.kutipan)
    : item(kode, label, 'fail', 'Tanggal tidak ditemukan atau tidak terbaca (bisa kosong atau tulisan tangan). Periksa dokumen, lalu isi di kolom koreksi.', d.kutipan);
  function cekIdentitas(kode, label, p) {
    const k = [!p.pemberi && 'pemberi hibah', !p.penerima && 'penerima hibah'].filter(Boolean);
    if (k.length) return item(kode, label, 'fail', `Identitas ${k.join(' dan ')} tidak ditemukan.`);
    const lemah = [p.pemberi, p.penerima].filter(x => x.dasar !== 'atas nama' && x.dasar !== 'atas nama pribadi');
    const s = `Pemberi: ${p.pemberi.pihak}. Penerima: ${p.penerima.pihak}.`;
    return lemah.length ? item(kode, label, 'warn', s + ' Frasa "bertindak untuk dan atas nama" tidak terbaca untuk ' + lemah.map(x => `${x.pihak} (diambil dari ${x.dasar})`).join(', ') + '.') : item(kode, label, 'ok', s);
  }

  // ---------------------------------------------------------------- data untuk rekap Excel
  // nilai rupiah saja; hibah valas dikosongkan supaya angka asing tidak masuk sebagai rupiah
  const nilaiRupiah = teks => VALAS.test(flat(teks)) || !adaRp(flat(teks)) ? null : nilaiTotal(teks);

  function jabatanPemberi(p) {
    const x = p && p.pihak ? p.pihak.trim() : '';
    if (!x) return '';
    if (/^(?:bupati|wali\s?kota|gubernur|kepala|direktur|ketua|pimpinan|camat|rektor)\b/i.test(x)) return x;
    if (kepalaDaerah(x) !== x) return kepalaDaerah(x);
    if (/^(?:badan|dinas|kantor|biro|inspektorat|satuan|balai|bagian|kecamatan)\b/i.test(x)) return /^kecamatan/i.test(x) ? x.replace(/^kecamatan/i, 'Camat') : 'Kepala ' + x;
    if (/^sekretariat\b/i.test(x)) return x.replace(/^sekretariat/i, 'Sekretaris');
    return (p.jabatan && rapiNama(p.jabatan)) || x;
  }

  const ESELON1 = [
    [/pengadilan\s+(?:tinggi\s+)?agama|mahkamah\s+syar/i, 'Direktur Jenderal Badan Peradilan Agama MA'],
    [/pengadilan\s+(?:tinggi\s+)?(?:tata\s+usaha|militer)|\bPTUN\b/i, 'Direktur Jenderal Badan Peradilan Militer dan Peradilan Tata Usaha Negara MA'],
    [/pengadilan\s+(?:negeri|tinggi)/i, 'Direktur Jenderal Badan Peradilan Umum MA'],
    [/\b(?:lanud|koopsud|angkatan\s+udara)\b/i, 'Kepala Staf TNI Angkatan Udara'],
    [/\b(?:lanal|lantamal|kodaeral|angkatan\s+laut)\b/i, 'Kepala Staf TNI Angkatan Laut'],
    [/\b(?:korem|kodim|kodam|yonif|koramil|kostrad|angkatan\s+darat)\b/i, 'Kepala Staf TNI Angkatan Darat'],
    [/\b(?:lapas|rutan|lpka|bapas|pemasyarakatan|rumah\s+tahanan)\b/i, 'Direktur Jenderal Pemasyarakatan'],
    [/\bimigrasi\b/i, 'Direktur Jenderal Imigrasi'],
    [/bea\s+(?:dan\s+)?cukai/i, 'Direktur Jenderal Bea dan Cukai'],
    [/pelayanan\s+pajak|\bKPP\b/i, 'Direktur Jenderal Pajak'],
    [/\bRRI\b|radio\s+republik/i, 'Direktur Utama LPP RRI'],
    [/\bTVRI\b|televisi\s+republik/i, 'Direktur Utama LPP TVRI']
  ];
  // jenis satker dulu, lalu kop surat pengantar ("DIREKTORAT JENDERAL ..."). Tidak dikenal = kosong
  function eselon1(satker, pengantar) {
    const kop = (pengantar || '').split(/\bNomor\s*[:;|]/i)[0].slice(0, 700);
    const peta = (ESELON1.find(x => x[0].test(satker || '')) || [])[1];
    if (peta) return peta;
    const m = kop.match(/^\s*DIREKTORAT\s+JENDERAL\s+([^\n]{3,90})$/im);
    return m ? 'Direktur Jenderal ' + rapiNama(m[1]) : '';
  }

  // rapikan nomor hasil OCR: "/V1/" -> "/VI/", kurung nyasar
  const rapiNomor = s => (s || '').replace(/[()|]/g, '').replace(/\/([IVXl1]*[VX][IVXl1]*)(?=\/)/g, (_, r) => '/' + r.replace(/[l1]/g, 'I')).replace(/\/1X(?=\/)/g, '/IX').replace(/[.,;]+$/, '').trim();
  // formulir "Ringkasan Hibah": 4. Nomor Hibah, 7a. Nama satker, 7c. Kode Satuan Kerja
  function bacaRingkasan(teks) {
    const t = (teks || '').replace(/[ \t]+/g, ' '), atas = t.split(/\bPemberi\s+hibah\b/i)[0];
    const kode = (t.match(/(?:kode\s*satker|kode\s*satuan\s*kerja|satker|satuan\s*kerja)[^0-9]{0,40}(\d{6})(?!\d)/i) || t.match(/(?:^|[^\d])(\d{6})(?!\d)/) || [])[1] || '';
    const bersih = v => (v || '').replace(/\(?\b\d{6}\b\)?/g, '').replace(/^[\s\-–:|).]+|[\s\-–:|(.]+$/g, '').trim();
    const calon = [(atas.match(/^\W*a\s*[.,)]?\s*Nama\s*[:;|]?\s*(.+)$/im) || [])[1]];
    for (const m of t.matchAll(/(?:nama\s*)?(?:satker|satuan\s*kerja)(?:\s*penerima(?:\s*hibah)?)?[ \t]*[:|][ \t]*([^\n\r]*)/gi)) calon.push(m[1]);
    if (kode) calon.push((t.match(new RegExp(kode + '[ \\t]*[-–:)]*[ \\t]*([A-Za-z][^\\n\\r]{4,90})')) || [])[1]);
    const nama = calon.map(bersih).find(x => x.length > 3 && /[A-Za-z]{3}/.test(x)) || '';
    return { kode, satker: rapiNama(nama), nomor: rapiNomor(((t.match(/\bNomor\s+Hibah\s*[:;|]?\s*(\S*\d\S*(?: *\/ *\S+)+)/i) || [])[1] || '').replace(/ /g, '')) };
  }

  // kode jabatan di nomor surat pengadilan: WKPT = Wakil Ketua, KPT = Ketua, SEK.PT = Sekretaris Pengadilan Tinggi
  function pengirimPengadilan(nomor, teks) {
    const m = (nomor || '').match(/[\/.](WKPTA?|KPTA?|PAN\.PTA?|SEK\.PTA?|WKP[NA]|KP[NA]|PAN\.P[NA]|SEK\.P[NA])\b/i);
    const l = m && (teks || '').match(/TA$/i.test(m[1]) ? /PENGADILAN\s+TINGGI\s+AGAMA\s+([A-Z][A-Z ]+?)\s*\n/ : /T$/i.test(m[1]) ? /PENGADILAN\s+TINGGI\s+([A-Z][A-Z ]+?)\s*\n/ : /PENGADILAN\s+(?:NEGERI|AGAMA)\s+([A-Z][A-Z ]+?)\s*\n/);
    if (!l) return '';
    const k = m[1].toUpperCase();
    return (k.startsWith('WK') ? 'Wakil Ketua ' : k.startsWith('SEK') ? 'Sekretaris ' : k.startsWith('PAN') ? 'Panitera ' : 'Ketua ') + rapiNama(l[0].replace(/\s+/g, ' ').trim());
  }

  function nomorNphd(teks) {
    return [...(teks || '').matchAll(/\bNOMOR\s*[:|]\s*(\S+(?:\s*\/\s*\S+)*)/g)].map(m => rapiNomor(m[1].replace(/\s+/g, '').replace(/^[:|]+/, '')))
      .filter(n => n.includes('/') && !/KPN|KPA|\/PN[.\/]|\/PA[.\/]/i.test(n))[0] || '';
  }
  function bacaPengantar(teks) {
    const t = teks || '', f = flat(t), bln = BULAN.join('|');
    const n = t.match(/Nomor\s*[:|]\s*([^\n\r]+)/i);
    const d = f.match(new RegExp(`[A-Za-z]+,\\s*(\\d{1,2}\\s+(?:${bln})\\s+\\d{4})`, 'i')) || f.match(new RegExp(`(\\d{1,2}\\s+(?:${bln})\\s+\\d{4})`, 'i'));
    const org = 'Pengadilan|Mahkamah|Korem|Kodim|Kodam|Polres|Polresta|Polda|Polsek|Kejaksaan|Kantor|Badan|Balai|Universitas|Politeknik|Sekolah|Rumah Sakit|Lanud|Lanal|Yonif|Lapas|Rutan|Komisi|Bawaslu';
    const s = f.match(new RegExp('\\b(?:pada|untuk\\s+Satker|Satker)\\s+((?:' + org + ')\\b[^,.;]*?)(?=\\s+(?:Kelas|yang|dari|Tahun)\\b|[,.;]|$)', 'i'));
    return { nomor: n ? rapiNomor(n[1].replace(/^[:|\s]+/, '').replace(/\s+[A-Z][A-Za-z ]+,\s*\d{1,2}\s+[A-Za-z]+\s+\d{4}.*$/, '')) : '', tanggal: d ? d[1] : '', satker: s ? rapiNama(s[1]) : '',
      bentuk: /hibah\s+(?:langsung\s+)?(?:dalam\s+bentuk\s+)?uang|bentuk\s+uang/i.test(f) ? 'Uang' : /hibah\s+(?:langsung\s+)?(?:dalam\s+bentuk\s+)?barang|bentuk\s+barang/i.test(f) ? 'Barang' : '' };
  }
  function bentukHibah(teks) {
    const m = flat(teks).match(/(?:dalam\s+bentuk|berupa|perjanjian\s+hibah|bentuk\s+hibah\s*:?)\s+(barang|uang)\b/i);
    return m ? (/^u/i.test(m[1]) ? 'Uang' : 'Barang') : '';
  }

  function pisahBast(teks) {
    const m = (teks || '').match(/^[ \t]*BERITA\s+ACARA\s+(?:SERAH\s+TERIMA|PENYERAHAN)/m);
    return m && m.index > 400 ? [teks.slice(0, m.index), teks.slice(m.index)] : [teks, ''];
  }

  /* inp: { nphd, bast, bentuk, form:{pemberi, satker}, koreksi:{nphd:{hari,iso}, bast:{hari,iso}} } */
  function analisis(inp) {
    let nphd = inp.nphd || '', bast = inp.bast || '', gabung = false;
    if (nphd && !bast) { const x = pisahBast(nphd); if (x[1]) { nphd = x[0]; bast = x[1]; gabung = true; } }
    if (inp.bentuk === 'Uang') { bast = ''; gabung = false; } // BAST hanya disyaratkan untuk hibah barang
    const uang = inp.bentuk === 'Uang', kor = inp.koreksi || {}, out = { grup: [], data: {}, gabung };
    // baca = data yang sudah dibaca AI langsung dari gambar; bila ada, dipakai menggantikan pencarian di teks
    const baca = inp.baca || {};
    const pihakAI = p => {
      if (!p || !(p.lembaga || p.nama)) return null;
      return sebutKepala({ nama: p.nama || '', jabatan: p.jabatan || '', pihak: rapiNama(p.lembaga || p.nama), dasar: 'atas nama', blok: '' });
    };
    const siap = (teks, k, ai) => {
      if (!teks && !ai) return null;
      const c = ai ? cariTanggal('Pada hari ini ' + String(ai.tanggal_tertulis || '').replace(/^.*?hari\s+ini\s*,?\s*/i, '')) : cariTanggal(teks), d = Object.assign({}, c.utama);
      if (k && (k.iso !== undefined || k.hari !== undefined)) {
        if (k.iso !== undefined) d.iso = k.iso || null;
        if (k.hari !== undefined) d.hari = k.hari || null;
        d.masalah = []; d.kutipan = 'Memakai hari/tanggal hasil koreksi manual.'; d.sumber = 'manual'; c.lain = [];
      }
      if (ai) {
        const a = pihakAI(ai.pihak_pertama), b = pihakAI(ai.pihak_kedua), tukar = ai.pemberi_adalah === 'kedua', nip = p => p && p.nip ? bacaNip(String(p.nip)) : null;
        return { t: '', tgl: d, lain: [], pihak: { pertama: a, kedua: b, pemberi: tukar ? b : a, penerima: tukar ? a : b }, nip: { 1: nip(ai.pihak_pertama), 2: nip(ai.pihak_kedua) }, total: +ai.nilai || null, nom: [] };
      }
      const pihak = cariPihak(teks);
      return { t: flat(teks), tgl: d, lain: c.lain, pihak, nip: cariNip(teks, pihak), total: nilaiTotal(teks), nom: nominal(flat(teks)) };
    };
    const N = siap(nphd, kor.nphd, baca.nphd), B = siap(bast, kor.bast, uang ? null : baca.bast);
    out.data = { nphd: N, bast: B };

    // ---- NPHD
    if (N) {
      const t = N.t, a = [];
      a.push(cekIdentitas('a', 'Identitas pemberi dan penerima hibah', N.pihak));
      a.push(cekTanggal('b', 'Tanggal perjanjian / penandatanganan', N.tgl));
      const valas = VALAS.test(t);
      a.push((adaRp(t) || valas) && N.nom.length ? item('c', 'Jumlah hibah', 'ok', N.total ? `Total terbaca ${valas && !adaRp(t) ? N.total.toLocaleString('id-ID') : rp(N.total)}.` : 'Nilai nominal ditemukan.', kutip(t, /\b(total|sebesar|senilai|sejumlah)\b.{0,40}\d/i, 90))
        : /\b\d+\s*(?:\([^)]*\)\s*)?(?:unit|buah|paket|set|bidang)\b/i.test(t) ? item('c', 'Jumlah hibah', 'warn', 'Hanya jumlah barang yang terbaca, nilai nominalnya tidak ditemukan.')
        : item('c', 'Jumlah hibah', 'fail', 'Jumlah atau nilai hibah tidak ditemukan.'));
      const reU = /(?:maksud\s+dan\s+tujuan|peruntuk+an|diperuntuk+an|di(?:per)?gunakan\s+(?:untuk|sebagai|dalam)\b|bertujuan\s+untuk|dimaksudkan\s+untuk|tujuan\s+(?:pemberian\s+)?hibah)/i;
      a.push(reU.test(t) ? item('d', 'Peruntukan hibah', 'ok', 'Peruntukan atau tujuan hibah ditemukan.', kutip(t, reU, 150)) : item('d', 'Peruntukan hibah', 'fail', 'Peruntukan atau tujuan hibah tidak ditemukan.'));
      const pasal = new Set([...nphd.matchAll(/^[ \t]*Pasal\s+(\d+|[IVX]+)\b/gim)].map(m => m[1])).size;
      const reK = /(?:hak\s+dan\s+kewajiban|ketentuan\s+dan\s+(?:per)?syarat|persyaratan|syarat\s+dan\s+ketentuan|berkewajiban|kewajiban\s+pihak|pihak\s+(?:pertama|kedua|kesatu)\s+(?:wajib|berhak|harus|dilarang))/i;
      a.push(reK.test(t) ? item('e', 'Ketentuan dan persyaratan', 'ok', `Ketentuan perjanjian ditemukan${pasal ? ` (${pasal} pasal)` : ''}.`, kutip(t, reK, 130))
        : pasal >= 2 ? item('e', 'Ketentuan dan persyaratan', 'warn', `Ada ${pasal} pasal, tetapi hak, kewajiban, atau persyaratan tidak terbaca jelas.`)
        : item('e', 'Ketentuan dan persyaratan', 'fail', 'Ketentuan dan persyaratan tidak ditemukan.'));
      out.grup.push({ judul: 'Muatan minimal NPHD', item: a });
    }

    // ---- BAST
    if (uang && !B) out.grup.push({ judul: 'Muatan minimal BAST', item: [item('', 'BAST', 'na', 'Hibah berbentuk uang, jadi BAST tidak diperiksa.')] });
    else if (!B) { if (N) out.grup.push({ judul: 'Muatan minimal BAST', item: [item('', 'BAST', 'warn', 'Hibah berbentuk barang, tetapi BAST belum diunggah.')] }); }
    else {
      const t = B.t, a = [], valas = VALAS.test(t) || !!(N && VALAS.test(N.t)), rpAda = adaRp(t) && B.nom.length > 0;
      a.push(cekTanggal('a', 'Tanggal serah terima', B.tgl));
      a.push(cekIdentitas('b', 'Pihak pemberi dan penerima hibah', B.pihak));
      const reT = /(?:maksud\s+dan\s+tujuan|tujuan\s+(?:penyerahan|hibah|pemberian|serah)|bertujuan|dengan\s+tujuan|dimaksudkan|peruntuk+an|diperuntuk+an|di(?:per)?gunakan\s+(?:untuk|sebagai|dalam)\b|dalam\s+rangka|guna\s+(?:menunjang|mendukung|meningkatkan))/i;
      a.push(reT.test(t) ? item('c', 'Tujuan penyerahan', 'ok', 'Tujuan penyerahan ditemukan.', kutip(t, reT, 150)) : item('c', 'Tujuan penyerahan', 'fail', 'Tujuan penyerahan tidak ditemukan.'));
      const lv = 'Nilai nominal rupiah dan mata uang asing (hibah valas)', lr = 'Nilai nominal rupiah (hibah rupiah)';
      if (valas) {
        const k = [!rpAda && 'nilai dalam rupiah', !VALAS.test(t) && 'nilai dalam mata uang asing'].filter(Boolean);
        a.push(k.length ? item('d', lv, 'fail', `Hibah terdeteksi dalam mata uang asing, tetapi ${k.join(' dan ')} tidak ditemukan.`) : item('d', lv, 'ok', 'Nilai rupiah dan mata uang asing ditemukan.', kutip(t, VALAS, 80)));
        a.push(item('e', lr, 'na', 'Hibah dalam mata uang asing, lihat butir d.'));
      } else {
        a.push(item('d', lv, 'na', 'Tidak ada mata uang asing di dokumen.'));
        a.push(rpAda ? item('e', lr, 'ok', B.total ? `Total terbaca ${rp(B.total)}.` : 'Nilai rupiah ditemukan.') : item('e', lr, 'fail', 'Nilai nominal dalam rupiah tidak ditemukan.'));
      }
      const reB = /(?:bentuk\s+(?:hibah\s*[:;]?\s*)?(?:barang|uang|jasa|surat\s+berharga)|hibah\s+(?:langsung\s+)?(?:berupa\s+)?(?:barang|uang|jasa)|barang\s+hibah|berupa\s+(?:barang|uang|jasa)|hibah\s+berupa\b.{0,60}\bbarang)/i;
      a.push(reB.test(t) ? item('f', 'Bentuk hibah', 'ok', 'Bentuk hibah disebutkan.', kutip(t, reB, 70)) : /\bbarang\b/i.test(t) ? item('f', 'Bentuk hibah', 'warn', 'Kata "barang" ada, tetapi bentuk hibah tidak disebut secara tegas.') : item('f', 'Bentuk hibah', 'fail', 'Bentuk hibah tidak ditemukan.'));
      const reH = /(?:harga|nilai)\s*(?:\/|per)?\s*(?:satuan|unit|barang|perolehan)|\bharga\b/i;
      // tabel barang yang hanya berisi satu barang: totalnya sekaligus harga barang itu
      const reTab = /(?:nama|jenis|uraian)\s+barang\b.{0,80}\b(?:total|harga|nilai|jumlah)\b/i;
      const nBarang = (t.match(/\b\d+\s*(?:unit|buah|kegiatan|paket|set|bidang|pcs|lembar)\b/gi) || []).length;
      if (reTab.test(t) && B.nom.length && nBarang === 1) a.push(item('g', 'Rincian harga per barang', 'ok', 'Tabel berisi satu barang beserta nilainya.', kutip(t, reTab, 170)));
      else a.push(reH.test(t) && B.nom.length >= 2 ? item('g', 'Rincian harga per barang', 'ok', 'Rincian harga barang ditemukan.', kutip(t, reH, 120))
        : (reH.test(t) && B.nom.length) || B.nom.length >= 3 ? item('g', 'Rincian harga per barang', 'warn', 'Ada nilai nominal, tetapi rincian harga per barang tidak terbaca jelas.')
        : item('g', 'Rincian harga per barang', 'fail', 'Rincian harga per barang tidak ditemukan.'));
      out.grup.push({ judul: 'Muatan minimal BAST' + (gabung ? ' (terdeteksi di dalam file NPHD)' : ''), item: a });
    }

    // ---- tanggal
    const g2 = [];
    if (N) g2.push(cekHariTanggal('', 'NPHD', N.tgl, N.lain));
    if (B) g2.push(cekHariTanggal('', 'BAST', B.tgl, B.lain));
    if (N && B) {
      const l = 'Tanggal BAST tidak lebih cepat dari NPHD', x = N.tgl.iso, y = B.tgl.iso;
      g2.push(!x || !y ? item('', l, 'warn', `Belum bisa dibandingkan karena tanggal ${[!x && 'NPHD', !y && 'BAST'].filter(Boolean).join(' dan ')} belum terbaca.`)
        : y < x ? item('', l, 'fail', `BAST bertanggal ${tglIndo(y)}, lebih cepat dari NPHD yang bertanggal ${tglIndo(x)}.`)
        : item('', l, 'ok', `NPHD ${tglIndo(x)}, BAST ${tglIndo(y)}.`));
    }
    if (g2.length) out.grup.push({ judul: 'Hari dan tanggal', item: g2 });

    // ---- para pihak & nilai
    const g3 = [];
    const banding = (label, a, na, b, nb) => {
      if (!a || !b) return g3.push(item('', label, 'warn', `Belum bisa dibandingkan: ${!a ? na : nb} kosong atau tidak terbaca.`));
      const s = bandingPihak(a, b);
      g3.push(item('', label, s, s === 'ok' ? `${b}.` : `${na}: ${a}. ${nb}: ${b}.` + (s === 'warn' ? ' Penulisannya mirip tetapi tidak sama.' : '')));
    };
    if (N) {
      const p = N.pihak, v = x => x && x.pihak;
      if (B) {
        banding('Pemberi hibah di BAST = NPHD', v(B.pihak.pemberi), 'BAST', v(p.pemberi), 'NPHD');
        banding('Penerima hibah di BAST = NPHD', v(B.pihak.penerima), 'BAST', v(p.penerima), 'NPHD');
        if (N.total && B.total) g3.push(N.total === B.total ? item('', 'Total nilai di BAST = NPHD', 'ok', rp(B.total) + '.')
          : item('', 'Total nilai di BAST = NPHD', 'warn', `NPHD ${rp(N.total)}, BAST ${rp(B.total)}. Selisih ${rp(Math.abs(N.total - B.total))}.`));
      }
    }
    // ringkasan hibah harus memakai nilai BAST (hibah uang: nilai NPHD)
    if (inp.ringkasan || baca.ringkasan) {
      const acuan = uang ? N : B, nmA = uang ? 'NPHD' : 'BAST', r = baca.ringkasan ? +baca.ringkasan.nilai || null : nilaiRupiah(inp.ringkasan), l = `Nilai di ringkasan hibah = ${nmA}`;
      g3.push(!r ? item('', l, 'warn', 'Nilai hibah di ringkasan tidak terbaca.')
        : !acuan || !acuan.total ? item('', l, 'warn', `Ringkasan ${rp(r)}. Belum bisa dibandingkan karena nilai ${nmA} belum ada.`)
        : r === acuan.total ? item('', l, 'ok', rp(r) + '.')
        : item('', l, 'fail', `Ringkasan ${rp(r)}, ${nmA} ${rp(acuan.total)}. Ringkasan harus memakai nilai ${nmA}.` + (!uang && N && N.total === r ? ' Yang tertulis sama dengan nilai NPHD.' : '')));
    }
    const g4 = cekNip(N, B);

    // ---- ringkasan hibah dan surat pengantar dicocokkan dengan NPHD
    const samaSatker = (label, a, nm) => {
      const b = N && N.pihak.penerima && N.pihak.penerima.pihak;
      if (!a) return item('', label, 'warn', `Nama satker di ${nm} tidak terbaca.`);
      if (!b) return item('', label, 'warn', `Di ${nm}: ${a}. Belum bisa dibandingkan karena penerima di NPHD belum terbaca.`);
      const st = bandingPihak(a, b);
      return item('', label, st, st === 'ok' ? `${b}.` : `Di ${nm}: ${a}. Di NPHD: ${b}.`);
    };
    if (inp.ringkasan || baca.ringkasan) {
      const q = baca.ringkasan, r = q ? { satker: rapiNama(q.satker || ''), kode: (String(q.kode_satker || '').match(/\d{6}/) || [''])[0], nomor: rapiNomor(String(q.nomor || '').replace(/\s/g, '')) } : bacaRingkasan(inp.ringkasan), a = [];
      a.push(samaSatker('Nama satker = penerima di NPHD', r.satker, 'ringkasan'));
      a.push(r.kode ? item('', 'Kode satuan kerja 6 digit', 'ok', `${r.kode}.`) : item('', 'Kode satuan kerja 6 digit', 'fail', 'Kode satuan kerja tidak ditemukan di ringkasan.'));
      if (N) {
        const no = baca.nphd ? rapiNomor(String(baca.nphd.nomor || '').replace(/\s/g, '')) : nomorNphd(nphd), z = x => x.toUpperCase().replace(/[L1|]/g, 'I').replace(/[^A-Z0-9]/g, ''), l = 'Nomor hibah = nomor NPHD';
        a.push(!r.nomor ? item('', l, 'warn', 'Nomor hibah di ringkasan tidak terbaca.')
          : !no ? item('', l, 'warn', `Di ringkasan: ${r.nomor}. Nomor di NPHD tidak terbaca, biasanya karena ditulis tangan. Cocokkan langsung.`)
          : z(no) === z(r.nomor) ? item('', l, 'ok', `${r.nomor}.`)
          : item('', l, 'warn', `Di ringkasan: ${r.nomor}. Di NPHD terbaca: ${no}. Nomor yang ditulis tangan sering salah baca, jadi cocokkan langsung.`));
        const m = q ? [0, q.tanggal || ''] : flat(inp.ringkasan).match(/Tanggal\s+Penandatanganan\s*[:;|]?\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i), d = m && bacaTanggal(m[1]).iso, l2 = 'Tanggal penandatanganan = tanggal NPHD';
        a.push(!d || !N.tgl.iso ? item('', l2, 'warn', `Tanggal di ${!d ? 'ringkasan' : 'NPHD'} tidak terbaca.`)
          : d === N.tgl.iso ? item('', l2, 'ok', `${tglIndo(d)}.`) : item('', l2, 'fail', `Di ringkasan ${tglIndo(d)}, di NPHD ${tglIndo(N.tgl.iso)}.`));
      }
      out.grup.push({ judul: 'Ringkasan hibah', item: a });
    }
    if (inp.pengantar || baca.pengantar) {
      const w = baca.pengantar, p = w ? { nomor: w.nomor || '', tanggal: w.tanggal || '', satker: rapiNama(w.satker || '') } : bacaPengantar(inp.pengantar);
      out.data.pengantar = p;
      out.grup.push({ judul: 'Surat pengantar', item: [
        p.nomor ? item('', 'Nomor surat', 'ok', `${p.nomor}.`) : item('', 'Nomor surat', 'warn', 'Nomor surat tidak terbaca.'),
        p.tanggal ? item('', 'Tanggal surat', 'ok', `${p.tanggal}.`) : item('', 'Tanggal surat', 'warn', 'Tanggal surat tidak terbaca.'),
        samaSatker('Satker yang diajukan = penerima di NPHD', p.satker, 'surat pengantar')
      ] });
    }
    if (g3.length) out.grup.push({ judul: 'Para pihak dan nilai', item: g3 });

    if (g4.length) out.grup.push({ judul: 'NIP penandatangan', item: g4 });

    const semua = out.grup.flatMap(g => g.item);
    out.fail = semua.filter(x => x.status === 'fail').length;
    out.warn = semua.filter(x => x.status === 'warn').length;
    out.ok = semua.filter(x => x.status === 'ok').length;
    return out;
  }

  const api = { analisis, cariTanggal, cariPihak, bacaTanggal, hariDari, tglIndo, pisahBast, HARI, BULAN, kepalaDaerah, rapiNomor, bacaPengantar, bentukHibah, pengirimPengadilan, bacaRingkasan, nilaiRupiah, jabatanPemberi, eselon1 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Analisis = api;
})(typeof window !== 'undefined' ? window : this);
