import { RoleType, TaskLog, TuAdminModuleType, TuAdminRecord } from '../types';
import { parseTaskDateParts } from './taskClassification';

export interface MonthlyTuAdminRecap {
  suratList: TuAdminRecord[];
  suratMasukCount: number;
  suratKeluarCount: number;
  guruList: TuAdminRecord[];
  guruLengkapCount: number;
  guruProsesCount: number;
  mutasiList: TuAdminRecord[];
  mutasiMasukCount: number;
  mutasiMasukL: number;
  mutasiMasukP: number;
  mutasiKeluarCount: number;
  mutasiKeluarL: number;
  mutasiKeluarP: number;
  ppdbList: TuAdminRecord[];
  ppdbTotalCount: number;
  ppdbLaki: number;
  ppdbPerempuan: number;
  ppdbDiterimaCount: number;
  totalAllRecords: number;
}

export function isTuRecordInPeriod(
  record: TuAdminRecord,
  year: number,
  month?: number
): boolean {
  const parts = parseTaskDateParts(record.tanggal || '');
  if (parts) {
    if (parts.year !== year) return false;
    if (month && month >= 1 && month <= 12) {
      return parts.month === month;
    }
    return true;
  }
  const raw = String(record.tanggal || '').trim();
  if (!raw) return false;
  if (month && month >= 1 && month <= 12) {
    const mm = String(month).padStart(2, '0');
    return raw.startsWith(`${year}-${mm}`);
  }
  return raw.startsWith(`${year}-`);
}

export function sortTuRecordsByDateAsc(records: TuAdminRecord[]): TuAdminRecord[] {
  return [...(records || [])].sort((a, b) => {
    const pa = parseTaskDateParts(a.tanggal || '');
    const pb = parseTaskDateParts(b.tanggal || '');
    let dateDiff = 0;
    if (pa && pb) {
      dateDiff = (pa.year * 10000 + pa.month * 100 + pa.day) - (pb.year * 10000 + pb.month * 100 + pb.day);
    } else if (pa && !pb) {
      dateDiff = -1;
    } else if (!pa && pb) {
      dateDiff = 1;
    } else {
      dateDiff = String(a.tanggal || '').localeCompare(String(b.tanggal || ''));
    }
    if (dateDiff !== 0) return dateDiff;
    const seqA = String(a.nomorAgenda || a.nomorPendaftaran || a.createdAt || a.id || '');
    const seqB = String(b.nomorAgenda || b.nomorPendaftaran || b.createdAt || b.id || '');
    return seqA.localeCompare(seqB, 'id', { numeric: true });
  });
}

export function computeMonthlyTuAdminRecap(
  records: TuAdminRecord[] = [],
  year: number,
  month?: number
): MonthlyTuAdminRecap {
  const scoped = sortTuRecordsByDateAsc(
    (records || []).filter(r => r && isTuRecordInPeriod(r, year, month))
  );

  const suratList = scoped.filter(r => r.moduleType === 'surat_agenda');
  const guruList = scoped.filter(r => r.moduleType === 'admin_guru');
  const mutasiList = scoped.filter(r => r.moduleType === 'mutasi_siswa');
  const ppdbList = scoped.filter(r => r.moduleType === 'ppdb');

  const suratMasukCount = suratList.filter(r => (r.jenisAgendaSurat || 'masuk') === 'masuk').length;
  const suratKeluarCount = suratList.filter(r => r.jenisAgendaSurat === 'keluar').length;

  const guruLengkapCount = guruList.filter(r => (r.statusBerkasGuru || 'lengkap') === 'lengkap').length;
  const guruProsesCount = guruList.length - guruLengkapCount;

  const mutasiMasukRows = mutasiList.filter(r => (r.jenisMutasi || 'masuk') === 'masuk');
  const mutasiKeluarRows = mutasiList.filter(r => r.jenisMutasi === 'keluar');

  const mutasiMasukL = mutasiMasukRows.filter(r => r.jenisKelamin === 'L').length;
  const mutasiMasukP = mutasiMasukRows.filter(r => r.jenisKelamin === 'P').length;
  const mutasiKeluarL = mutasiKeluarRows.filter(r => r.jenisKelamin === 'L').length;
  const mutasiKeluarP = mutasiKeluarRows.filter(r => r.jenisKelamin === 'P').length;

  const ppdbLaki = ppdbList.filter(r => r.jenisKelamin === 'L').length;
  const ppdbPerempuan = ppdbList.filter(r => r.jenisKelamin === 'P').length;
  const ppdbDiterimaCount = ppdbList.filter(
    r => r.statusPpdb === 'diterima_daftar_ulang' || r.statusPpdb === 'terverifikasi'
  ).length;

  return {
    suratList,
    suratMasukCount,
    suratKeluarCount,
    guruList,
    guruLengkapCount,
    guruProsesCount,
    mutasiList,
    mutasiMasukCount: mutasiMasukRows.length,
    mutasiMasukL,
    mutasiMasukP,
    mutasiKeluarCount: mutasiKeluarRows.length,
    mutasiKeluarL,
    mutasiKeluarP,
    ppdbList,
    ppdbTotalCount: ppdbList.length,
    ppdbLaki,
    ppdbPerempuan,
    ppdbDiterimaCount,
    totalAllRecords: scoped.length
  };
}

