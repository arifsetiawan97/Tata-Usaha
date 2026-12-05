import React from 'react';
import { TuAdminModuleType } from '../../types';
import {
  MonthlyTuAdminRecap,
  formatGuruStatusLabel,
  formatPpdbStatusLabel
} from '../../utils/tuStatsHelper';
import { formatIndonesianDate } from '../../utils/taskClassification';
import {
  ArrowLeftRight,
  BookMarked,
  GraduationCap,
  Mail,
  UserCheck
} from 'lucide-react';

interface TuAdminReportSectionProps {
  recap: MonthlyTuAdminRecap;
  periodLabel: string;
  variant?: 'screen' | 'print';
  sectionPrefix?: string;
  onNavigateModule?: (mod: TuAdminModuleType) => void;
}

export const TuAdminReportSection: React.FC<TuAdminReportSectionProps> = ({
  recap,
  periodLabel,
  variant = 'print',
  sectionPrefix = 'IV.',
  onNavigateModule
}) => {
  const isScreen = variant === 'screen';

  if (!isScreen && recap.totalAllRecords === 0) {
    return null;
  }

  return (
    <div className={isScreen ? 'space-y-4' : 'mt-2.5 pt-2 border-t border-slate-300 print:border-black space-y-2.5 text-xs'}>
      {/* Header */}
      <div className={isScreen ? 'p-5 bg-white border border-slate-200 rounded-xl shadow-2xs space-y-4' : 'space-y-2'}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-2 print:border-black">
          <div className="flex items-center gap-2">
            {isScreen && <BookMarked className="w-5 h-5 text-sky-700 shrink-0" />}
            <div>
              <h3 className={isScreen ? 'text-sm sm:text-base font-bold text-slate-900' : 'font-bold text-xs text-slate-900 uppercase'}>
                {isScreen
                  ? `Rekapitulasi Pembukuan & Administrasi Tata Usaha (${periodLabel})`
                  : `${sectionPrefix} REKAPITULASI PEMBUKUAN & ADMINISTRASI TATA USAHA (${periodLabel.toUpperCase()})`}
              </h3>
              {isScreen && (
                <p className="text-xs text-slate-500">
                  Otomatis terhimpun dari menu Surat Masuk &amp; Keluar, Administrasi Guru, Mutasi Siswa, dan Pencatatan PPDB serta siap cetak di Laporan Bulanan.
                </p>
              )}
            </div>
          </div>

          <span className="text-[11px] font-mono tabular-nums font-bold text-slate-700 print:text-black">
            Total {recap.totalAllRecords} Catatan Administrasi
          </span>
        </div>

        {/* Summary Ringkasan 4 Modul (Tabel Rapi untuk Cetak & Layar) */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse border border-slate-300 print:border-black text-[10px] sm:text-[11px]">
            <thead>
              <tr className="bg-slate-100 text-slate-900 font-bold print:bg-slate-200">
                <th className="py-1.5 px-2 text-center w-8 border border-slate-300 print:border-black">No</th>
                <th className="py-1.5 px-2 border border-slate-300 print:border-black">Bidang Pembukuan / Administrasi TU</th>
                <th className="py-1.5 px-2 text-center border border-slate-300 print:border-black">Jumlah</th>
                <th className="py-1.5 px-2 border border-slate-300 print:border-black">Rincian Rekapitulasi</th>
                {isScreen && onNavigateModule && (
                  <th className="py-1.5 px-2 text-right border border-slate-300 no-print">Kelola</th>
                )}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="py-1 px-2 text-center font-mono tabular-nums border border-slate-300 print:border-black">1</td>
                <td className="py-1 px-2 font-semibold border border-slate-300 print:border-black">
                  Pembukuan Surat Masuk &amp; Keluar
                </td>
                <td className="py-1 px-2 text-center font-mono tabular-nums font-bold border border-slate-300 print:border-black">
                  {recap.suratList.length}
                </td>
                <td className="py-1 px-2 font-mono tabular-nums border border-slate-300 print:border-black">
                  Surat Masuk: {recap.suratMasukCount} · Surat Keluar: {recap.suratKeluarCount}
                </td>
                {isScreen && onNavigateModule && (
                  <td className="py-1 px-2 text-right border border-slate-300 no-print">
                    <button
                      type="button"
                      onClick={() => onNavigateModule('surat_agenda')}
                      className="text-sky-700 hover:underline font-bold cursor-pointer"
                    >
                      Buka Buku Surat
                    </button>
                  </td>
                )}
              </tr>
              <tr>
                <td className="py-1 px-2 text-center font-mono tabular-nums border border-slate-300 print:border-black">2</td>
                <td className="py-1 px-2 font-semibold border border-slate-300 print:border-black">
                  Pencatatan Administrasi Guru (Sertifikasi &amp; PTK)
                </td>
                <td className="py-1 px-2 text-center font-mono tabular-nums font-bold border border-slate-300 print:border-black">
                  {recap.guruList.length}
                </td>
                <td className="py-1 px-2 font-mono tabular-nums border border-slate-300 print:border-black">
                  Lengkap: {recap.guruLengkapCount} · Proses/Kurang: {recap.guruProsesCount}
                </td>
                {isScreen && onNavigateModule && (
                  <td className="py-1 px-2 text-right border border-slate-300 no-print">
                    <button
                      type="button"
                      onClick={() => onNavigateModule('admin_guru')}
                      className="text-sky-700 hover:underline font-bold cursor-pointer"
                    >
                      Buka Adm. Guru
                    </button>
                  </td>
                )}
              </tr>
              <tr>
                <td className="py-1 px-2 text-center font-mono tabular-nums border border-slate-300 print:border-black">3</td>
                <td className="py-1 px-2 font-semibold border border-slate-300 print:border-black">
                  Mutasi Siswa (Masuk &amp; Keluar)
                </td>
                <td className="py-1 px-2 text-center font-mono tabular-nums font-bold border border-slate-300 print:border-black">
                  {recap.mutasiList.length}
                </td>
                <td className="py-1 px-2 font-mono tabular-nums border border-slate-300 print:border-black">
                  Masuk: {recap.mutasiMasukCount} (L:{recap.mutasiMasukL}/P:{recap.mutasiMasukP}) · Keluar: {recap.mutasiKeluarCount} (L:{recap.mutasiKeluarL}/P:{recap.mutasiKeluarP})
                </td>
                {isScreen && onNavigateModule && (
                  <td className="py-1 px-2 text-right border border-slate-300 no-print">
                    <button
                      type="button"
                      onClick={() => onNavigateModule('mutasi_siswa')}
                      className="text-sky-700 hover:underline font-bold cursor-pointer"
                    >
                      Buka Mutasi Siswa
                    </button>
                  </td>
                )}
              </tr>
              <tr>
                <td className="py-1 px-2 text-center font-mono tabular-nums border border-slate-300 print:border-black">4</td>
                <td className="py-1 px-2 font-semibold border border-slate-300 print:border-black">
                  Pencatatan PPDB
                </td>
                <td className="py-1 px-2 text-center font-mono tabular-nums font-bold border border-slate-300 print:border-black">
                  {recap.ppdbTotalCount}
                </td>
                <td className="py-1 px-2 font-mono tabular-nums border border-slate-300 print:border-black">
                  Total Pendaftar: {recap.ppdbTotalCount} (L:{recap.ppdbLaki}/P:{recap.ppdbPerempuan}) · Diterima/Terverifikasi: {recap.ppdbDiterimaCount}
                </td>
                {isScreen && onNavigateModule && (
                  <td className="py-1 px-2 text-right border border-slate-300 no-print">
                    <button
                      type="button"
                      onClick={() => onNavigateModule('ppdb')}
                      className="text-sky-700 hover:underline font-bold cursor-pointer"
                    >
                      Buka PPDB
                    </button>
                  </td>
                )}
              </tr>
            </tbody>
          </table>
        </div>

        {/* 1. DETAIL SURAT MASUK & KELUAR */}
        {recap.suratList.length > 0 && (
          <div className="space-y-1 pt-1">
            <h4 className="font-bold text-[10.5px] sm:text-xs text-slate-900 uppercase flex items-center gap-1.5">
              {isScreen && <Mail className="w-3.5 h-3.5 text-sky-700" />}
              <span>
                A. Buku Agenda Surat Masuk &amp; Keluar ({recap.suratList.length} Surat)
              </span>
            </h4>
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full text-left border-collapse border border-slate-300 print:border-black text-[9.5px] sm:text-[10px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-900 font-bold print:bg-slate-200">
                    <th className="py-1 px-1 text-center w-6 border border-slate-300 print:border-black">No</th>
                    <th className="py-1 px-1.5 border border-slate-300 print:border-black whitespace-nowrap">Tanggal</th>
                    <th className="py-1 px-1.5 border border-slate-300 print:border-black whitespace-nowrap">Jenis / Agenda</th>
                    <th className="py-1 px-1.5 border border-slate-300 print:border-black">Nomor Surat</th>
                    <th className="py-1 px-1.5 border border-slate-300 print:border-black">Asal / Tujuan</th>
                    <th className="py-1 px-1.5 border border-slate-300 print:border-black">Perihal &amp; Disposisi</th>
                  </tr>
                </thead>
                <tbody>
                  {recap.suratList.map((s, idx) => (
                    <tr key={s.id || idx}>
                      <td className="py-0.5 px-1 text-center font-mono tabular-nums border border-slate-300 print:border-black">{idx + 1}</td>
                      <td className="py-0.5 px-1.5 font-mono tabular-nums whitespace-nowrap border border-slate-300 print:border-black">
                        {formatIndonesianDate(s.tanggal)}
                      </td>
                      <td className="py-0.5 px-1.5 whitespace-nowrap border border-slate-300 print:border-black">
                        <strong>{(s.jenisAgendaSurat || 'masuk') === 'masuk' ? 'Masuk' : 'Keluar'}</strong>
                        {s.nomorAgenda ? ` (#${s.nomorAgenda})` : ''}
                      </td>
                      <td className="py-0.5 px-1.5 font-mono border border-slate-300 print:border-black">
                        {s.nomorSurat || '-'}
                      </td>
                      <td className="py-0.5 px-1.5 border border-slate-300 print:border-black">
                        {s.asalAtauTujuan || '-'}
                      </td>
                      <td className="py-0.5 px-1.5 border border-slate-300 print:border-black">
                        <span className="font-semibold text-slate-900">{s.perihal || '-'}</span>
                        {s.disposisi ? <span className="text-slate-600 print:text-black"> ({s.disposisi})</span> : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 2. DETAIL ADMINISTRASI GURU */}
        {recap.guruList.length > 0 && (
          <div className="space-y-1 pt-1">
            <h4 className="font-bold text-[10.5px] sm:text-xs text-slate-900 uppercase flex items-center gap-1.5">
              {isScreen && <GraduationCap className="w-3.5 h-3.5 text-sky-700" />}
              <span>
                B. Pencatatan Administrasi Guru &amp; Berkas Sertifikasi ({recap.guruList.length} Berkas)
              </span>
            </h4>
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full text-left border-collapse border border-slate-300 print:border-black text-[9.5px] sm:text-[10px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-900 font-bold print:bg-slate-200">
                    <th className="py-1 px-1 text-center w-6 border border-slate-300 print:border-black">No</th>
                    <th className="py-1 px-1.5 border border-slate-300 print:border-black whitespace-nowrap">Tanggal</th>
                    <th className="py-1 px-1.5 border border-slate-300 print:border-black">Nama Guru / PTK</th>
                    <th className="py-1 px-1.5 border border-slate-300 print:border-black">NIP / NUPTK</th>
                    <th className="py-1 px-1.5 border border-slate-300 print:border-black">Jenis Berkas &amp; Periode</th>
                    <th className="py-1 px-1.5 text-center border border-slate-300 print:border-black">Kelengkapan</th>
                  </tr>
                </thead>
                <tbody>
                  {recap.guruList.map((g, idx) => (
                    <tr key={g.id || idx}>
                      <td className="py-0.5 px-1 text-center font-mono tabular-nums border border-slate-300 print:border-black">{idx + 1}</td>
                      <td className="py-0.5 px-1.5 font-mono tabular-nums whitespace-nowrap border border-slate-300 print:border-black">
                        {formatIndonesianDate(g.tanggal)}
                      </td>
                      <td className="py-0.5 px-1.5 font-semibold border border-slate-300 print:border-black">
                        {g.namaGuru || '-'}
                      </td>
                      <td className="py-0.5 px-1.5 font-mono tabular-nums border border-slate-300 print:border-black">
                        {g.nipGuru || '-'}
                      </td>
                      <td className="py-0.5 px-1.5 border border-slate-300 print:border-black">
                        {g.jenisBerkasGuru || 'Berkas Sertifikasi'}
                        {g.periodeBerkas ? ` · ${g.periodeBerkas}` : ''}
                      </td>
                      <td className="py-0.5 px-1.5 text-center font-semibold border border-slate-300 print:border-black whitespace-nowrap">
                        {formatGuruStatusLabel(g.statusBerkasGuru)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 3. DETAIL MUTASI SISWA */}
        {recap.mutasiList.length > 0 && (
          <div className="space-y-1 pt-1">
            <h4 className="font-bold text-[10.5px] sm:text-xs text-slate-900 uppercase flex items-center gap-1.5">
              {isScreen && <ArrowLeftRight className="w-3.5 h-3.5 text-sky-700" />}
              <span>
                C. Buku Mutasi Siswa Masuk &amp; Keluar ({recap.mutasiList.length} Siswa)
              </span>
            </h4>
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full text-left border-collapse border border-slate-300 print:border-black text-[9.5px] sm:text-[10px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-900 font-bold print:bg-slate-200">
                    <th className="py-1 px-1 text-center w-6 border border-slate-300 print:border-black">No</th>
                    <th className="py-1 px-1.5 border border-slate-300 print:border-black whitespace-nowrap">Tanggal</th>
                    <th className="py-1 px-1.5 border border-slate-300 print:border-black whitespace-nowrap">Jenis</th>
                    <th className="py-1 px-1.5 border border-slate-300 print:border-black">Nama Siswa &amp; NIS/NISN</th>
                    <th className="py-1 px-1.5 text-center border border-slate-300 print:border-black whitespace-nowrap">L/P · Kls</th>
                    <th className="py-1 px-1.5 border border-slate-300 print:border-black">Asal / Tujuan Sekolah</th>
                    <th className="py-1 px-1.5 border border-slate-300 print:border-black">No. Surat / Ket.</th>
                  </tr>
                </thead>
                <tbody>
                  {recap.mutasiList.map((m, idx) => (
                    <tr key={m.id || idx}>
                      <td className="py-0.5 px-1 text-center font-mono tabular-nums border border-slate-300 print:border-black">{idx + 1}</td>
                      <td className="py-0.5 px-1.5 font-mono tabular-nums whitespace-nowrap border border-slate-300 print:border-black">
                        {formatIndonesianDate(m.tanggal)}
                      </td>
                      <td className="py-0.5 px-1.5 font-bold whitespace-nowrap border border-slate-300 print:border-black">
                        {(m.jenisMutasi || 'masuk') === 'masuk' ? 'Masuk' : 'Keluar'}
                      </td>
                      <td className="py-0.5 px-1.5 border border-slate-300 print:border-black">
                        <span className="font-semibold text-slate-900">{m.namaSiswa || '-'}</span>
                        {m.nisNisn ? <span className="font-mono text-slate-600 print:text-black"> ({m.nisNisn})</span> : ''}
                      </td>
                      <td className="py-0.5 px-1.5 text-center font-mono tabular-nums whitespace-nowrap border border-slate-300 print:border-black">
                        {m.jenisKelamin || 'L'} · {m.kelas || '-'}
                      </td>
                      <td className="py-0.5 px-1.5 border border-slate-300 print:border-black">
                        {m.sekolahAsalTujuan || '-'}
                      </td>
                      <td className="py-0.5 px-1.5 border border-slate-300 print:border-black">
                        {m.nomorSuratMutasi || '-'}
                        {m.alasanMutasi ? ` · ${m.alasanMutasi}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 4. DETAIL PENCATATAN PPDB */}
        {recap.ppdbList.length > 0 && (
          <div className="space-y-1 pt-1">
            <h4 className="font-bold text-[10.5px] sm:text-xs text-slate-900 uppercase flex items-center gap-1.5">
              {isScreen && <UserCheck className="w-3.5 h-3.5 text-sky-700" />}
              <span>
                D. Pencatatan Penerimaan Peserta Didik Baru / PPDB ({recap.ppdbTotalCount} Peserta)
              </span>
            </h4>
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full text-left border-collapse border border-slate-300 print:border-black text-[9.5px] sm:text-[10px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-900 font-bold print:bg-slate-200">
                    <th className="py-1 px-1 text-center w-6 border border-slate-300 print:border-black">No</th>
                    <th className="py-1 px-1.5 border border-slate-300 print:border-black whitespace-nowrap">Tanggal</th>
                    <th className="py-1 px-1.5 border border-slate-300 print:border-black">No. Daftar</th>
                    <th className="py-1 px-1.5 border border-slate-300 print:border-black">Calon Siswa &amp; NISN</th>
                    <th className="py-1 px-1 text-center border border-slate-300 print:border-black">L/P</th>
                    <th className="py-1 px-1.5 border border-slate-300 print:border-black">Asal Sekolah &amp; Jalur</th>
                    <th className="py-1 px-1.5 text-center border border-slate-300 print:border-black">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recap.ppdbList.map((p, idx) => (
                    <tr key={p.id || idx}>
                      <td className="py-0.5 px-1 text-center font-mono tabular-nums border border-slate-300 print:border-black">{idx + 1}</td>
                      <td className="py-0.5 px-1.5 font-mono tabular-nums whitespace-nowrap border border-slate-300 print:border-black">
                        {formatIndonesianDate(p.tanggal)}
                      </td>
                      <td className="py-0.5 px-1.5 font-mono border border-slate-300 print:border-black whitespace-nowrap">
                        {p.nomorPendaftaran || '-'}
                      </td>
                      <td className="py-0.5 px-1.5 border border-slate-300 print:border-black">
                        <span className="font-semibold text-slate-900">{p.namaCalonSiswa || '-'}</span>
                        {p.nisnNik ? <span className="font-mono text-slate-600 print:text-black"> ({p.nisnNik})</span> : ''}
                      </td>
                      <td className="py-0.5 px-1 text-center font-mono border border-slate-300 print:border-black">
                        {p.jenisKelamin || 'L'}
                      </td>
                      <td className="py-0.5 px-1.5 border border-slate-300 print:border-black">
                        {p.asalSekolahPpdb || '-'} ({p.jalurPendaftaran || 'Zonasi'})
                      </td>
                      <td className="py-0.5 px-1.5 text-center font-semibold border border-slate-300 print:border-black whitespace-nowrap">
                        {formatPpdbStatusLabel(p.statusPpdb)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