export function getTuModuleLabel(moduleType: TuAdminModuleType): string {
  switch (moduleType) {
    case 'surat_agenda':
      return 'Pembukuan Surat Masuk & Keluar';
    case 'admin_guru':
      return 'Administrasi Guru & Berkas Sertifikasi';
    case 'mutasi_siswa':
      return 'Mutasi Siswa (Masuk & Keluar)';
    case 'ppdb':
      return 'Pencatatan PPDB';
  }
}

export function formatGuruStatusLabel(status?: TuAdminRecord['statusBerkasGuru']): string {
  switch (status) {
    case 'kurang_berkas':
      return 'Kurang Berkas';
    case 'proses_verifikasi':
      return 'Proses Verifikasi';
    default:
      return 'Lengkap';
  }
}

export function formatPpdbStatusLabel(status?: TuAdminRecord['statusPpdb']): string {
  switch (status) {
    case 'diterima_daftar_ulang':
      return 'Diterima & Daftar Ulang';
    case 'terverifikasi':
      return 'Berkas Terverifikasi';
    case 'tidak_diterima':
      return 'Tidak Diterima / Mundur';
    default:
      return 'Proses Seleksi';
  }
}

export function buildAutoTaskPayloadForTuRecord(
  record: TuAdminRecord,
  operatorName: string,
  targetRole: RoleType = 'TU',
  scheduleOverride?: { timeStart?: string; timeEnd?: string }
): Omit<TaskLog, 'id'> {
  const isPerpusTarget = targetRole === 'PERPUS';
  const petugas =
    operatorName?.trim() ||
    record.petugas?.trim() ||
    (isPerpusTarget ? 'Petugas Layanan Perpustakaan' : 'Operator Tata Usaha');
  const tanggal = record.tanggal || new Date().toISOString().slice(0, 10);
  const locationLabel = isPerpusTarget
    ? 'Meja Layanan Perpustakaan & Tata Usaha'
    : 'Ruang Tata Usaha';
  const taskType: 'pokok' | 'tambahan' = isPerpusTarget ? 'tambahan' : 'pokok';
  const sourceLinkMeta = record.id ? { sourceTuAdminId: record.id } : {};

  if (record.moduleType === 'surat_agenda') {
    const isMasuk = (record.jenisAgendaSurat || 'masuk') === 'masuk';
    const jenisLabel = isMasuk ? 'Surat Masuk' : 'Surat Keluar';
    return {
      role: targetRole,
      date: tanggal,
      timeStart: scheduleOverride?.timeStart || '08:00',
      timeEnd: scheduleOverride?.timeEnd || '09:00',
      category: isPerpusTarget ? (isMasuk ? 'surat_masuk' : 'surat_keluar') : 'persuratan',
      taskType,
      title: `${isPerpusTarget ? 'Rekap / Pembuatan ' : 'Pembukuan '}${jenisLabel}: ${record.perihal || record.nomorSurat || 'Agenda Persuratan'}`,
      description: `No. Agenda ${record.nomorAgenda || '-'} | No. Surat ${record.nomorSurat || '-'} | ${isMasuk ? 'Asal' : 'Tujuan'}: ${record.asalAtauTujuan || '-'}${record.disposisi ? ` | Disposisi: ${record.disposisi}` : ''}`,
      location: locationLabel,
      volumeUnit: '1 Surat Teragenda',
      status: record.statusAgenda === 'proses' ? 'dalam_proses' : 'selesai',
      petugas,
      ...(isMasuk
        ? {
            nomorSurat: record.nomorSurat || '',
            tanggalSurat: record.tanggalSurat || tanggal
          }
        : {
            jenisSurat: 'Surat Keluar',
            nomorSurat: record.nomorSurat || '',
            tanggalSurat: record.tanggalSurat || tanggal,
            penerimaSurat: record.asalAtauTujuan || ''
          }),
      notes:
        record.keterangan ||
        (isPerpusTarget
          ? `Sinkronisasi rekap ${jenisLabel} TU ke Jurnal Tugas Tambahan Perpustakaan`
          : `Tercatat otomatis dari Pembukuan ${jenisLabel}`),
      ...sourceLinkMeta
    };
  }

  if (record.moduleType === 'admin_guru') {
    const jenisBerkas = record.jenisBerkasGuru || 'Berkas Sertifikasi';
    const isKolektif =
      Boolean(record.isKolektifSekolah) ||
      /kolektif|semua guru|seluruh ptk|satu sekolah/i.test(record.namaGuru || '');
    const ptkMeta = isKolektif
      ? `Lingkup: Kolektif Satu Sekolah (${record.nipGuru || 'Semua Guru & PTK'})`
      : `NIP/NUPTK: ${record.nipGuru || '-'}`;
    return {
      role: targetRole,
      date: tanggal,
      timeStart: scheduleOverride?.timeStart || '09:00',
      timeEnd: scheduleOverride?.timeEnd || '10:30',
      category: isPerpusTarget ? 'layanan_umum' : 'kepegawaian',
      taskType,
      title: `Administrasi Guru (${jenisBerkas}): ${record.namaGuru || '-'}`,
      description: `${ptkMeta} | Periode: ${record.periodeBerkas || '-'} | Kelengkapan: ${formatGuruStatusLabel(record.statusBerkasGuru)}${record.nomorDokumenGuru ? ` | No. Dok: ${record.nomorDokumenGuru}` : ''}`,
      location: locationLabel,
      volumeUnit: isKolektif ? '1 Berkas Kolektif PTK' : '1 Berkas PTK',
      status: record.statusBerkasGuru === 'lengkap' ? 'selesai' : 'dalam_proses',
      petugas,
      notes:
        record.keterangan ||
        (isPerpusTarget
          ? 'Sinkronisasi data Administrasi Guru TU ke Jurnal Tugas Tambahan Perpustakaan'
          : 'Tercatat otomatis dari Pencatatan Administrasi Guru'),
      ...sourceLinkMeta
    };
  }

  if (record.moduleType === 'mutasi_siswa') {
    const isMasuk = (record.jenisMutasi || 'masuk') === 'masuk';
    const mutasiLabel = isMasuk ? 'Siswa Masuk' : 'Siswa Keluar';
    return {
      role: targetRole,
      date: tanggal,
      timeStart: scheduleOverride?.timeStart || '10:00',
      timeEnd: scheduleOverride?.timeEnd || '11:00',
      category: isPerpusTarget ? 'layanan_umum' : 'kesiswaan',
      taskType,
      title: `Mutasi ${mutasiLabel}: ${record.namaSiswa || '-'} (${record.kelas || '-'})`,
      description: `NIS/NISN: ${record.nisNisn || '-'} | L/P: ${record.jenisKelamin || '-'} | ${isMasuk ? 'Asal Sekolah' : 'Sekolah Tujuan'}: ${record.sekolahAsalTujuan || '-'} | No. Surat: ${record.nomorSuratMutasi || '-'}`,
      location: locationLabel,
      volumeUnit: '1 Berkas Mutasi',
      status: 'selesai',
      petugas,
      notes:
        record.alasanMutasi ||
        record.keterangan ||
        (isPerpusTarget
          ? `Sinkronisasi Mutasi ${mutasiLabel} TU ke Jurnal Tugas Tambahan Perpustakaan`
          : `Tercatat otomatis dari Mutasi ${mutasiLabel}`),
      ...sourceLinkMeta
    };
  }

  // ppdb
  return {
    role: targetRole,
    date: tanggal,
    timeStart: scheduleOverride?.timeStart || '08:00',
    timeEnd: scheduleOverride?.timeEnd || '12:00',
    category: isPerpusTarget ? 'layanan_umum' : 'ppdb_kesiswaan',
    taskType,
    title: `Pencatatan PPDB: ${record.namaCalonSiswa || '-'} (${record.jalurPendaftaran || 'Reguler'})`,
    description: `No. Daftar: ${record.nomorPendaftaran || '-'} | NISN/NIK: ${record.nisnNik || '-'} | Asal Sekolah: ${record.asalSekolahPpdb || '-'} | Status: ${formatPpdbStatusLabel(record.statusPpdb)}`,
    location: isPerpusTarget ? 'Sekretariat PPDB / Meja Layanan Perpustakaan' : 'Sekretariat PPDB / Tata Usaha',
    volumeUnit: '1 Berkas PPDB',
    status: record.statusPpdb === 'proses_seleksi' ? 'dalam_proses' : 'selesai',
    petugas,
    notes:
      record.keterangan ||
      (isPerpusTarget
        ? `Sinkronisasi PPDB TU (T.A. ${record.tahunAjaran || '-'}) ke Jurnal Tugas Tambahan Perpustakaan`
        : `Tahun Ajaran ${record.tahunAjaran || '-'}`),
    ...sourceLinkMeta
  };
}

function escapeHtmlSafe(val?: string): string {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildTuMonthlyHtmlSections(
  recap: MonthlyTuAdminRecap,
  periodLabel: string,
  sectionPrefix = 'IV.',
  headingClass = 'section-header'
): string {
  if (!recap || recap.totalAllRecords === 0) return '';

  const summaryTable = `
    <div class="${headingClass}">
      ${escapeHtmlSafe(sectionPrefix)} REKAPITULASI PEMBUKUAN &amp; ADMINISTRASI TATA USAHA (${escapeHtmlSafe(periodLabel.toUpperCase())})
    </div>
    <table class="data-table" style="margin-bottom: 10px;">
      <thead>
        <tr>
          <th style="width: 30px; text-align: center;">No</th>
          <th>Bidang Pembukuan / Administrasi TU</th>
          <th style="width: 65px; text-align: center;">Jumlah</th>
          <th>Rincian Rekapitulasi</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="text-align: center;">1</td>
          <td><b>Pembukuan Surat Masuk &amp; Keluar</b></td>
          <td style="text-align: center; font-weight: bold;">${recap.suratList.length}</td>
          <td>Surat Masuk: ${recap.suratMasukCount} · Surat Keluar: ${recap.suratKeluarCount}</td>
        </tr>
        <tr>
          <td style="text-align: center;">2</td>
          <td><b>Pencatatan Administrasi Guru (Sertifikasi &amp; PTK)</b></td>
          <td style="text-align: center; font-weight: bold;">${recap.guruList.length}</td>
          <td>Lengkap: ${recap.guruLengkapCount} · Proses/Kurang: ${recap.guruProsesCount}</td>
        </tr>
        <tr>
          <td style="text-align: center;">3</td>
          <td><b>Mutasi Siswa (Masuk &amp; Keluar)</b></td>
          <td style="text-align: center; font-weight: bold;">${recap.mutasiList.length}</td>
          <td>Masuk: ${recap.mutasiMasukCount} (L:${recap.mutasiMasukL}/P:${recap.mutasiMasukP}) · Keluar: ${recap.mutasiKeluarCount} (L:${recap.mutasiKeluarL}/P:${recap.mutasiKeluarP})</td>
        </tr>
        <tr>
          <td style="text-align: center;">4</td>
          <td><b>Pencatatan PPDB</b></td>
          <td style="text-align: center; font-weight: bold;">${recap.ppdbTotalCount}</td>
          <td>Pendaftar: ${recap.ppdbTotalCount} (L:${recap.ppdbLaki}/P:${recap.ppdbPerempuan}) · Diterima/Terverifikasi: ${recap.ppdbDiterimaCount}</td>
        </tr>
      </tbody>
    </table>
  `;

  const suratTable = recap.suratList.length > 0 ? `
    <div style="font-weight: bold; font-size: 9.5pt; margin: 6px 0 4px 0;">A. Buku Agenda Surat Masuk &amp; Keluar (${recap.suratList.length} Surat)</div>
    <table class="data-table" style="margin-bottom: 10px;">
      <thead>
        <tr>
          <th style="width: 28px; text-align: center;">No</th>
          <th style="width: 80px;">Tanggal</th>
          <th style="width: 85px;">Jenis / Agenda</th>
          <th style="width: 110px;">Nomor Surat</th>
          <th>Asal / Tujuan</th>
          <th>Perihal &amp; Disposisi</th>
        </tr>
      </thead>
      <tbody>
        ${recap.suratList.map((s, idx) => `
          <tr>
            <td style="text-align: center;">${idx + 1}</td>
            <td>${escapeHtmlSafe(s.tanggal)}</td>
            <td><b>${(s.jenisAgendaSurat || 'masuk') === 'masuk' ? 'Masuk' : 'Keluar'}</b>${s.nomorAgenda ? ` (#${escapeHtmlSafe(s.nomorAgenda)})` : ''}</td>
            <td style="font-family: monospace;">${escapeHtmlSafe(s.nomorSurat || '-')}</td>
            <td>${escapeHtmlSafe(s.asalAtauTujuan || '-')}</td>
            <td><b>${escapeHtmlSafe(s.perihal || '-')}</b>${s.disposisi ? ` (${escapeHtmlSafe(s.disposisi)})` : ''}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  ` : '';

  const guruTable = recap.guruList.length > 0 ? `
    <div style="font-weight: bold; font-size: 9.5pt; margin: 6px 0 4px 0;">B. Pencatatan Administrasi Guru &amp; Berkas Sertifikasi (${recap.guruList.length} Berkas)</div>
    <table class="data-table" style="margin-bottom: 10px;">
      <thead>
        <tr>
          <th style="width: 28px; text-align: center;">No</th>
          <th style="width: 80px;">Tanggal</th>
          <th>Nama Guru / PTK</th>
          <th style="width: 115px;">NIP / NUPTK</th>
          <th>Jenis Berkas &amp; Periode</th>
          <th style="width: 90px; text-align: center;">Kelengkapan</th>
        </tr>
      </thead>
      <tbody>
        ${recap.guruList.map((g, idx) => `
          <tr>
            <td style="text-align: center;">${idx + 1}</td>
            <td>${escapeHtmlSafe(g.tanggal)}</td>
            <td><b>${escapeHtmlSafe(g.namaGuru || '-')}</b></td>
            <td style="font-family: monospace;">${escapeHtmlSafe(g.nipGuru || '-')}</td>
            <td>${escapeHtmlSafe(g.jenisBerkasGuru || 'Berkas Sertifikasi')}${g.periodeBerkas ? ` · ${escapeHtmlSafe(g.periodeBerkas)}` : ''}</td>
            <td style="text-align: center; font-weight: bold;">${escapeHtmlSafe(formatGuruStatusLabel(g.statusBerkasGuru))}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  ` : '';

  const mutasiTable = recap.mutasiList.length > 0 ? `
    <div style="font-weight: bold; font-size: 9.5pt; margin: 6px 0 4px 0;">C. Buku Mutasi Siswa Masuk &amp; Keluar (${recap.mutasiList.length} Siswa)</div>
    <table class="data-table" style="margin-bottom: 10px;">
      <thead>
        <tr>
          <th style="width: 28px; text-align: center;">No</th>
          <th style="width: 80px;">Tanggal</th>
          <th style="width: 58px;">Jenis</th>
          <th>Nama Siswa &amp; NIS/NISN</th>
          <th style="width: 65px; text-align: center;">L/P · Kls</th>
          <th>Asal / Tujuan Sekolah</th>
          <th>No. Surat &amp; Alasan</th>
        </tr>
      </thead>
      <tbody>
        ${recap.mutasiList.map((m, idx) => `
          <tr>
            <td style="text-align: center;">${idx + 1}</td>
            <td>${escapeHtmlSafe(m.tanggal)}</td>
            <td><b>${(m.jenisMutasi || 'masuk') === 'masuk' ? 'Masuk' : 'Keluar'}</b></td>
            <td><b>${escapeHtmlSafe(m.namaSiswa || '-')}</b>${m.nisNisn ? ` (${escapeHtmlSafe(m.nisNisn)})` : ''}</td>
            <td style="text-align: center;">${escapeHtmlSafe(m.jenisKelamin || 'L')} · ${escapeHtmlSafe(m.kelas || '-')}</td>
            <td>${escapeHtmlSafe(m.sekolahAsalTujuan || '-')}</td>
            <td>${escapeHtmlSafe(m.nomorSuratMutasi || '-')}${m.alasanMutasi ? ` · ${escapeHtmlSafe(m.alasanMutasi)}` : ''}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  ` : '';

  const ppdbTable = recap.ppdbList.length > 0 ? `
    <div style="font-weight: bold; font-size: 9.5pt; margin: 6px 0 4px 0;">D. Pencatatan PPDB (${recap.ppdbTotalCount} Peserta)</div>
    <table class="data-table" style="margin-bottom: 10px;">
      <thead>
        <tr>
          <th style="width: 28px; text-align: center;">No</th>
          <th style="width: 80px;">Tanggal</th>
          <th style="width: 95px;">No. Daftar</th>
          <th>Calon Siswa &amp; NISN</th>
          <th style="width: 35px; text-align: center;">L/P</th>
          <th>Asal Sekolah &amp; Jalur</th>
          <th style="width: 105px; text-align: center;">Status</th>
        </tr>
      </thead>
      <tbody>
        ${recap.ppdbList.map((p, idx) => `
          <tr>
            <td style="text-align: center;">${idx + 1}</td>
            <td>${escapeHtmlSafe(p.tanggal)}</td>
            <td style="font-family: monospace;">${escapeHtmlSafe(p.nomorPendaftaran || '-')}</td>
            <td><b>${escapeHtmlSafe(p.namaCalonSiswa || '-')}</b>${p.nisnNik ? ` (${escapeHtmlSafe(p.nisnNik)})` : ''}</td>
            <td style="text-align: center;">${escapeHtmlSafe(p.jenisKelamin || 'L')}</td>
            <td>${escapeHtmlSafe(p.asalSekolahPpdb || '-')} (${escapeHtmlSafe(p.jalurPendaftaran || 'Zonasi')})</td>
            <td style="text-align: center; font-weight: bold;">${escapeHtmlSafe(formatPpdbStatusLabel(p.statusPpdb))}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  ` : '';

  return `${summaryTable}${suratTable}${guruTable}${mutasiTable}${ppdbTable}`;
}
